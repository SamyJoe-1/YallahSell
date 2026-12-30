import {
  Args,
  Field,
  InputType,
  Mutation,
  ObjectType,
  Resolver,
} from '@nestjs/graphql';
import { Injectable, Logger, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { zipStore } from './zip';

/**
 * Media upload, over GraphQL, base64 — matching the existing KYC document path
 * rather than introducing a second transport for the same job.
 *
 * THE HONEST TRADE-OFF, stated because it is a real cost:
 *   Base64 inflates the payload by ~33% and the decode happens on the event
 *   loop. That is acceptable HERE and only because of the cap below: at 8MB
 *   per file the decode is single-digit milliseconds, and admin uploads are a
 *   handful per hour, not a request path. It would NOT be acceptable for
 *   user-facing bulk upload, and if this ever becomes that, the fix is a
 *   presigned PUT straight to object storage — the mutation returns a URL
 *   string, so callers would not change.
 *
 * SECURITY — every one of these is load-bearing:
 *   • The extension is derived from an ALLOW-LIST keyed on the declared MIME
 *     type, never from the client's filename. `evil.php` cannot become a
 *     `.php` on disk because the client's extension is discarded entirely.
 *   • The stored name is a UUID. A client-supplied name reaching the
 *     filesystem is how `../../` traversal happens; there is nothing to
 *     traverse with if the name is generated.
 *   • The magic bytes are checked against the declared type. A client can
 *     claim `image/png` for anything, and a file that is served back as an
 *     image but is really HTML is a stored-XSS vector.
 *   • Guarded by `.manage` grants — never merely "logged in".
 */

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  // 046 — proof-of-payment receipts are commonly a bank PDF.
  'application/pdf': 'pdf',
  // Written by the server only (several proofs bundled). No upload input
  // accepts it: it has no MAGIC entry and is in no allow-list below.
  'application/zip': 'zip',
};

/** First bytes each accepted format must actually start with. */
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) =>
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/gif': (b) => b.subarray(0, 3).toString('ascii') === 'GIF',
  'image/webp': (b) =>
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP',
  // SVG is XML — there is no magic number, so it is validated by content below.
  'image/svg+xml': () => true,
  'video/mp4': (b) => b.subarray(4, 8).toString('ascii') === 'ftyp',
  'video/webm': (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf,
  // "%PDF-" — every PDF starts with it.
  'application/pdf': (b) => b.subarray(0, 5).toString('ascii') === '%PDF-',
};

/** 8MB decoded. Base64 arrives ~33% larger; the guard is on the DECODED size. */
const MAX_BYTES = 8 * 1024 * 1024;

/** Videos only, through `storeVideo` (REST, streamed). */
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const VIDEO_TYPES = ['video/mp4', 'video/webm'];

/** Folders the dashboard may write to. Not a free-text path. */
const FOLDERS = [
  'products',
  'categories',
  'collections',
  'banners',
  'countries',
  'misc',
  'blog',
  // 087 — landing pages and merchant stores (logos, banners, page images).
  'landing',
];

/**
 * Avatars are the ONE upload every signed-in user may perform, so they get
 * their own mutation, their own folder and their own limits.
 *
 * They cannot go through `uploadMedia`: that is guarded by `products.manage`,
 * and a merchant setting their own profile picture holds nothing of the sort.
 * Widening `uploadMedia` to "logged in" instead would hand every account an
 * 8MB write into the product image folder — which is the actual attack, not a
 * hypothetical one.
 */
const AVATAR_FOLDER = 'avatars';
/** 2MB, not 8. A profile picture is displayed at 128px; nothing else is needed. */
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
/** No SVG. See the XSS note above — and an avatar has no need to be vector. */
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * The profile COVER, on the same reasoning as the avatar: every signed-in user
 * may set their own, so it cannot ride on `products.manage`.
 *
 * A SEPARATE FOLDER from the admin `banners` one in FOLDERS above, and that is
 * not tidiness. `banners` holds marketing artwork placed by staff on public
 * pages; this holds user-supplied images. Sharing a directory would mean a
 * retention rule, a moderation sweep or a `rm -rf` aimed at one of them
 * silently applying to the other.
 */
const BANNER_FOLDER = 'user-banners';
/**
 * 4MB, between the avatar's 2 and the media path's 8.
 *
 * A cover is displayed ~1600px wide against the avatar's 128, so 2MB is a real
 * constraint on a legitimate photo rather than a generous one. It is still
 * half the media cap because this door is open to every account, and the
 * per-request cost of the base64 decode is what that cap actually bounds.
 */
const BANNER_MAX_BYTES = 4 * 1024 * 1024;
/** Same three raster formats, same no-SVG rule, same reason. */
const BANNER_TYPES = AVATAR_TYPES;

/**
 * Invoice payment proof (046). Its own door — a merchant uploading a bank
 * receipt holds `wallet.view`, not `products.*`, and staff recording a payment
 * hold `wallet.invoices.settle`. Neither should widen `uploadMedia`.
 *
 * A receipt is genuinely a PDF as often as a photo, so this is the one door
 * that also accepts `application/pdf`. 8MB — a scanned multi-page statement.
 * SVG is not offered (it never was for a raster receipt, and it is the XSS
 * vector the whole allow-list exists to close).
 */
const INVOICE_PROOF_FOLDER = 'invoice-proofs';
const INVOICE_PROOF_MAX_BYTES = 8 * 1024 * 1024;
/** 145: payment proofs and supplier logos of Order Purchases. */
const PURCHASE_FILE_FOLDER = 'purchase-files';
const INVOICE_PROOF_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

@InputType()
export class UploadMediaInput {
  @Field() @IsString() @MaxLength(255) filename!: string;

  @Field()
  @IsString()
  @IsIn(Object.keys(MAGIC))
  contentType!: string;

  /** Base64, no data-URI prefix. */
  @Field() @IsString() data!: string;

  @Field() @IsString() @IsIn(FOLDERS) folder!: string;
}

/**
 * Deliberately NOT `UploadMediaInput` with a narrower folder.
 *
 * The type IS the limit here: there is no `folder` to send, and `contentType`
 * is validated against the avatar allow-list by the schema itself. A shared
 * input with the folder pinned in the resolver would leave a field on the wire
 * that only a comment forbids.
 */
@InputType()
export class UploadAvatarInput {
  @Field() @IsString() @MaxLength(255) filename!: string;

  @Field()
  @IsString()
  @IsIn(AVATAR_TYPES)
  contentType!: string;

  @Field() @IsString() data!: string;
}

/**
 * Distinct from `UploadAvatarInput` even though the two are field-identical
 * today, for the same reason that one is distinct from `UploadMediaInput`: the
 * TYPE is where the limit is declared. Sharing one input would leave the size
 * and the destination folder decided by which resolver happened to be called,
 * with nothing on the schema saying so — and the day the cover accepts a
 * format the avatar does not, the shared type has to be torn apart under a
 * live client.
 */
@InputType()
export class UploadBannerInput {
  @Field() @IsString() @MaxLength(255) filename!: string;

  @Field()
  @IsString()
  @IsIn(BANNER_TYPES)
  contentType!: string;

  @Field() @IsString() data!: string;
}

/**
 * Agency logo (127). Staff-only door (`agencies.manage`): the logo is shown on
 * public branded register/login pages, so it is staff-curated, 2MB, raster only
 * (no SVG — same XSS rule as every other door).
 */
const AGENCY_LOGO_FOLDER = 'agency-logos';
const AGENCY_LOGO_MAX_BYTES = 2 * 1024 * 1024;

@InputType()
export class UploadAgencyLogoInput {
  @Field() @IsString() @MaxLength(255) filename!: string;

  @Field()
  @IsString()
  @IsIn(AVATAR_TYPES)
  contentType!: string;

  @Field() @IsString() data!: string;
}

@InputType()
export class UploadInvoiceProofInput {
  @Field() @IsString() @MaxLength(255) filename!: string;

  @Field()
  @IsString()
  @IsIn(INVOICE_PROOF_TYPES)
  contentType!: string;

  @Field() @IsString() data!: string;
}

const MAX_PROOF_FILES = 10;

/** Two or more proofs for ONE record; a single file uses `uploadInvoiceProof`. */
@InputType()
export class UploadInvoiceProofBundleInput {
  @Field(() => [UploadInvoiceProofInput])
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_PROOF_FILES)
  @ValidateNested({ each: true })
  @Type(() => UploadInvoiceProofInput)
  files!: UploadInvoiceProofInput[];
}

@ObjectType()
export class UploadedMediaModel {
  /** Public URL — what every media column stores. */
  @Field() url!: string;
  @Field() bytes!: number;
}

@Injectable()
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class MediaResolver {
  private static readonly logger = new Logger(MediaResolver.name);

  /**
   * 103 — DISK SAFETY. Every tenant shares one disk; before 103 any account
   * with an upload grant could fill it (8MB × unlimited) and take the whole
   * platform — MySQL logs, exports, every other upload — down with it.
   *   • per-user rate: UPLOADS_PER_HOUR (fixed window, Redis; per-process
   *     fallback when Redis is down);
   *   • per-user quota: MEDIA_QUOTA_MB (default 1024), decided by an ATOMIC
   *     conditional UPDATE on `media_usage` — two parallel uploads cannot both
   *     squeeze under the cap. Staff (`products.manage` / `landing-pages.viewAll`)
   *     are exempt from the quota, not from the rate or the disk floor;
   *   • disk floor: MEDIA_MIN_FREE_MB (default 2048) — below it every upload is
   *     refused and logged loudly, so the disk never reaches 100%.
   */
  private static readonly UPLOADS_PER_HOUR = 120;

  constructor(
    private readonly activity: ActivityService,
    private readonly authz: AuthzService,
    private readonly cache: CacheService,
    private readonly db: CatalogPrismaService,
  ) {}

  private static mb(name: string, fallback: number): number {
    const n = Number(process.env[name]);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  /** Rate + disk floor + quota reservation. Returns an undo for a failed write. */
  private async reserve(
    me: AuthContextUser,
    bytes: number,
    dir: string,
  ): Promise<() => Promise<void>> {
    const hour = Math.floor(Date.now() / 3_600_000);
    const n = await this.cache.incrWindow(`rl:media:${me.id}:${hour}`, 3600);
    if (n > MediaResolver.UPLOADS_PER_HOUR) {
      throw AppException.validation(
        'You have uploaded a lot of files in the last hour. Please wait a little.',
      );
    }

    try {
      const fs = await statfs(dir);
      const free = Number(fs.bavail) * Number(fs.bsize);
      if (
        free - bytes <
        MediaResolver.mb('MEDIA_MIN_FREE_MB', 2048) * 1024 * 1024
      ) {
        MediaResolver.logger.error(
          `UPLOAD REFUSED — disk floor reached (${Math.round(free / 1048576)}MB free)`,
        );
        throw AppException.validation(
          'Uploads are paused for maintenance. Please try again later.',
        );
      }
    } catch (e) {
      if (e instanceof AppException) throw e;
      MediaResolver.logger.warn(
        `statfs ${dir} failed: ${(e as Error).message}`,
      );
    }

    if (
      await this.authz.hasAny(me.id, [
        'products.manage',
        'landing-pages.viewAll',
      ])
    ) {
      return () => Promise.resolve();
    }
    const cap = BigInt(
      Math.round(MediaResolver.mb('MEDIA_QUOTA_MB', 1024) * 1024 * 1024),
    );
    const size = BigInt(bytes);
    const uid = BigInt(me.id);
    await this.db
      .$executeRaw`INSERT IGNORE INTO media_usage (user_id, bytes, files) VALUES (${uid}, 0, 0)`;
    const ok = await this.db.$executeRaw`
      UPDATE media_usage SET bytes = bytes + ${size}, files = files + 1
      WHERE user_id = ${uid} AND bytes + ${size} <= ${cap}`;
    if (!ok) {
      throw AppException.validation(
        `You have reached your storage limit (${Math.round(Number(cap) / 1048576)}MB). Remove unused images or contact support.`,
      );
    }
    return async () => {
      await this.db.$executeRaw`
        UPDATE media_usage SET bytes = GREATEST(CAST(bytes AS SIGNED) - ${size}, 0), files = GREATEST(CAST(files AS SIGNED) - 1, 0)
        WHERE user_id = ${uid}`.catch(() => undefined);
    };
  }

  /**
   * TWO DOORS INTO ONE UPLOAD, mirroring `AdminResolver.adminSaveProduct`.
   *
   * Staff hold `products.manage` and may write to any folder in `FOLDERS`. A
   * MERCHANT holds `products.request` instead — the grant that lets him submit
   * a product for review through the same wizard — and without a media path of
   * his own he could fill every field of that wizard except the one that needs
   * a file, which is the "You do not have access to this resource" the
   * thumbnail step used to throw.
   *
   * The guard is broadened, not removed: `products.request` alone still can NOT
   * reach `banners`, `categories` or any other section's folder — a merchant's
   * request only ever carries product media, so his uploads are PINNED to
   * `products/` regardless of what the client sent. Every other check
   * (magic bytes, size, UUID name, allow-listed extension) is unchanged and
   * lives once in `store()` below.
   */
  @Mutation(() => UploadedMediaModel)
  async uploadMedia(
    @Args('input') input: UploadMediaInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const folder = await this.folderFor(input.folder, me);
    return this.store(input, folder, MAX_BYTES, me);
  }

  /** Which folder this user may write `requested` media to; throws if none. */
  private async folderFor(
    requested: string,
    me: AuthContextUser,
  ): Promise<string> {
    // 087 — the landing/store door. Anyone who may build landing pages (a
    // merchant his own, staff anyone's) uploads store and page media here, and
    // ONLY here: the folder is pinned, so this grant cannot reach products/,
    // banners/ or any other section. This is what the store logo, banners and
    // landing images had been missing — they asked for `landing` and the
    // folder allow-list refused it for everyone.
    if (requested === 'landing') {
      const ok = await this.authz.hasAny(me.id, ['landing-pages.manage']);
      if (!ok) throw AppException.forbidden();
      return 'landing';
    }
    const canManage = await this.authz.hasAny(me.id, ['products.manage']);
    // Blog editors (covers, inline images, ad creatives) are PINNED to `blog/`,
    // the same way a merchant is pinned to `products/`.
    const isBlogEditor =
      !canManage &&
      (await this.authz.hasAny(me.id, [
        'blog.posts.manage',
        'blog.ads.manage',
      ]));
    const isMerchant =
      !canManage &&
      !isBlogEditor &&
      (await this.authz.hasAny(me.id, ['products.request']));
    if (!canManage && !isMerchant && !isBlogEditor)
      throw AppException.forbidden();

    // A merchant may only attach product media; the folder is not his to pick.
    if (isBlogEditor) return 'blog';
    if (isMerchant) return 'products';
    if (!FOLDERS.includes(requested)) {
      throw AppException.validation('Unknown upload folder.');
    }
    return requested;
  }

  /**
   * The streamed twin of `store()` for videos: same permission, allow-list,
   * magic-byte, UUID-name, rate, disk-floor and quota rules, but the bytes go
   * to a dot-prefixed temp file (never served) and are renamed once they pass.
   */
  async storeVideo(
    req: Readable & {
      headers: Record<string, string | string[] | undefined>;
      user: { id: bigint; roleId: bigint | null };
    },
    requested: string,
    filename: string,
  ): Promise<UploadedMediaModel> {
    const me = req.user as AuthContextUser;
    const folder = await this.folderFor(requested, me);
    const type = String(req.headers['content-type'] ?? '');
    if (!VIDEO_TYPES.includes(type)) {
      throw AppException.validation('Only MP4 and WebM videos are accepted.');
    }
    const tooLarge = (): Error =>
      AppException.validation(
        `File is too large (${VIDEO_MAX_BYTES / 1048576}MB maximum).`,
      );
    if (Number(req.headers['content-length']) > VIDEO_MAX_BYTES) {
      throw tooLarge();
    }

    const name = `${randomUUID()}.${MIME_EXT[type]}`;
    const dir = path.join(process.cwd(), 'storage', 'uploads', folder);
    const tmp = path.join(dir, `.${name}.part`);
    await mkdir(dir, { recursive: true });

    const hash = createHash('sha256');
    let bytes = 0;
    let head = Buffer.alloc(0);
    let undo: (() => Promise<void>) | undefined;
    try {
      await pipeline(
        req,
        new Transform({
          transform(chunk: Buffer, _enc, done) {
            bytes += chunk.length;
            if (bytes > VIDEO_MAX_BYTES) return done(tooLarge());
            if (head.length < 12) head = Buffer.concat([head, chunk]);
            hash.update(chunk);
            done(null, chunk);
          },
        }),
        createWriteStream(tmp),
      );
      if (bytes === 0) throw AppException.validation('File is empty.');
      if (!MAGIC[type](head)) {
        throw AppException.validation(`This file is not a valid ${type}.`);
      }
      undo = await this.reserve(me, bytes, dir);
      await rename(tmp, path.join(dir, name));
    } catch (e) {
      await undo?.();
      await rm(tmp, { force: true });
      throw e;
    }

    return this.recordUpload(
      `/uploads/${folder}/${name}`,
      name,
      filename.slice(0, 255),
      bytes,
      hash.digest('hex'),
      me,
    );
  }

  /**
   * A user's own profile picture. Authenticated, NOT permissioned — see the
   * note on AVATAR_FOLDER for why this is a separate door rather than a wider
   * one on `uploadMedia`.
   *
   * It stores a file and returns a URL; it does NOT touch `users.avatar`. The
   * profile save owns that column, so an upload the user then abandons leaves
   * an orphaned file rather than a changed account.
   */
  @Mutation(() => UploadedMediaModel)
  uploadAvatar(
    @Args('input') input: UploadAvatarInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    return this.store(input, AVATAR_FOLDER, AVATAR_MAX_BYTES, me);
  }

  /**
   * A user's own profile cover. Authenticated, NOT permissioned — same door as
   * `uploadAvatar`, and safe for the same reason: every check lives in
   * `store()` below, so this method adds a destination and a limit and nothing
   * else.
   *
   * As with the avatar, it stores a file and returns a URL; `users.banner` is
   * written by the profile save. An upload the user abandons leaves an orphan
   * on disk rather than a changed account.
   */
  @Mutation(() => UploadedMediaModel)
  uploadBanner(
    @Args('input') input: UploadBannerInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    return this.store(input, BANNER_FOLDER, BANNER_MAX_BYTES, me);
  }

  /** Agency logo (127) — staff only, pinned folder, raster only. */
  @Mutation(() => UploadedMediaModel)
  async uploadAgencyLogo(
    @Args('input') input: UploadAgencyLogoInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const ok = await this.authz.hasAny(me.id, ['agencies.manage']);
    if (!ok) throw AppException.forbidden();
    return this.store(input, AGENCY_LOGO_FOLDER, AGENCY_LOGO_MAX_BYTES, me);
  }

  /**
   * Proof of an invoice payment (046). Guarded — a merchant attaching a receipt
   * to his own "Pay" request holds `wallet.view`; staff recording a payment
   * hold `wallet.invoices.settle`. Same `store()` checks as every other door;
   * only the folder, the size and the +pdf allow-list differ.
   *
   * Like the avatar path, it returns a URL and touches no row — the payment
   * mutation owns `wallet_invoice_payment.proof_path`. An abandoned upload is
   * an orphan file, not a dangling record.
   */
  @Mutation(() => UploadedMediaModel)
  async uploadInvoiceProof(
    @Args('input') input: UploadInvoiceProofInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const ok = await this.authz.hasAny(me.id, [
      'wallet.invoices.settle',
      'wallet.view',
    ]);
    if (!ok) throw AppException.forbidden();
    return this.store(input, INVOICE_PROOF_FOLDER, INVOICE_PROOF_MAX_BYTES, me);
  }

  /** 145: one file for Order Purchases, with the same checks as an invoice proof. */
  @Mutation(() => UploadedMediaModel)
  async uploadPurchaseFile(
    @Args('input') input: UploadInvoiceProofInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const ok = await this.authz.hasAny(me.id, [
      'purchases.payments.manage',
      'purchases.suppliers.manage',
    ]);
    if (!ok) throw AppException.forbidden();
    return this.store(input, PURCHASE_FILE_FOLDER, INVOICE_PROOF_MAX_BYTES, me);
  }

  /**
   * Several proofs, stored as ONE zip so the record still holds one path. Each
   * file passes the same checks as a single proof, and the 8MB cap is on the
   * total (the JSON body limit allows no more).
   */
  @Mutation(() => UploadedMediaModel)
  async uploadInvoiceProofBundle(
    @Args('input') input: UploadInvoiceProofBundleInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const ok = await this.authz.hasAny(me.id, [
      'wallet.invoices.settle',
      'wallet.view',
    ]);
    if (!ok) throw AppException.forbidden();

    let total = 0;
    const entries = input.files.map((file, i) => {
      const data = this.decode(file, INVOICE_PROOF_MAX_BYTES);
      total += data.length;
      // The client's name only labels the entry: ASCII, no path characters,
      // no extension. The number keeps two equal names apart.
      const base = path
        .parse(file.filename)
        .name.replace(/[^A-Za-z0-9_-]+/g, '_')
        .slice(0, 80);
      return { name: `${i + 1}-${base}.${MIME_EXT[file.contentType]}`, data };
    });
    if (total > INVOICE_PROOF_MAX_BYTES) {
      throw AppException.validation(
        `Files are too large together (${INVOICE_PROOF_MAX_BYTES / 1048576}MB maximum).`,
      );
    }

    return this.write(
      zipStore(entries),
      'application/zip',
      `${entries.length} proof files.zip`,
      INVOICE_PROOF_FOLDER,
      me,
    );
  }

  /**
   * Validate and write one file. Every security check lives HERE (`decode`),
   * once, so a second entry point cannot be added with one of them missing —
   * which is the only reason `uploadAvatar` above is safe to expose without a
   * permission.
   */
  private async store(
    input: { filename: string; contentType: string; data: string },
    folder: string,
    maxBytes: number,
    me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const buf = this.decode(input, maxBytes);
    return this.write(buf, input.contentType, input.filename, folder, me);
  }

  /** Size, magic bytes and SVG content checks; returns the decoded bytes. */
  private decode(
    input: { contentType: string; data: string },
    maxBytes: number,
  ): Buffer {
    const limitMb = Math.round(maxBytes / 1024 / 1024);

    // Reject on the ENCODED length first, before allocating the decoded buffer.
    // Checking after decode means a 100MB payload is already in memory by the
    // time it is refused — which is the denial-of-service, not the disk write.
    if (input.data.length > maxBytes * 1.4) {
      throw AppException.validation(
        `File is too large (${limitMb}MB maximum).`,
      );
    }

    const buf = Buffer.from(input.data, 'base64');
    if (buf.length === 0) throw AppException.validation('File is empty.');
    if (buf.length > maxBytes) {
      throw AppException.validation(
        `File is too large (${limitMb}MB maximum).`,
      );
    }

    const check = MAGIC[input.contentType];
    if (!check || !check(buf)) {
      throw AppException.validation(
        `This file is not a valid ${input.contentType}.`,
      );
    }

    if (input.contentType === 'image/svg+xml') {
      // SVG is executable content. An <svg> containing <script> or an onload
      // handler runs in the origin that serves it, which would make an image
      // upload a stored-XSS. Rejected rather than sanitised: a partial
      // sanitiser is worse than a clear refusal.
      const text = buf.toString('utf8').toLowerCase();
      // 103 — also entity-encoded payloads (`&#106;avascript:`), DTD entity
      // tricks and `data:` sub-documents, which slip past a plain keyword scan.
      if (
        /<script|on\w+\s*=|javascript:|<foreignobject|<!entity|<!doctype|&#|data:|<iframe|<embed|<object/.test(
          text,
        )
      ) {
        throw AppException.validation(
          'SVG files containing scripts are rejected.',
        );
      }
    }

    return buf;
  }

  private async write(
    buf: Buffer,
    contentType: string,
    filename: string,
    folder: string,
    me: AuthContextUser,
  ): Promise<UploadedMediaModel> {
    const ext = MIME_EXT[contentType];
    // UUID name: nothing the client sent reaches the filesystem.
    const name = `${randomUUID()}.${ext}`;
    const dir = path.join(process.cwd(), 'storage', 'uploads', folder);
    await mkdir(dir, { recursive: true });
    const undo = await this.reserve(me, buf.length, dir);
    try {
      await writeFile(path.join(dir, name), buf);
    } catch (e) {
      await undo();
      throw e;
    }

    const url = `/uploads/${folder}/${name}`;

    return this.recordUpload(
      url,
      name,
      filename,
      buf.length,
      createHash('sha256').update(buf).digest('hex'),
      me,
    );
  }

  private recordUpload(
    url: string,
    name: string,
    filename: string,
    bytes: number,
    sha256: string,
    me: AuthContextUser,
  ): UploadedMediaModel {
    this.activity.record({
      action: 'media.created',
      entityType: 'media',
      entityId: name,
      entityLabel: filename.slice(0, 255),
      summary: `Uploaded ${filename} (${Math.round(bytes / 1024)}KB)`,
      actorId: me.id,
      // The hash lets an auditor tell "the same file re-uploaded" from "a
      // different file with the same name".
      diff: { sha256: [null, sha256] },
    });

    MediaResolver.logger.log(
      `uploaded ${url} (${bytes} bytes) by user ${me.id}`,
    );
    return { url, bytes: bytes };
  }
}

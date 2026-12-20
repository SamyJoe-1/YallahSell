import { gql } from "../graphql";
import { authStore } from "../auth-store";
import { downloadUrl, graphqlUrl } from "../api-url";
import { getPerfHeaders } from "../perf";

/**
 * Upload one file, get back the URL its column stores.
 *
 * Base64 over the same GraphQL endpoint as everything else — see the backend
 * resolver for the size cap and the trade-off. The 8MB limit is enforced HERE
 * too, before the file is read: rejecting a 200MB drop client-side costs
 * nothing, while base64-encoding it first would freeze the tab for seconds
 * before the server got a chance to say no.
 */
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * The MIME types `uploadMedia` accepts — mirrored BY HAND from the server's
 * `MIME_EXT` allow-list in `backend/src/media/media.resolver.ts`. A type that
 * is offered here but missing there fails the GraphQL `@IsIn` check with an
 * unfriendly driver error, and a type the OS file picker volunteers on its own
 * (`image/*` happily offers HEIC, `video/*` offers QuickTime) does the same —
 * which is the exact failure this explicit list exists to make impossible.
 */
export const MEDIA_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
] as const;

export const MEDIA_VIDEO_TYPES = ["video/mp4", "video/webm"] as const;

export const MEDIA_ALL_TYPES: readonly string[] = [
  ...MEDIA_IMAGE_TYPES,
  ...MEDIA_VIDEO_TYPES,
];

/** Values for an `<input accept>` attribute — real MIME types, never `*`. */
export const MEDIA_IMAGE_ACCEPT = MEDIA_IMAGE_TYPES.join(",");
export const MEDIA_VIDEO_ACCEPT = MEDIA_VIDEO_TYPES.join(",");
export const MEDIA_ANY_ACCEPT = MEDIA_ALL_TYPES.join(",");

/** Human-facing, for the line printed under every dropzone. */
export const MEDIA_IMAGE_LABEL = "JPG, PNG, WebP, GIF, SVG";
export const MEDIA_ANY_LABEL = "JPG, PNG, WebP, GIF, SVG, MP4, WebM";
export const MEDIA_MAX_MB = 8;
export const MEDIA_MAX_VIDEO_MB = 50;

/** Videos skip base64/GraphQL: the file itself is the request body. */
function uploadVideo(
  file: File,
  folder: string,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > MEDIA_MAX_VIDEO_MB * 1024 * 1024) {
      reject(
        new Error(
          `${file.name} is ${Math.ceil(file.size / 1024 / 1024)}MB — the limit is ${MEDIA_MAX_VIDEO_MB}MB.`,
        ),
      );
      return;
    }
    if (opts.signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `${downloadUrl("/media/video")}?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(file.name)}`,
    );
    xhr.setRequestHeader("Authorization", `Bearer ${authStore.access ?? ""}`);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.((e.loaded / e.total) * 100);
    };
    const onAbort = () => xhr.abort();
    opts.signal?.addEventListener("abort", onAbort);
    xhr.onloadend = () => opts.signal?.removeEventListener("abort", onAbort);
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    xhr.onerror = () => reject(new Error("Unable to reach the server"));
    xhr.onload = () => {
      const body = xhr.response as { url?: string; message?: string } | null;
      if (xhr.status >= 200 && xhr.status < 300 && body?.url) {
        resolve(toAbsolute(body.url));
        return;
      }
      reject(
        new Error(
          xhr.status === 413
            ? `${file.name} is too large to send. The limit is ${MEDIA_MAX_VIDEO_MB}MB.`
            : (body?.message ?? `The upload did not complete (HTTP ${xhr.status}).`),
        ),
      );
    };
    xhr.send(file);
  });
}

/**
 * Refuse an unsupported file BEFORE it is base64-encoded and sent.
 *
 * Mirrors what `uploadAvatar` already does for its own three formats: a clear
 * sentence naming the fix, instead of a round-trip that ends in the server's
 * `@IsIn` rejection. `imagesOnly` narrows it for a field that takes a
 * thumbnail — `uploadMedia` itself accepts video, but a thumbnail column does
 * not — and an empty `file.type` (some browsers leave it blank for types they
 * do not know) is treated as unsupported for the same reason the server does.
 */
export function assertSupportedMedia(
  file: File,
  opts: { imagesOnly?: boolean } = {},
): void {
  const allowed = opts.imagesOnly
    ? (MEDIA_IMAGE_TYPES as readonly string[])
    : MEDIA_ALL_TYPES;
  const label = opts.imagesOnly ? MEDIA_IMAGE_LABEL : MEDIA_ANY_LABEL;
  if (!allowed.includes(file.type)) {
    throw new Error(
      file.type
        ? `${file.type} is not a supported file type. Use ${label}.`
        : `That file type is not recognised. Use ${label}.`,
    );
  }
}

/** `FileReader` gives a data URI; the API wants the payload without the prefix. */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("Could not read that file."));
    r.onload = () => {
      const s = String(r.result);
      const comma = s.indexOf(",");
      resolve(comma === -1 ? s : s.slice(comma + 1));
    };
    r.readAsDataURL(file);
  });
}

export async function uploadMedia(file: File, folder: string): Promise<string> {
  assertSupportedMedia(file);
  if (file.type.startsWith("video/")) return uploadVideo(file, folder);
  if (file.size > MAX_BYTES) {
    throw new Error(
      `${file.name} is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 8MB.`,
    );
  }
  const data = await toBase64(file);
  const res = await gql<{ uploadMedia: { url: string; bytes: number } }>(
    `mutation UploadMedia($input: UploadMediaInput!) {
       uploadMedia(input: $input) { url bytes }
     }`,
    {
      input: {
        filename: file.name,
        // The browser leaves this empty for unusual types; the server rejects
        // anything not on its allow-list, so an empty string fails clearly
        // rather than being guessed at from the extension.
        contentType: file.type,
        data,
        folder,
      },
    },
    { auth: true },
  );

  // Relative path from the API, absolute URL for the browser. The API origin is
  // not the frontend origin in any deployment, so this cannot be left relative.
  const base = process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:4000";
  return res.uploadMedia.url.startsWith("http")
    ? res.uploadMedia.url
    : `${base}${res.uploadMedia.url}`;
}

const UPLOAD_MEDIA_MUTATION = `mutation UploadMedia($input: UploadMediaInput!) {
   uploadMedia(input: $input) { url bytes }
 }`;

/** 2MB and three raster formats — the server's avatar limits, mirrored. */
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * A user's own profile picture.
 *
 * A SEPARATE MUTATION from `uploadMedia`, not a folder argument to it, because
 * `uploadMedia` is guarded by `products.manage` — a merchant changing their own
 * avatar holds nothing of the sort. The limits are checked here as well as on
 * the server: rejecting a 40MB drop client-side costs nothing, while
 * base64-encoding it first freezes the tab before the server gets to say no.
 */
export async function uploadAvatar(file: File): Promise<string> {
  if (!AVATAR_TYPES.includes(file.type)) {
    throw new Error("Use a JPG, PNG or WebP image.");
  }
  if (file.size > AVATAR_MAX_BYTES) {
    throw new Error(
      `${file.name} is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 2MB.`,
    );
  }
  const data = await toBase64(file);
  const res = await gql<{ uploadAvatar: { url: string; bytes: number } }>(
    `mutation UploadAvatar($input: UploadAvatarInput!) {
       uploadAvatar(input: $input) { url bytes }
     }`,
    { input: { filename: file.name, contentType: file.type, data } },
    { auth: true },
  );
  return toAbsolute(res.uploadAvatar.url);
}

/**
 * A user's own profile cover.
 *
 * Its own function rather than a `kind` argument to `uploadAvatar`, mirroring
 * the server: the mutation, the folder and the size cap are all different, and
 * a shared function would have to branch on all three to save one import.
 *
 * 4MB against the avatar's 2 — a cover is painted ~1600px wide, so the avatar's
 * limit would reject an ordinary photo. Checked here as well as on the server
 * for the same reason as everywhere else in this file: refusing a 40MB drop
 * client-side is free, while base64-encoding it first freezes the tab before
 * the server can say no.
 */
const BANNER_MAX_BYTES = 4 * 1024 * 1024;

export async function uploadBanner(file: File): Promise<string> {
  if (!AVATAR_TYPES.includes(file.type)) {
    throw new Error("Use a JPG, PNG or WebP image.");
  }
  if (file.size > BANNER_MAX_BYTES) {
    throw new Error(
      `${file.name} is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 4MB.`,
    );
  }
  const data = await toBase64(file);
  const res = await gql<{ uploadBanner: { url: string; bytes: number } }>(
    `mutation UploadBanner($input: UploadBannerInput!) {
       uploadBanner(input: $input) { url bytes }
     }`,
    { input: { filename: file.name, contentType: file.type, data } },
    { auth: true },
  );
  return toAbsolute(res.uploadBanner.url);
}

/**
 * Proof of an invoice payment (046) — a bank receipt, photo or PDF.
 *
 * Its own mutation for the same reason as the avatar: a merchant attaching a
 * receipt to his own "Pay" request holds `wallet.view`, not `products.manage`.
 * 8MB and the one door that also accepts `application/pdf` (a bank statement is
 * as often a PDF as a photo).
 */
const INVOICE_PROOF_MAX_BYTES = 8 * 1024 * 1024;
const INVOICE_PROOF_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

export async function uploadInvoiceProof(file: File): Promise<string> {
  if (!INVOICE_PROOF_TYPES.includes(file.type)) {
    throw new Error("Use a JPG, PNG, WebP or PDF file.");
  }
  if (file.size > INVOICE_PROOF_MAX_BYTES) {
    throw new Error(
      `${file.name} is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 8MB.`,
    );
  }
  const data = await toBase64(file);
  const res = await gql<{ uploadInvoiceProof: { url: string; bytes: number } }>(
    `mutation UploadInvoiceProof($input: UploadInvoiceProofInput!) {
       uploadInvoiceProof(input: $input) { url bytes }
     }`,
    { input: { filename: file.name, contentType: file.type, data } },
    { auth: true },
  );
  // The stored `/uploads/...` path — kept relative, the payment mutation stores
  // it verbatim and the row renderer makes it absolute for display.
  return res.uploadInvoiceProof.url;
}

/**
 * One proof is stored as it is; two or more are bundled by the server into a
 * single .zip. Either way the caller gets back one path.
 */
export async function uploadInvoiceProofs(files: File[]): Promise<string> {
  if (files.length === 1) return uploadInvoiceProof(files[0]);
  if (files.length > 10) throw new Error("Attach at most 10 files.");
  if (files.some((f) => !INVOICE_PROOF_TYPES.includes(f.type))) {
    throw new Error("Use JPG, PNG, WebP or PDF files.");
  }
  if (files.reduce((sum, f) => sum + f.size, 0) > INVOICE_PROOF_MAX_BYTES) {
    throw new Error("The files are over 8MB together.");
  }
  const input = {
    files: await Promise.all(
      files.map(async (f) => ({
        filename: f.name,
        contentType: f.type,
        data: await toBase64(f),
      })),
    ),
  };
  const res = await gql<{ uploadInvoiceProofBundle: { url: string } }>(
    `mutation UploadInvoiceProofBundle($input: UploadInvoiceProofBundleInput!) {
       uploadInvoiceProofBundle(input: $input) { url }
     }`,
    { input },
    { auth: true },
  );
  return res.uploadInvoiceProofBundle.url;
}

/** Relative path from the API → absolute URL for the browser (same rule as `uploadMedia`). */
export function toAbsolute(url: string): string {
  const base = process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:4000";
  return url.startsWith("http") ? url : `${base}${url}`;
}

/**
 * Same mutation as `uploadMedia`, over `XMLHttpRequest` instead of `fetch`.
 *
 * `fetch` has no upload-progress event and no way to abort mid-flight that
 * also stops the browser from finishing the encode/send — `XMLHttpRequest`
 * gives both (`xhr.upload.onprogress`, `xhr.abort()`), which is the entire
 * reason this second path exists. Same endpoint, same mutation string, same
 * base64 payload, same 8MB cap, same response shape and URL handling as
 * `uploadMedia` — the only difference is the transport.
 */
export function uploadMediaWithProgress(
  file: File,
  folder: string,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      assertSupportedMedia(file);
    } catch (e) {
      reject(e instanceof Error ? e : new Error("Unsupported file type"));
      return;
    }
    if (file.type.startsWith("video/")) {
      uploadVideo(file, folder, opts).then(resolve, reject);
      return;
    }
    if (file.size > MAX_BYTES) {
      reject(
        new Error(
          `${file.name} is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 8MB.`,
        ),
      );
      return;
    }
    if (opts.signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    void toBase64(file).then((data) => {
      if (opts.signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }

      const xhr = new XMLHttpRequest();
      xhr.open("POST", graphqlUrl(), true);
      xhr.setRequestHeader("Content-Type", "application/json");
      const token = authStore.access;
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      const perfHeaders = getPerfHeaders();
      for (const [k, v] of Object.entries(perfHeaders)) xhr.setRequestHeader(k, v);

      const onAbort = () => xhr.abort();
      opts.signal?.addEventListener("abort", onAbort);

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !opts.onProgress) return;
        opts.onProgress((event.loaded / event.total) * 100);
      };

      xhr.onerror = () => {
        opts.signal?.removeEventListener("abort", onAbort);
        reject(new Error("Unable to reach the server"));
      };

      xhr.onabort = () => {
        opts.signal?.removeEventListener("abort", onAbort);
        reject(new DOMException("Aborted", "AbortError"));
      };

      xhr.onload = () => {
        opts.signal?.removeEventListener("abort", onAbort);

        /*
          THE HTTP STATUS IS READ FIRST, and it is not optional.

          A GraphQL body is only one of the things this endpoint can answer
          with. Body-parser rejects an oversized payload at the HTTP layer with
          413 and a `{ statusCode, message }` body — no `errors` array, no
          `data` — and the auth layer answers 401 the same shape. Reading only
          `json.data` turned both of those into "The upload did not complete.",
          a sentence that names no cause and points at no fix. Status first
          means the user is told which wall they hit.
        */
        if (xhr.status === 413) {
          reject(
            new Error(
              `${file.name} is too large to send (${Math.round(file.size / 1024 / 1024)}MB). The limit is 8MB.`,
            ),
          );
          return;
        }
        if (xhr.status === 401 || xhr.status === 403) {
          reject(new Error("Your session expired — reload the page and sign in again."));
          return;
        }

        let json: {
          data?: { uploadMedia: { url: string; bytes: number } };
          errors?: Array<{ message: string }>;
          message?: string;
        };
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          reject(
            new Error(
              xhr.status >= 500
                ? `The server failed while saving the file (${xhr.status}).`
                : "The server sent back something unexpected.",
            ),
          );
          return;
        }
        if (json.errors?.length) {
          reject(new Error(json.errors[0].message));
          return;
        }
        if (!json.data) {
          // Anything else non-GraphQL: surface whatever the layer that refused
          // us actually said, with the status, instead of a generic sentence.
          reject(
            new Error(
              json.message
                ? `${json.message} (HTTP ${xhr.status})`
                : `The upload did not complete (HTTP ${xhr.status}).`,
            ),
          );
          return;
        }
        resolve(toAbsolute(json.data.uploadMedia.url));
      };

      xhr.send(
        JSON.stringify({
          query: UPLOAD_MEDIA_MUTATION,
          variables: {
            input: {
              filename: file.name,
              contentType: file.type,
              data,
              folder,
            },
          },
        }),
      );
    }, reject);
  });
}

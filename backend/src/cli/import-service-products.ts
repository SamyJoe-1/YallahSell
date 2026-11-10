/* eslint-disable no-console */
/**
 * Bulk-import SERVICES products from a JSON file.
 *
 *   docker compose exec backend npm run products:import-services -- --merchant 132            # DRY RUN (default)
 *   docker compose exec backend npm run products:import-services -- --merchant 132 --yes      # writes
 *   ... -- --merchant 132 --file storage/imports/service-products.json
 *   ... -- --merchant 132 --limit 5            # first 5 JSON rows only
 *
 * Default file: storage/imports/service-products.json (relative to the backend cwd).
 *
 * JSON row: { title, title_en, title_ar, description_en, description_ar,
 *             category_id, images: [url…], countries: ["AE","SA","KW","QA"] }
 *
 * Every row becomes ONE product:
 *   • Services only  → isDropshipping=false, isWholesale=true, every SKU is a
 *     wholesale row owned by --merchant (same shape the SKU seeder uses for #132).
 *   • One market + ONE SKU per listed country (AE/SA/KW/QA); SKU code is the
 *     normal auto-generated one; no prices, stock 0.
 *   • thumbnail = images[0], gallery = images.
 *   • status = accepted_admin, availability = false (hidden from the storefront).
 *
 * Goes through AdminProductService.save() — the dashboard's own write path — so
 * validation, slug, SKU list, activity log and caches behave as a manual create.
 * Re-running is safe: a product whose English title already exists for this
 * merchant is skipped. A failing row never stops the others (5 in a row do).
 * Images stay as remote URLs; run `npm run media:localize` afterwards to pull
 * them onto our disk.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from '../app.module';
import { AdminProductService } from '../admin/admin.product.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';

const ALLOWED_COUNTRIES = ['AE', 'SA', 'KW', 'QA'] as const;
const MAX_CONSECUTIVE_ERRORS = 5;
const CACHE_NAMESPACES = ['catalog', 'admincount', 'export', 'reports', 'insights', 'lp'] as const;

interface Opts {
  merchant: string;
  file: string;
  yes: boolean;
  limit: number | null;
}

interface RawRow {
  title?: string;
  title_en?: string;
  title_ar?: string;
  description?: string;
  description_en?: string;
  description_ar?: string;
  category_id?: number;
  images?: string[];
  countries?: string[];
}

interface Plan {
  index: number;
  titleEn: string;
  titleAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  categoryId: number;
  images: string[];
  countryCodes: string[];
}

function parseArgs(argv: string[]): Opts {
  const o: Opts = {
    merchant: '',
    file: join(process.cwd(), 'storage', 'imports', 'service-products.json'),
    yes: false,
    limit: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--yes' || a === '-y') o.yes = true;
    else if (a === '--dry-run' || a === '--dry') o.yes = false;
    else if (a === '--merchant') o.merchant = (argv[++i] ?? '').trim();
    else if (a === '--file') o.file = argv[++i] ?? o.file;
    else if (a === '--limit') o.limit = Number(argv[++i]);
    else throw new Error(`Unknown argument "${a}". Options: --merchant <id> (required), --yes, --dry-run, --file path, --limit n`);
  }
  if (argv.includes('--yes') && (argv.includes('--dry-run') || argv.includes('--dry'))) {
    throw new Error('--yes and --dry-run contradict each other.');
  }
  if (!/^\d+$/.test(o.merchant)) throw new Error('--merchant <numeric user id> is required.');
  if (o.limit !== null && (!Number.isInteger(o.limit) || o.limit < 1)) throw new Error('--limit must be a positive integer.');
  return o;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Plain text with newlines → <p> blocks (the product page renders HTML). */
function toHtml(text: string | undefined | null): string | null {
  const lines = (text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines.map((l) => `<p>${esc(l)}</p>`).join('') : null;
}

/** Validate one JSON row. Returns a plan or a list of problems. */
function planRow(raw: RawRow, index: number): { plan?: Plan; errors: string[] } {
  const errors: string[] = [];
  const titleEn = (raw.title_en ?? raw.title ?? '').trim();
  const titleAr = (raw.title_ar ?? '').trim() || titleEn;
  if (!titleEn) errors.push('missing title_en/title');
  if (titleEn.length > 255 || titleAr.length > 255) errors.push('title longer than 255 chars');
  if (!Number.isInteger(raw.category_id) || (raw.category_id as number) < 1) errors.push('missing/invalid category_id');

  const images = [...new Set((raw.images ?? []).map((u) => String(u).trim()).filter(Boolean))];
  for (const u of images) if (!/^https?:\/\//i.test(u)) errors.push(`image is not an http(s) URL: ${u.slice(0, 60)}`);
  if (images[0] && images[0].length > 255) errors.push('thumbnail (images[0]) is longer than 255 chars');

  const countryCodes = [...new Set((raw.countries ?? []).map((c) => String(c).trim().toUpperCase()))];
  if (countryCodes.length === 0) errors.push('no countries');
  for (const c of countryCodes) {
    if (!(ALLOWED_COUNTRIES as readonly string[]).includes(c)) errors.push(`unsupported country "${c}" (allowed: ${ALLOWED_COUNTRIES.join(', ')})`);
  }

  if (errors.length) return { errors };
  return {
    errors,
    plan: {
      index,
      titleEn,
      titleAr,
      descriptionEn: toHtml(raw.description_en ?? raw.description),
      descriptionAr: toHtml(raw.description_ar),
      categoryId: raw.category_id as number,
      images,
      countryCodes,
    },
  };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const mode = opts.yes ? 'EXECUTE' : 'DRY RUN (nothing is written)';

  let rows: RawRow[];
  try {
    const parsed: unknown = JSON.parse(readFileSync(opts.file, 'utf8').replace(/^﻿/, ''));
    if (!Array.isArray(parsed)) throw new Error('top level must be a JSON array');
    rows = parsed as RawRow[];
  } catch (e) {
    throw new Error(
      `Cannot read ${opts.file}: ${(e as Error).message}\n` +
        `Copy the JSON into the container first:\n` +
        `  docker compose exec backend mkdir -p /app/storage/imports\n` +
        `  docker compose cp ./service-products.json backend:/app/storage/imports/service-products.json`,
    );
  }
  if (opts.limit) rows = rows.slice(0, opts.limit);
  console.log(`\n=== Import services products — ${mode} — ${rows.length} row(s) — merchant #${opts.merchant} ===`);
  console.log(`file: ${opts.file}\n`);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService, { strict: false });
  const products = app.get(AdminProductService, { strict: false });
  const cache = app.get(CacheService, { strict: false });
  const storefront = app.get(StorefrontPublisherService, { strict: false });

  let exitCode = 0;
  try {
    const merchant = BigInt(opts.merchant);
    const u = await db.$queryRaw<Array<{ id: bigint }>>(Prisma.sql`SELECT id FROM users WHERE id = ${merchant}`);
    if (u.length === 0) throw new Error(`Merchant (user) #${opts.merchant} does not exist — aborting.`);

    const countries = await db.country.findMany({
      where: { code: { in: [...ALLOWED_COUNTRIES] } },
      select: { id: true, code: true },
    });
    const countryId = new Map(countries.map((c) => [c.code, c.id]));
    const missing = ALLOWED_COUNTRIES.filter((c) => !countryId.has(c));
    if (missing.length) console.log(`! countries not found in DB: ${missing.join(', ')} (rows using them will fail)\n`);

    const catIds = [...new Set(rows.map((r) => r.category_id).filter((x): x is number => Number.isInteger(x)))];
    const cats = await db.category.findMany({ where: { id: { in: catIds } }, select: { id: true } });
    const catOk = new Set(cats.map((c) => c.id));

    const counts = { create: 0, skip: 0, invalid: 0, created: 0, failed: 0, skus: 0 };
    const seenTitles = new Set<string>();
    const toRun: Plan[] = [];

    console.log('--- PLAN ---');
    for (const [i, raw] of rows.entries()) {
      const label = `#${i + 1}`;
      const { plan, errors } = planRow(raw, i);
      if (plan) {
        if (!catOk.has(plan.categoryId)) errors.push(`category ${plan.categoryId} does not exist`);
        for (const c of plan.countryCodes) if (!countryId.has(c)) errors.push(`country ${c} not in DB`);
        if (seenTitles.has(plan.titleEn.toLowerCase())) errors.push('duplicate title earlier in the same file');
        seenTitles.add(plan.titleEn.toLowerCase());
      }
      if (!plan || errors.length) {
        counts.invalid++;
        console.log(`${label} INVALID  ${raw.title_en ?? raw.title ?? '(no title)'} — ${errors.join('; ')}`);
        continue;
      }
      const exists = await db.product.findFirst({
        where: { titleEn: plan.titleEn, createdBy: merchant, deletedAt: null },
        select: { id: true },
      });
      if (exists) {
        counts.skip++;
        console.log(`${label} SKIP     ${plan.titleEn} — already exists as product #${exists.id}`);
        continue;
      }
      counts.create++;
      counts.skus += plan.countryCodes.length;
      toRun.push(plan);
      console.log(
        `${label} CREATE   ${plan.titleEn} — cat ${plan.categoryId} — ${plan.images.length} img — ${plan.countryCodes.length} SKU (${plan.countryCodes.join(', ')})`,
      );
    }

    if (opts.yes) {
      console.log('\n--- EXECUTING ---');
      let streak = 0;
      for (const p of toRun) {
        try {
          const id = await products.save(
            {
              titleEn: p.titleEn,
              titleAr: p.titleAr,
              titleRu: p.titleEn,
              descriptionEn: p.descriptionEn ?? undefined,
              descriptionAr: p.descriptionAr ?? undefined,
              categoryId: p.categoryId,
              thumbnail: p.images[0],
              images: p.images,
              availability: false, // hidden
              isDropshipping: false, // services only
              isWholesale: true,
              sortOrder: 0,
              offers: p.countryCodes.map((code, n) => ({
                countryId: countryId.get(code) as number,
                shipsFromCountryId: countryId.get(code) as number,
                active: true,
                sortOrder: n,
                skus: [
                  {
                    saleType: 'wholesale',
                    merchantId: opts.merchant,
                    varietyKey: '',
                    stock: 0,
                    virtualStock: 0,
                    active: true,
                  },
                ],
              })),
            },
            merchant,
            false,
          );
          // save() always lands on the first review gate; move it to accepted_admin.
          await db.product.update({ where: { id }, data: { status: 'accepted_admin' } });
          counts.created++;
          streak = 0;
          console.log(`#${p.index + 1} CREATED  product #${id} ${p.titleEn}`);
        } catch (e) {
          counts.failed++;
          streak++;
          console.log(`#${p.index + 1} FAILED   ${p.titleEn} — ${(e as Error).message}`);
          if (streak >= MAX_CONSECUTIVE_ERRORS) {
            console.log(`\nStopping: ${MAX_CONSECUTIVE_ERRORS} failures in a row.`);
            exitCode = 1;
            break;
          }
        }
      }
      await Promise.all(CACHE_NAMESPACES.map((ns) => cache.bumpVersion(ns)));
      storefront.publish(['catalog']);
    }

    console.log('\n--- SUMMARY ---');
    console.log(
      `rows ${rows.length} · to create ${counts.create} (${counts.skus} SKUs) · skipped ${counts.skip} · invalid ${counts.invalid}` +
        (opts.yes ? ` · created ${counts.created} · failed ${counts.failed}` : ''),
    );
    if (!opts.yes) console.log('DRY RUN — nothing was written. Re-run with --yes to execute.');
    if (counts.failed || (opts.yes && counts.invalid)) exitCode = exitCode || 1;
  } catch (e) {
    console.error(`\nERROR: ${(e as Error).message}`);
    exitCode = 1;
  } finally {
    await app.close();
  }
  process.exit(exitCode);
}

void main();

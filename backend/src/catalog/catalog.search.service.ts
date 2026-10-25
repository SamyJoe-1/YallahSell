import { Injectable, Logger } from '@nestjs/common';
import { absoluteUploadUrl } from '../common/public-urls';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { Prisma } from '../prisma/catalog/generated';
import { Locale, SearchSuggestionModel } from './catalog.models';
import { pickLocale } from './catalog.mappers';
import { publicProductSql } from './product-status';

/**
 * The marketplace gate, for the two FULLTEXT queries below.
 *
 * Both used to filter on `availability = 1` alone — the pre-009 definition of
 * "visible" — so a product sitting in moderator approval, or one an admin had
 * rejected, appeared in the suggestion dropdown and in the listing's text
 * search while every other storefront query hid it. Same rule as
 * `CatalogService.buildWhere`, now stated once in `product-status.ts` —
 * `availability` is folded back INTO that shared rule (it is the mandatory
 * "Shown"/"Hidden" gate now, not a separate check), so it is no longer ANDed
 * on separately here.
 */
const VISIBLE_SQL_P = publicProductSql('p');
const VISIBLE_SQL = publicProductSql();

interface SearchRow {
  id: number;
  slug: string;
  title_ar: string;
  title_en: string;
  title_ru: string;
  thumbnail: string | null;
  cat_ar: string | null;
  cat_en: string | null;
  cat_ru: string | null;
  score: number;
}

/**
 * Live search behind the navbar box.
 *
 * Two-stage by design:
 *   1. FULLTEXT MATCH…AGAINST in BOOLEAN MODE generates candidates fast. The
 *      index does the work; MySQL never scans the products table.
 *   2. Ranking is refined in the application, where a trailing-wildcard prefix
 *      match and an exact-prefix bonus can be combined — MySQL's relevance
 *      score alone ranks "Wireless Charger Pad" above "Wireless" for the query
 *      "wireless", which is the wrong answer for a suggestion dropdown.
 *
 * The 100ms keystroke debounce is enforced on the client, but this service
 * assumes it will be violated — by a fast typist, a flaky network retry, or
 * anyone with a terminal. Caching per normalized query is what makes that safe:
 * repeated identical queries cost one Redis GET, and CacheService's
 * single-flight collapses a burst of identical misses into one database call.
 */
@Injectable()
export class CatalogSearchService {
  private readonly logger = new Logger(CatalogSearchService.name);
  /**
   * 6h. Same reasoning as the product lists: the keyspace is unbounded (one
   * key per distinct normalised query), so the TTL is a memory bound, not a
   * freshness control — a product-title edit bumps `ver:catalog` and orphans
   * every search key instantly. 300s meant the same popular query re-ran
   * FULLTEXT against MySQL 288 times a day for an unchanged catalog.
   */
  private static readonly TTL = 21_600;
  /** Over-fetch so application-side re-ranking has something to reorder. */
  private static readonly CANDIDATES = 40;
  /** Upper bound on listing-search candidate ids (see matchIds). */
  private static readonly MATCH_CAP = 2000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async suggest(
    qRaw: string,
    locale: Locale,
    limit: number,
  ): Promise<SearchSuggestionModel[]> {
    const q = this.normalize(qRaw);
    if (q.length < 2) return [];

    const v = await this.cache.version('catalog');
    const key = `catalog:v${v}:search:${locale}:${limit}:${q}`;

    return this.cache.getOrLoad(key, CatalogSearchService.TTL, () =>
      this.run(q, locale, limit),
    );
  }

  private async run(
    q: string,
    locale: Locale,
    limit: number,
  ): Promise<SearchSuggestionModel[]> {
    const expr = this.booleanExpression(q);
    // Fire title FULLTEXT and SKU code lookup in parallel; either can fail
    // independently — the other still contributes results.
    const [titleRows, skuProductIds] = await Promise.all([
      expr
        ? this.db
            .$queryRaw<SearchRow[]>`
              SELECT p.id, p.slug, p.title_ar, p.title_en, p.title_ru, p.thumbnail,
                     c.name_ar AS cat_ar, c.name_en AS cat_en, c.name_ru AS cat_ru,
                     MATCH(p.title_ar, p.title_en, p.title_ru)
                       AGAINST (${expr} IN BOOLEAN MODE) AS score
                FROM products p
                LEFT JOIN categories c ON c.id = p.category_id
               WHERE ${VISIBLE_SQL_P}
                 AND MATCH(p.title_ar, p.title_en, p.title_ru)
                       AGAINST (${expr} IN BOOLEAN MODE)
               ORDER BY score DESC, p.sort_order ASC, p.id ASC
               LIMIT ${Prisma.raw(String(CatalogSearchService.CANDIDATES))}
            `
            .catch((e: Error) => {
              this.logger.error(`Title search failed for "${q}": ${e.message}`);
              return [] as SearchRow[];
            })
        : Promise.resolve([] as SearchRow[]),
      this.skuProductIds(q),
    ]);

    // Fetch full product rows for any SKU-matched ids not already in titleRows.
    const titleIds = new Set(titleRows.map((r) => Number(r.id)));
    const extraIds = skuProductIds.filter((id) => !titleIds.has(id));

    let skuRows: SearchRow[] = [];
    if (extraIds.length > 0) {
      const idList = Prisma.raw(extraIds.join(','));
      try {
        skuRows = await this.db.$queryRaw<SearchRow[]>`
          SELECT p.id, p.slug, p.title_ar, p.title_en, p.title_ru, p.thumbnail,
                 c.name_ar AS cat_ar, c.name_en AS cat_en, c.name_ru AS cat_ru,
                 0 AS score
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.id IN (${idList})
             AND ${VISIBLE_SQL_P}
        `;
      } catch (e) {
        this.logger.error(`SKU product fetch failed for "${q}": ${(e as Error).message}`);
      }
    }

    const rows = [...titleRows, ...skuRows];
    if (rows.length === 0) return [];

    // A SKU-code match is near-certain intent — a visitor typing a code is
    // looking for THAT product, not a vaguely-relevant title. Without this,
    // a code match (fulltext `score = 0`, since it never went through
    // FULLTEXT) could be outranked by up to CANDIDATES=40 loosely-relevant
    // title matches and silently fall past `.slice(0, limit)` — "not found"
    // in the dropdown for a product the listing (which has no such cap)
    // finds every time. `skuIds` marks which rows must never be cut this way.
    const skuIds = new Set(skuProductIds);

    return rows
      .map((r) => {
        const title = pickLocale(locale, {
          ar: r.title_ar,
          en: r.title_en,
          ru: r.title_ru,
        });
        // `r.score` is a real float from MATCH…AGAINST for a title row, but a
        // BigInt for a SKU row — mysql2 returns the literal `0 AS score` as a
        // BigInt, not a Number. `rank()` does float arithmetic on it
        // (`+= 100`, `+= 20 - …`), and mixing BigInt into that throws
        // "Cannot mix BigInt and other types" — silently 500ing every
        // suggestion query that included even one SKU-only match. Coerced
        // once, here, rather than trusting every future caller of `rank()` to
        // remember MySQL's per-row type is not fixed by the SQL alias.
        const rank = this.rank(title, q, Number(r.score));
        return { row: r, title, rank: skuIds.has(Number(r.id)) ? rank + 1e6 : rank };
      })
      .sort((a, b) => b.rank - a.rank)
      .slice(0, limit)
      .map(({ row, title }) => ({
        id: String(row.id),
        slug: row.slug,
        title,
        thumbnail: absoluteUploadUrl(row.thumbnail),
        categoryName:
          pickLocale(locale, {
            ar: row.cat_ar,
            en: row.cat_en,
            ru: row.cat_ru,
          }) || undefined,
      }));
  }

  /**
   * FULLTEXT candidate ids for the All Products listing.
   *
   * The listing's free-text filter must NOT be a `LIKE %term%` scan — a
   * leading-wildcard LIKE cannot use any index and reads every row that
   * survives the other filters. Instead the text predicate runs against the
   * same FULLTEXT index as the suggestions, producing an id set that composes
   * with the sidebar filters as an indexed `id IN (...)`.
   *
   * The id list is cached per normalized query (paging and re-filtering the
   * same search re-uses one entry), and capped: a query matching more than
   * MATCH_CAP products is not a search, it is browsing — and the cap keeps the
   * IN-list bounded.
   */
  async matchIds(qRaw: string): Promise<number[]> {
    const q = this.normalize(qRaw);
    if (q.length < 2) return [];

    const v = await this.cache.version('catalog');
    const key = `catalog:v${v}:searchids:${q}`;

    return this.cache.getOrLoad(key, CatalogSearchService.TTL, async () => {
      const expr = this.booleanExpression(q);

      const [titleIds, skuIds] = await Promise.all([
        expr
          ? this.db
              .$queryRaw<{ id: number }[]>`
                SELECT id
                  FROM products
                 WHERE ${VISIBLE_SQL}
                   AND MATCH(title_ar, title_en, title_ru)
                         AGAINST (${expr} IN BOOLEAN MODE)
                 LIMIT ${Prisma.raw(String(CatalogSearchService.MATCH_CAP))}
              `
              .then((rows) => rows.map((r) => Number(r.id)))
              .catch((e: Error) => {
                this.logger.error(`matchIds title failed for "${q}": ${e.message}`);
                return [] as number[];
              })
          : Promise.resolve([] as number[]),
        this.skuProductIds(q),
      ]);

      // Union, deduplicated.
      return [...new Set([...titleIds, ...skuIds])];
    });
  }

  /**
   * Product IDs whose SKU codes begin with `q`, either sale type.
   *
   * SKU codes are not in the FULLTEXT index, so they need their own lookup.
   * 073: codes live on `sku_list` (one row per physical SKU, which also
   * carries product_id) — `idx_sku_list_code` leads with `code`.
   *
   * Used to be `AND sale_type = 'dropshipping'` — "wholesale SKUs are
   * merchant-private and never appear in the public catalog" — which was true
   * back when `isDropshipping` was half the marketplace gate (012). Now that a
   * Services (wholesale) product with `status = accepted_admin` and
   * `availability = true` IS a marketplace product (owner-confirmed), that
   * restriction just meant a customer typing a Services product's SKU code
   * got "not found" no matter what. The product-level visibility gate is
   * still enforced downstream (`VISIBLE_SQL_P` here, `buildWhere` for the
   * listing) — this function only needs to find candidate ids, not decide
   * who gets to see them.
   *
   * Returns an empty list on any error — search degrades, never 500s.
   */
  private async skuProductIds(q: string): Promise<number[]> {
    const prefix = q + '%';
    try {
      const rows = await this.db.$queryRaw<{ product_id: number }[]>`
        SELECT DISTINCT product_id
          FROM sku_list
         WHERE LOWER(code) LIKE ${prefix}
         LIMIT ${Prisma.raw(String(CatalogSearchService.MATCH_CAP))}
      `;
      return rows.map((r) => Number(r.product_id));
    } catch (e) {
      this.logger.error(`SKU code search failed for "${q}": ${(e as Error).message}`);
      return [];
    }
  }

  /**
   * Lowercase, collapse whitespace, strip control characters.
   *
   * Normalization is also what makes the cache effective: "Wireless  Charger",
   * "wireless charger" and "WIRELESS CHARGER " must be one cache entry, not
   * three. A search box generates enormous near-duplicate traffic.
   */
  private normalize(raw: string): string {
    return (
      raw
        .toLowerCase()
        // Strip C0/C1 control characters. They can never match anything in the
        // index, and leaving them in fragments the cache: two queries that look
        // identical to a human must not become two Redis entries.
        .replace(/\p{C}/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120)
    );
  }

  /**
   * Build the BOOLEAN MODE expression.
   *
   * Every character that means something to the boolean parser (+ - > < ( ) ~
   * * " @) is stripped from the user's tokens first, and the operators we want
   * are then added by us. This is the injection boundary for full-text search:
   * an unstripped `*` or `-` lets a visitor rewrite the query's logic, and a
   * lone `-term` returns the entire catalog.
   *
   * Each token gets a trailing `*` so suggestions appear while the word is
   * still being typed — "wirel" must match "wireless" on the 5th keystroke.
   */
  private booleanExpression(q: string): string | null {
    const tokens = q
      .split(' ')
      .map((t) => t.replace(/[+\-><()~*"@]/g, ''))
      .filter((t) => t.length > 0);

    if (tokens.length === 0) return null;

    // Leading `+` on all but the last token: every completed word must be
    // present, while the final (still-being-typed) token stays a prefix match.
    return tokens
      .map((t, i) => (i === tokens.length - 1 ? `+${t}*` : `+${t}`))
      .join(' ');
  }

  /**
   * Application-side re-rank. MySQL relevance is a decent candidate score but a
   * poor suggestion order: for a dropdown, a title that STARTS with the query
   * is almost always the intended result, and a shorter title that matches is
   * more likely the canonical product than a longer one containing it.
   */
  private rank(title: string, q: string, score: number): number {
    const t = title.toLowerCase();
    let r = score;
    if (t.startsWith(q)) r += 100;
    else if (t.includes(q)) r += 40;
    // Mild preference for concise titles, capped so it cannot dominate.
    r += Math.max(0, 20 - t.length / 10);
    return r;
  }
}

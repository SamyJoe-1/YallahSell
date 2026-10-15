import { RESERVED_SLUGS } from './blog.constants';

/**
 * URL slug from a title, for BOTH scripts.
 *
 * Arabic letters are kept (Google indexes and displays Unicode paths fine, and
 * an Arabic reader searching in Arabic sees their words in the URL); diacritics
 * (tashkeel) and tatweel are stripped because they make visually-identical
 * slugs differ. Latin is lowercased and accent-folded.
 */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // Latin combining accents
    .replace(/[ً-ٰٟـ]/g, '') // Arabic tashkeel + tatweel
    .toLowerCase()
    .replace(/[^a-z0-9ء-ي٠-٩\s-]/g, ' ')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160)
    .replace(/-+$/g, '');
}

/** Normalizes a client-supplied slug and returns a reason when it is unusable. */
export function validateSlug(raw: string): { slug: string; error?: string } {
  const slug = slugify(raw);
  if (slug.length < 2) return { slug, error: 'Slug is too short' };
  if (RESERVED_SLUGS.has(slug)) return { slug, error: `"${slug}" is reserved` };
  if (/^\d+$/.test(slug)) return { slug, error: 'Slug cannot be only digits' };
  return { slug };
}

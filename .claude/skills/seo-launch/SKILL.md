---
name: seo-launch
description: Audit and fix a web project against a 19-point SEO/launch checklist (SSR, robots.txt, sitemap, titles, meta descriptions, H1, canonicals, OG images, 404, 301s, WebP+alt, lazy loading, Organization schema, breadcrumbs, internal links, GA4, Search Console, privacy policy, contact form). Use when the user asks for an SEO audit, launch readiness check, pre-launch checklist, or to "make the site SEO ready" in any framework.
---

# SEO Launch Checklist

Framework-agnostic. Works for Laravel/Blade, Next.js, Nuxt, Astro, SvelteKit, WordPress, static HTML, etc.

## Workflow

1. **Load context.** If `PROJECT_SUMMARY.md` or `SEO-AUDIT.md` exists in the repo root, read it first and trust it; only re-scan files changed since its date.
2. **Detect stack.** Read `composer.json` / `package.json` / config files to identify framework, router, layout/template entry points, image pipeline, mail setup.
3. **Ask once, upfront** (single batch, skip anything already in the repo/.env):
   - Production domain (with/without `www`, https)
   - Default locale(s) + whether the site is multilingual (affects `hreflang`, sitemap)
   - Organization: legal name, logo URL, social profile URLs (`sameAs`), contact email/phone
   - GA4 Measurement ID (`G-XXXX`) and whether consent banner is required (EU/GDPR, Saudi PDPL)
   - Search Console verification method (DNS TXT preferred, or HTML meta token)
   - Contact form recipient email + mail driver
   - Mode: **audit only** or **audit + fix**
4. **Audit** every item below. Output a status table: `# | Item | Status (✅/⚠️/❌) | Evidence (file:line) | Fix`.
5. **Fix** (if approved): smallest change per item, reuse existing layouts/components, put config values in `.env`/config not hardcoded. Show before/after of changed parts only.
6. **Verify** with real checks (curl/headers/build output), not assumptions.
7. **Write `SEO-AUDIT.md`** in repo root: date, stack, table, what was fixed, what remains manual (GSC submission, GA4 property setup).

## The 19 checks

### 1. Server-side rendering
- Check: `curl -s <url> | grep -i "<title\|<h1\|<meta name=\"description"` returns real content in raw HTML (not empty shell / only `<div id="app">`).
- Fix: SSR or SSG/prerender for indexable routes. Blade is SSR by default; SPA (Vue/React via Inertia) → enable Inertia SSR or prerender public pages.
- Note: Google can render JS, but other crawlers and social scrapers (OG) often cannot. Source: https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics

### 2. robots.txt
- Check: `/robots.txt` returns 200, `text/plain`, does NOT `Disallow: /` in production, does not block CSS/JS, contains `Sitemap: https://domain/sitemap.xml`.
- Block admin/cart/checkout/search-result/filter URLs if they should not be crawled.
- robots.txt does not prevent indexing — use `noindex` meta/header for that. Source: https://developers.google.com/search/docs/crawling-indexing/robots/intro

### 3. sitemap.xml
- Check: valid XML, absolute canonical URLs only, 200-status pages only, no `noindex`/redirected URLs, `<lastmod>` accurate. Max 50,000 URLs / 50MB uncompressed per file, else sitemap index.
- Fix: generate dynamically from DB/routes (Laravel: `spatie/laravel-sitemap` or a route + cached view). Source: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap

### 4. Unique title tags
- Check: every indexable route has a `<title>`; no duplicates across pages; descriptive, page-specific first, brand last (`Product Name | Brand`).
- Fix: per-page title section/prop with layout fallback. Source: https://developers.google.com/search/docs/appearance/title-link

### 5. Meta description
- Check: unique per page, summarizes page content, no duplicates/boilerplate. No hard length rule; Google truncates by pixel width (~150–160 chars is a common practical target).
- Source: https://developers.google.com/search/docs/appearance/snippet

### 6. One H1 per page
- Check: exactly one `<h1>` describing the page; logical H2/H3 order.
- Note: Google does not penalize multiple H1s — this is a clarity/accessibility best practice, not a ranking requirement. Keep it as a convention.

### 7. Canonical tags
- Check: `<link rel="canonical" href="ABSOLUTE_URL">` on every indexable page, self-referencing, matches the sitemap URL, strips tracking/sort/filter params, consistent http→https and www/non-www.
- Source: https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls

### 8. Open Graph images
- Check: `og:title`, `og:description`, `og:image` (absolute URL, 1200×630 recommended), `og:url`, `og:type`, plus `twitter:card=summary_large_image`. Per-page image where meaningful (products/posts), default fallback otherwise.
- Validate with platform debuggers (Facebook Sharing Debugger, LinkedIn Post Inspector). Source: https://ogp.me/

### 9. Custom 404 page
- Check: `curl -o /dev/null -w "%{http_code}" https://domain/nonexistent-xyz` returns **404** (not 200 = soft 404). Page is branded, has nav/search/links home.
- Laravel: `resources/views/errors/404.blade.php`; also make missing model lookups 404 (`findOrFail`, route model binding).
- Source: https://developers.google.com/search/docs/crawling-indexing/http-network-errors

### 10. 301 redirects
- Check: http→https, non-canonical host→canonical host, trailing slash consistency, old/changed slugs → new URL. Single hop (no chains/loops). Permanent = 301/308.
- Fix: server level (nginx/.htaccess) for host/protocol; app level (redirects table/middleware) for slug changes — auto-create redirect when a slug is edited.
- Source: https://developers.google.com/search/docs/crawling-indexing/301-redirects

### 11. Alt text + WebP images
- Check: every content `<img>` has meaningful `alt`; decorative images `alt=""`. Images served as WebP/AVIF with fallback via `<picture>` where needed; explicit `width`/`height` to prevent CLS.
- Fix: convert on upload (Laravel: Intervention Image / spatie/image) and store alt text in DB for user-uploaded images.
- Source: https://developers.google.com/search/docs/appearance/google-images

### 12. Lazy loading
- Check: below-the-fold images/iframes use `loading="lazy"`. The LCP/hero image must NOT be lazy-loaded (use `fetchpriority="high"` instead).
- Source: https://web.dev/articles/browser-level-image-lazy-loading

### 13. Organization schema
- Check: JSON-LD `Organization` (or more specific subtype e.g. `OnlineStore`) on homepage with `name`, `url`, `logo`, `sameAs`, `contactPoint`. Valid in Rich Results Test.
- Source: https://developers.google.com/search/docs/appearance/structured-data/organization

### 14. Breadcrumbs
- Check: visible breadcrumb UI on nested pages + matching `BreadcrumbList` JSON-LD with absolute URLs and correct positions.
- Source: https://developers.google.com/search/docs/appearance/structured-data/breadcrumb

### 15. Internal links
- Check: real `<a href>` links (not JS click handlers), descriptive anchor text (not "click here"), no orphan pages (every sitemap URL reachable via links), no broken internal links (crawl and report 4xx/5xx).
- Source: https://developers.google.com/search/docs/crawling-indexing/links-crawlable

### 16. Google Analytics (GA4)
- Check: gtag/GTM loaded once, Measurement ID from env, only in production, key events tracked (form submit, purchase/lead). If consent required: Consent Mode v2 + banner, tags fire only per consent.
- Sources: https://developers.google.com/tag-platform/gtagjs/install , https://developers.google.com/tag-platform/security/guides/consent

### 17. Search Console
- Check: domain property verified (DNS TXT preferred; HTML meta tag fallback from env). Sitemap submitted (manual step — list it in SEO-AUDIT.md).
- Source: https://support.google.com/webmasters/answer/9008080

### 18. Privacy Policy
- Check: page exists, linked in footer and near forms/cookie banner, covers data collected (forms, analytics cookies, third parties), contact for data requests, last-updated date.
- Do not write legal text as final — generate a draft and flag it for legal review.

### 19. Working contact form
- Check: server-side validation, CSRF protection, spam protection (honeypot + rate limiting, optional captcha), success/error states, email actually delivered (send a real test, check mail log/queue), submission stored in DB as backup, links to privacy policy.
- Laravel: FormRequest + `throttle` middleware + queued Mailable.

## Rules
- Never claim a check passes without evidence (file:line, curl output, or build output).
- Production-only items (GA4, verification tags, `index` robots) must be env-gated so staging stays `noindex`.
- Don't add packages if the framework already provides the feature.
- Manual steps outside the codebase (GSC submission, GA4 property creation, DNS records) go in a "Manual actions" list in SEO-AUDIT.md.

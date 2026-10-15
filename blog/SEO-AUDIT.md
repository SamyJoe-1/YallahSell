# SEO audit — YallahSell Blog (`yallahsell.com/blog`)

- **Date:** 2026-10-15
- **Stack:** Next.js 16.2.10 App Router (ISR), React 19.2.4, Tailwind 4, basePath `/blog`; data from NestJS GraphQL (`yallahsell_blog`).
- **Mode:** audit + fix (built SEO-first; this records the evidence).
- **Lighthouse 12.8.2** (mobile, simulated throttling, production build, 2026-10-15):

| Page | Performance | Accessibility | Best practices | SEO | CLS | Observed FCP = LCP |
|---|---|---|---|---|---|---|
| `/blog` | 95 | 100 | 100 | 100 | 0 | 0.26 s |
| `/blog/<post>` | 95 | 100 | 100 | 100 | 0 | 0.40 s |
| `/blog/ar` | 93 | 100 | 100 | 100 | 0 | 0.28 s |

Simulated LCP is 2.7 s. That is Lantern charging the ~160 KB (gzip) async
React/Next runtime to a slow-4G model; the real trace's LCP equals FCP. The
runtime is the remaining cost, and removing it would mean dropping React.

| # | Item | Status | Evidence | Notes |
|---|---|---|---|---|
| 1 | Server-side rendering | ✅ | every route SSR/ISR (`next build` table: ○/●) | Title, H1, description and full article in raw HTML. |
| 2 | robots.txt | ✅ | `frontend/src/app/robots.ts` | Lists `/blog/sitemap.xml`; AI crawlers explicitly allowed. Admin is `/blog-admin` on the dashboard (noindex + auth). |
| 3 | sitemap.xml | ✅ | `src/app/sitemap.xml/route.ts`, `src/app/sitemaps/[file]/route.ts` | Index → categories + 40k-URL post shards; hreflang alternates; `lastmod` from real update time. |
| 4 | Unique titles | ✅ | `lib/seo.ts pageMeta` | `Post title · YallahSell Blog`; optional SEO title per language. |
| 5 | Meta description | ✅ | `pageMeta` | Per post (meta description or summary), per category. |
| 6 | One H1 | ✅ | `curl … | grep -c "<h1"` → 1 | Editor content can't emit h1 (renderer demotes to h2). |
| 7 | Canonical | ✅ | `<link rel="canonical">` self-referencing, absolute | Paginated pages are `noindex,follow`; `/blog/en/*` 308s to the unprefixed URL. |
| 8 | Open Graph | ✅ | `[slug]/og.png/route.tsx` | Per-post 1200×630 card (Arabic font included), `og:type=article` + times, `twitter:card=summary_large_image`. |
| 9 | Custom 404 | ✅ | `/blog/does-not-exist` → **404** | Branded, search box, latest posts. Invalid cursors 404 too (no soft-404 duplicates). |
| 10 | 301 redirects | ✅ | `blog_slug_redirects` + `permanentRedirect` | Every slug edit leaves a permanent one-hop redirect. Host/https at nginx/Cloudflare. |
| 11 | Alt + WebP/AVIF | ✅ | `next.config.ts images.formats` | AVIF→WebP negotiated; width/height stored for every image (no CLS); editor asks for alt on every upload; SEO checklist flags missing alt. |
| 12 | Lazy loading | ✅ | renderer adds `loading="lazy"` to content images | LCP cover/lead image `priority` + `fetchpriority=high`. |
| 13 | Organization schema | ✅ | `lib/seo.ts` | References the main site's `#organization` entity (one entity, not two); WebSite + SearchAction + Blog on home. |
| 14 | Breadcrumbs | ✅ | visible nav + `BreadcrumbList` on post & category | |
| 15 | Internal links | ✅ | real `<a href>` everywhere, related posts, category rails, RSS | Editor checklist requires ≥1 internal link. |
| 16 | GA4 | ➖ | — | Replaced by first-party analytics (`/blog-admin`). Add GA4 later via env if wanted. |
| 17 | Search Console | ⚠️ manual | `NEXT_PUBLIC_GSC_VERIFICATION` | Prefer DNS TXT. Submit sitemap after deploy. |
| 18 | Privacy policy | ✅ | footer links to the main site's `/privacy` | Analytics are cookieless (daily-rotating hash, no stored IP). Ads: AdSense needs a consent banner in EU/UK traffic. |
| 19 | Contact form | ➖ | — | Not part of a blog; footer links to the main site. |

## GEO / AI-agent readiness

- `/blog/llms.txt` — topics + latest articles in both languages with one-line summaries; linked from the main `/llms.txt`.
- Each post opens with a self-contained summary (`.post-summary`, `speakable`), FAQ blocks emit `FAQPage`, and `abstract` / `wordCount` / `timeRequired` are in the BlogPosting JSON-LD.
- RSS 2.0 per language (`/blog/feed.xml`, `/blog/ar/feed.xml`), declared via `<link rel="alternate">`.
- Analytics separates **AI assistants** (ChatGPT, Perplexity, Claude, Gemini, Copilot…) from search, so GEO traffic is measurable.

## Manual actions

1. Set `BLOG_INDEXABLE=1` on the **production** build only.
2. Verify the domain in Search Console (DNS TXT); submit `/blog/sitemap.xml`.
3. Run the Rich Results Test on one live post.
4. If AdSense is enabled: configure a CMP / consent banner for EEA/UK visitors (Google requirement).

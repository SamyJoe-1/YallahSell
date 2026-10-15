import sanitizeHtml from 'sanitize-html';
import { slugify } from './blog.slug';

/**
 * Editor document (Tiptap/ProseMirror JSON) → public HTML, rendered ONCE at
 * save time. Public reads ship the stored string; nothing renders or sanitizes
 * on the hot path.
 *
 * Two layers, deliberately:
 *  1. An allow-list RENDERER — unknown node types and marks are dropped, so the
 *     editor JSON can never smuggle markup in by inventing a node.
 *  2. sanitize-html over the result — defence in depth, in case a renderer
 *     branch is ever written wrong.
 *
 * Also derives everything SEO needs from the same walk: TOC (h2/h3 with stable
 * ids), FAQ pairs (→ FAQPage JSON-LD), word count, reading time, and the two
 * in-content ad anchors.
 */

export interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
}

export interface TocEntry {
  id: string;
  text: string;
  level: 2 | 3;
}
export interface FaqEntry {
  q: string;
  a: string;
}
export interface RenderedContent {
  html: string;
  toc: TocEntry[];
  faq: FaqEntry[];
  wordCount: number;
  readingMinutes: number;
}

const esc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 10000
    ? Math.round(v)
    : undefined;

/** http(s), mailto, site-relative and in-page anchors only. */
export function safeHref(raw: string): string | null {
  const h = raw.trim();
  if (/^(https?:\/\/|mailto:)/i.test(h)) return h;
  if (/^\/(?!\/)/.test(h) || h.startsWith('#')) return h;
  return null;
}

/** https or our own /uploads — never data:, javascript:, protocol-relative. */
function safeSrc(raw: string): string | null {
  const s = raw.trim();
  // Our own uploads are stored ORIGIN-LESS: the dashboard inserts them with
  // whatever API origin it runs against (http://localhost:4000 in dev), and
  // the public blog resolves `/uploads/…` against its own asset origin.
  const own = /^https?:\/\/[^/]+(\/uploads\/[A-Za-z0-9/_.-]+)$/i.exec(s);
  if (own) return own[1];
  if (/^https:\/\//i.test(s) || /^\/uploads\//.test(s)) return s;
  return null;
}

function youtubeId(raw: string): string | null {
  const m =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(
      raw,
    );
  return m ? m[1] : null;
}

function plainText(n: PMNode): string {
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'hardBreak') return ' ';
  return (n.content ?? []).map(plainText).join(n.type === 'paragraph' ? '' : ' ');
}

const SITE_HOST = (process.env.BLOG_PUBLIC_HOST ?? 'yallahsell.com').toLowerCase();

function renderText(n: PMNode): string {
  let out = esc(n.text ?? '');
  for (const m of n.marks ?? []) {
    switch (m.type) {
      case 'bold':
        out = `<strong>${out}</strong>`;
        break;
      case 'italic':
        out = `<em>${out}</em>`;
        break;
      case 'underline':
        out = `<u>${out}</u>`;
        break;
      case 'strike':
        out = `<s>${out}</s>`;
        break;
      case 'code':
        out = `<code>${out}</code>`;
        break;
      case 'link': {
        const href = safeHref(str(m.attrs?.href));
        if (!href) break;
        let external = false;
        try {
          external =
            /^https?:/i.test(href) && new URL(href).hostname.toLowerCase() !== SITE_HOST;
        } catch {
          external = false;
        }
        const rel = external
          ? ` rel="noopener${m.attrs?.nofollow ? ' nofollow' : ''}" target="_blank"`
          : '';
        out = `<a href="${esc(href)}"${rel}>${out}</a>`;
        break;
      }
      default:
        break; // unknown mark: text kept, mark dropped
    }
  }
  return out;
}

export function renderContent(doc: PMNode): RenderedContent {
  const toc: TocEntry[] = [];
  const faq: FaqEntry[] = [];
  const usedIds = new Set<string>();
  let words = 0;

  const uniqueId = (text: string): string => {
    const base = slugify(text) || 'section';
    let id = base;
    for (let i = 2; usedIds.has(id); i++) id = `${base}-${i}`;
    usedIds.add(id);
    return id;
  };

  const children = (n: PMNode): string => (n.content ?? []).map(render).join('');

  function render(n: PMNode): string {
    switch (n.type) {
      case 'text':
        words += (n.text ?? '').split(/\s+/).filter(Boolean).length;
        return renderText(n);
      case 'hardBreak':
        return '<br>';
      case 'paragraph': {
        const inner = children(n);
        return inner ? `<p>${inner}</p>` : '';
      }
      case 'heading': {
        // The page title is the ONE h1 — content headings start at h2.
        const raw = num(n.attrs?.level) ?? 2;
        const level = Math.min(Math.max(raw, 2), 4) as 2 | 3 | 4;
        const text = plainText(n).trim();
        const id = uniqueId(text);
        if (level <= 3 && text) toc.push({ id, text, level: level as 2 | 3 });
        return `<h${level} id="${esc(id)}">${children(n)}</h${level}>`;
      }
      case 'bulletList':
        return `<ul>${children(n)}</ul>`;
      case 'orderedList':
        return `<ol>${children(n)}</ol>`;
      case 'listItem':
        return `<li>${children(n)}</li>`;
      case 'blockquote':
        return `<blockquote>${children(n)}</blockquote>`;
      case 'codeBlock':
        return `<pre><code>${esc(plainText(n))}</code></pre>`;
      case 'horizontalRule':
        return '<hr>';
      case 'image': {
        const src = safeSrc(str(n.attrs?.src));
        if (!src) return '';
        const alt = esc(str(n.attrs?.alt));
        const w = num(n.attrs?.width);
        const h = num(n.attrs?.height);
        const caption = str(n.attrs?.title);
        const dims = w && h ? ` width="${w}" height="${h}"` : '';
        const img = `<img src="${esc(src)}" alt="${alt}"${dims} loading="lazy" decoding="async">`;
        return caption
          ? `<figure>${img}<figcaption>${esc(caption)}</figcaption></figure>`
          : `<figure>${img}</figure>`;
      }
      case 'youtube': {
        const id = youtubeId(str(n.attrs?.src));
        if (!id) return '';
        // Facade: a thumbnail + button. The ~1MB player loads only on click.
        return `<div class="yt-lite" data-yt="${id}"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="${esc(str(n.attrs?.title) || 'Video')}" width="480" height="360" loading="lazy" decoding="async"><button type="button" aria-label="Play video"></button></div>`;
      }
      case 'table':
        return `<div class="table-wrap"><table>${children(n)}</table></div>`;
      case 'tableRow':
        return `<tr>${children(n)}</tr>`;
      case 'tableHeader':
        return `<th>${children(n)}</th>`;
      case 'tableCell':
        return `<td>${children(n)}</td>`;
      case 'faqList': {
        const items = Array.isArray(n.attrs?.items) ? n.attrs.items : [];
        const rows: string[] = [];
        for (const it of items as Array<Record<string, unknown>>) {
          const q = str(it?.q).trim().slice(0, 300);
          const a = str(it?.a).trim().slice(0, 2000);
          if (!q || !a) continue;
          faq.push({ q, a });
          words += `${q} ${a}`.split(/\s+/).filter(Boolean).length;
          rows.push(`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`);
        }
        return rows.length ? `<section class="faq">${rows.join('')}</section>` : '';
      }
      case 'callout':
        return `<aside class="callout">${children(n)}</aside>`;
      default:
        return ''; // unknown node: dropped entirely
    }
  }

  const blocks = (doc.content ?? []).map(render).filter(Boolean);

  // In-content ad anchors: after block 3, and at ~60% on long articles. Never
  // directly before a heading (an ad between a heading and its text reads as
  // the section's content — a policy violation on AdSense).
  const anchors: Array<[number, string]> = [];
  if (blocks.length >= 6) anchors.push([3, 'post_incontent_1']);
  if (blocks.length >= 14) anchors.push([Math.floor(blocks.length * 0.6), 'post_incontent_2']);
  const isHeading = (b: string | undefined): boolean => !!b && /^<h[2-4]/.test(b);
  // Reverse order so the earlier anchor's index is not shifted by the later one.
  for (const [at, key] of anchors.reverse()) {
    let i = at;
    // Neither directly before a heading nor directly after one.
    while (i < blocks.length - 1 && (isHeading(blocks[i]) || isHeading(blocks[i - 1]))) i++;
    blocks.splice(i, 0, `<div data-ys-slot="${key}"></div>`);
  }

  const html = sanitizeHtml(blocks.join('\n'), {
    allowedTags: [
      'p', 'br', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
      'hr', 'strong', 'em', 'u', 's', 'a', 'img', 'figure', 'figcaption', 'div',
      'button', 'table', 'tr', 'th', 'td', 'section', 'details', 'summary', 'aside',
    ],
    allowedAttributes: {
      a: ['href', 'rel', 'target'],
      img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
      h2: ['id'],
      h3: ['id'],
      h4: ['id'],
      div: ['class', 'data-yt', 'data-ys-slot'],
      button: ['type', 'aria-label'],
      section: ['class'],
      aside: ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
  });

  return {
    html,
    toc,
    faq,
    wordCount: words,
    // 230 wpm English; Arabic reads a little slower but the same figure is
    // within a minute for any realistic article.
    readingMinutes: Math.max(1, Math.round(words / 230)),
  };
}

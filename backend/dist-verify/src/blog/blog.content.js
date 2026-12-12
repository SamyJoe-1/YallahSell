"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.safeHref = safeHref;
exports.renderContent = renderContent;
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const blog_slug_1 = require("./blog.slug");
const esc = (s) => s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const str = (v) => (typeof v === 'string' ? v : '');
const num = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 10000
    ? Math.round(v)
    : undefined;
function safeHref(raw) {
    const h = raw.trim();
    if (/^(https?:\/\/|mailto:)/i.test(h))
        return h;
    if (/^\/(?!\/)/.test(h) || h.startsWith('#'))
        return h;
    return null;
}
function safeSrc(raw) {
    const s = raw.trim();
    const own = /^https?:\/\/[^/]+(\/uploads\/[A-Za-z0-9/_.-]+)$/i.exec(s);
    if (own)
        return own[1];
    if (/^https:\/\//i.test(s) || /^\/uploads\//.test(s))
        return s;
    return null;
}
function youtubeId(raw) {
    const m = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(raw);
    return m ? m[1] : null;
}
function plainText(n) {
    if (n.type === 'text')
        return n.text ?? '';
    if (n.type === 'hardBreak')
        return ' ';
    return (n.content ?? []).map(plainText).join(n.type === 'paragraph' ? '' : ' ');
}
const SITE_HOST = (process.env.BLOG_PUBLIC_HOST ?? 'yallahsell.com').toLowerCase();
function renderText(n) {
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
                if (!href)
                    break;
                let external = false;
                try {
                    external =
                        /^https?:/i.test(href) && new URL(href).hostname.toLowerCase() !== SITE_HOST;
                }
                catch {
                    external = false;
                }
                const rel = external
                    ? ` rel="noopener${m.attrs?.nofollow ? ' nofollow' : ''}" target="_blank"`
                    : '';
                out = `<a href="${esc(href)}"${rel}>${out}</a>`;
                break;
            }
            default:
                break;
        }
    }
    return out;
}
function renderContent(doc) {
    const toc = [];
    const faq = [];
    const usedIds = new Set();
    let words = 0;
    const uniqueId = (text) => {
        const base = (0, blog_slug_1.slugify)(text) || 'section';
        let id = base;
        for (let i = 2; usedIds.has(id); i++)
            id = `${base}-${i}`;
        usedIds.add(id);
        return id;
    };
    const children = (n) => (n.content ?? []).map(render).join('');
    function render(n) {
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
                const raw = num(n.attrs?.level) ?? 2;
                const level = Math.min(Math.max(raw, 2), 4);
                const text = plainText(n).trim();
                const id = uniqueId(text);
                if (level <= 3 && text)
                    toc.push({ id, text, level: level });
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
                if (!src)
                    return '';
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
                if (!id)
                    return '';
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
                const rows = [];
                for (const it of items) {
                    const q = str(it?.q).trim().slice(0, 300);
                    const a = str(it?.a).trim().slice(0, 2000);
                    if (!q || !a)
                        continue;
                    faq.push({ q, a });
                    words += `${q} ${a}`.split(/\s+/).filter(Boolean).length;
                    rows.push(`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`);
                }
                return rows.length ? `<section class="faq">${rows.join('')}</section>` : '';
            }
            case 'callout':
                return `<aside class="callout">${children(n)}</aside>`;
            default:
                return '';
        }
    }
    const blocks = (doc.content ?? []).map(render).filter(Boolean);
    const anchors = [];
    if (blocks.length >= 6)
        anchors.push([3, 'post_incontent_1']);
    if (blocks.length >= 14)
        anchors.push([Math.floor(blocks.length * 0.6), 'post_incontent_2']);
    const isHeading = (b) => !!b && /^<h[2-4]/.test(b);
    for (const [at, key] of anchors.reverse()) {
        let i = at;
        while (i < blocks.length - 1 && (isHeading(blocks[i]) || isHeading(blocks[i - 1])))
            i++;
        blocks.splice(i, 0, `<div data-ys-slot="${key}"></div>`);
    }
    const html = (0, sanitize_html_1.default)(blocks.join('\n'), {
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
        readingMinutes: Math.max(1, Math.round(words / 230)),
    };
}
//# sourceMappingURL=blog.content.js.map
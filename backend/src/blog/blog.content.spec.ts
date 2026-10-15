import { renderContent, safeHref, type PMNode } from './blog.content';
import { slugify, validateSlug } from './blog.slug';
import { decodeCursor, encodeCursor } from './blog.cursor';

const p = (text: string, marks?: PMNode['marks']): PMNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text, marks }],
});
const h = (level: number, text: string): PMNode => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});
const doc = (...content: PMNode[]): PMNode => ({ type: 'doc', content });

describe('slugify / validateSlug', () => {
  it('lowercases, folds accents and hyphenates Latin', () => {
    expect(slugify('  Café Owners: 10 COD Tips!! ')).toBe('cafe-owners-10-cod-tips');
  });
  it('keeps Arabic letters and strips tashkeel/tatweel', () => {
    expect(slugify('الدَّفْعُ عنـــد الاستلام')).toBe('الدفع-عند-الاستلام');
  });
  it('refuses reserved, digit-only and too-short slugs', () => {
    expect(validateSlug('category').error).toMatch(/reserved/);
    expect(validateSlug('2026').error).toMatch(/digits/);
    expect(validateSlug('!').error).toMatch(/short/);
    expect(validateSlug('Good Slug').error).toBeUndefined();
  });
});

describe('renderContent', () => {
  it('drops unknown nodes and never emits script', () => {
    const out = renderContent(
      doc(
        { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] } as PMNode,
        p('<img src=x onerror=alert(1)>'),
      ),
    );
    // No REAL tag survives; the attacker's text is present only as escaped text.
    expect(out.html).not.toMatch(/<script|<img src=x/);
    expect(out.html).toContain('&lt;img');
  });

  it('rejects javascript: links but keeps safe ones, marking externals', () => {
    const out = renderContent(
      doc(
        p('bad', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
        p('ext', [{ type: 'link', attrs: { href: 'https://example.com/x', nofollow: true } }]),
        p('int', [{ type: 'link', attrs: { href: '/blog/other' } }]),
      ),
    );
    expect(out.html).not.toContain('javascript:');
    expect(out.html).toContain('<a href="https://example.com/x" rel="noopener nofollow" target="_blank">ext</a>');
    expect(out.html).toContain('<a href="/blog/other">int</a>');
    expect(safeHref('//evil.com')).toBeNull();
  });

  it('demotes h1 to h2, builds a TOC with unique ids', () => {
    const out = renderContent(doc(h(1, 'Intro'), h(2, 'Intro'), h(3, 'Details'), h(4, 'Deep')));
    expect(out.html).not.toContain('<h1');
    expect(out.toc).toEqual([
      { id: 'intro', text: 'Intro', level: 2 },
      { id: 'intro-2', text: 'Intro', level: 2 },
      { id: 'details', text: 'Details', level: 3 },
    ]);
  });

  it('only allows https or /uploads images, lazy + sized', () => {
    const out = renderContent(
      doc(
        { type: 'image', attrs: { src: 'data:image/png;base64,AAA', alt: 'x' } },
        { type: 'image', attrs: { src: '/uploads/blog/a.webp', alt: 'A "q"', width: 800, height: 450 } },
      ),
    );
    expect(out.html).not.toContain('data:');
    expect(out.html).toContain('src="/uploads/blog/a.webp"');
    expect(out.html).toContain('width="800" height="450"');
    expect(out.html).toContain('loading="lazy"');
  });

  it('stores our own uploads origin-less, whatever API origin inserted them', () => {
    const out = renderContent(doc({ type: 'image', attrs: { src: 'http://localhost:4000/uploads/blog/b.png', alt: 'b' } }));
    expect(out.html).toContain('src="/uploads/blog/b.png"');
  });

  it('extracts FAQ pairs for FAQPage schema', () => {
    const out = renderContent(
      doc({ type: 'faqList', attrs: { items: [{ q: 'What is COD?', a: 'Cash on delivery.' }, { q: '', a: 'x' }] } }),
    );
    expect(out.faq).toEqual([{ q: 'What is COD?', a: 'Cash on delivery.' }]);
    expect(out.html).toContain('<details><summary>What is COD?</summary>');
  });

  it('renders YouTube as a click-to-load facade, not an iframe', () => {
    const out = renderContent(doc({ type: 'youtube', attrs: { src: 'https://youtu.be/dQw4w9WgXcQ' } }));
    expect(out.html).toContain('data-yt="dQw4w9WgXcQ"');
    expect(out.html).not.toContain('<iframe');
  });

  it('places in-content ad anchors, never next to a heading', () => {
    const blocks: PMNode[] = [];
    for (let i = 0; i < 16; i++) blocks.push(i === 3 ? h(2, `S${i}`) : p(`para ${i}`));
    const out = renderContent(doc(...blocks));
    const parts = out.html.split('\n');
    const idx = parts.findIndex((b) => b.includes('post_incontent_1'));
    expect(idx).toBeGreaterThan(0);
    expect(parts[idx - 1]).not.toMatch(/^<h/);
    expect(parts[idx + 1]).not.toMatch(/^<h/);
    expect(out.html).toContain('post_incontent_2');
  });

  it('counts words and reading minutes', () => {
    const out = renderContent(doc(p(Array(460).fill('word').join(' '))));
    expect(out.wordCount).toBe(460);
    expect(out.readingMinutes).toBe(2);
  });
});

describe('feed cursor', () => {
  it('round-trips and rejects garbage', () => {
    const at = new Date('2026-10-01T10:00:00Z');
    const c = encodeCursor(at, 42n);
    expect(decodeCursor(c)).toEqual({ at, id: 42n });
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor('x'.repeat(100))).toBeNull();
  });
});

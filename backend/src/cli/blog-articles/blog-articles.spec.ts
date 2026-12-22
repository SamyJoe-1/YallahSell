import { renderContent } from '../../blog/blog.content';
import { validateSlug } from '../../blog/blog.slug';
import { ARTICLES_1 } from './articles-1';
import { ARTICLES_2 } from './articles-2';
import { POST_LINKS, toDoc } from './article';

const ARTICLES = [...ARTICLES_1, ...ARTICLES_2];
const COPIES = ARTICLES.flatMap((a) =>
  (['en', 'ar'] as const).map((locale) => ({
    name: `${locale} ${a.slug}`,
    copy: a[locale],
  })),
);
const render = (body: string) =>
  renderContent(toDoc(body, (h) => h.replace(/^post:/, 'https://x.test/')));

describe('toDoc', () => {
  it('parses every block type', () => {
    const { html, faq } = render(
      'Hi **you** [go](post:a)\n\n## T\n- a\n- b\n\n1. c\n\n> note\n\n| H | I |\n| x | y |\n\n?? Q\n:: See [this](https://y.test).',
    );
    expect(html).toContain('<strong>you</strong>');
    expect(html).toContain('href="https://x.test/a"');
    expect(html).toContain('<ul><li><p>a</p></li><li><p>b</p></li></ul>');
    expect(html).toContain('<ol><li><p>c</p></li></ol>');
    expect(html).toContain('<aside class="callout"><p>note</p></aside>');
    expect(html).toContain(
      '<tr><th><p>H</p></th><th><p>I</p></th></tr><tr><td><p>x</p></td>',
    );
    expect(faq).toEqual([{ q: 'Q', a: 'See this.' }]);
  });
});

describe('blog articles', () => {
  it('has 8 articles with valid, unchanged slugs', () => {
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(8);
    for (const a of ARTICLES)
      expect(validateSlug(a.slug)).toEqual({ slug: a.slug });
  });

  it.each(COPIES)('$name renders cleanly and fits the columns', ({ copy }) => {
    const r = render(copy.body);
    const text = r.html.replace(/<[^>]+>/g, ' ');
    expect(r.wordCount).toBeGreaterThan(450);
    expect(r.faq.length).toBeGreaterThanOrEqual(3);
    expect(r.faq.every((f) => f.q && f.a)).toBe(true);
    expect(text).not.toMatch(/\*\*|\]\(|\?\? |:: |##|post:/);
    expect(copy.title.length).toBeLessThanOrEqual(200);
    expect(copy.excerpt.length).toBeLessThanOrEqual(170); // also the meta description
  });

  it('keeps every table rectangular', () => {
    for (const { copy } of COPIES) {
      for (const t of toDoc(copy.body, (h) => h).content!.filter(
        (n) => n.type === 'table',
      )) {
        expect(new Set(t.content!.map((row) => row.content!.length)).size).toBe(
          1,
        );
      }
    }
  });

  it('links only to articles that exist', () => {
    for (const { copy } of COPIES) {
      for (const [, key] of copy.body.matchAll(/\(post:([^)]+)\)/g)) {
        expect(ARTICLES.map((a) => a.slug)).toContain(POST_LINKS[key]);
      }
    }
  });

  it('never repeats a paragraph between articles', () => {
    const lines = COPIES.flatMap(({ copy }) =>
      copy.body
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 60),
    );
    expect(lines.filter((l, i) => lines.indexOf(l) !== i)).toEqual([]);
  });
});

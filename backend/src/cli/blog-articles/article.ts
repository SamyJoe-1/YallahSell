import type { PMNode } from '../../blog/blog.content';

export interface ArticleCopy {
  title: string;
  excerpt: string;
  /** Light markup, parsed by `toDoc`. */
  body: string;
}

export interface Article {
  /** Existing English slug. It identifies the post, and the URL never changes. */
  slug: string;
  en: ArticleCopy;
  ar: ArticleCopy;
}

/** Short names for `[text](post:name)` links between articles. */
export const POST_LINKS: Record<string, string> = {
  delivery: 'how-to-raise-your-cod-delivery-rate-to-75',
  pricing: 'pricing-dropshipping-products-for-the-saudi-market',
  script: 'writing-a-confirmation-call-script-that-customers-trust',
  landing: 'landing-pages-for-cod-what-to-put-above-the-fold',
};

/** `**bold**` and `[text](href)` — the only inline marks the articles use. */
function inline(text: string, link: (href: string) => string): PMNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/)
    .filter(Boolean)
    .map((part): PMNode => {
      const bold = /^\*\*([^*]+)\*\*$/.exec(part);
      if (bold)
        return { type: 'text', text: bold[1], marks: [{ type: 'bold' }] };
      const a = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (a) {
        return {
          type: 'text',
          text: a[1],
          marks: [{ type: 'link', attrs: { href: link(a[2]) } }],
        };
      }
      return { type: 'text', text: part };
    });
}

/**
 * Article markup → the same editor document /blog-admin saves, so every article
 * stays editable there afterwards.
 *
 *   ## / ###  heading     - bullet     1. numbered     > callout
 *   | a | b | table row (first row is the header)     ?? question  :: answer
 */
export function toDoc(body: string, link: (href: string) => string): PMNode {
  const content: PMNode[] = [];
  const p = (text: string): PMNode => ({
    type: 'paragraph',
    content: inline(text, link),
  });
  /** The block to append to when the previous line was of the same type. */
  const open = (type: string, continues: boolean): PMNode => {
    const last = content[content.length - 1];
    if (continues && last?.type === type) return last;
    const node: PMNode =
      type === 'faqList'
        ? { type, attrs: { items: [] } }
        : { type, content: [] };
    content.push(node);
    return node;
  };

  let previousBlank = true;
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) {
      previousBlank = true;
      continue;
    }
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    const item = /^(-|\d+\.) (.+)$/.exec(line);
    if (heading) {
      content.push({
        type: 'heading',
        attrs: { level: heading[1].length },
        content: [{ type: 'text', text: heading[2] }],
      });
    } else if (item) {
      open(
        item[1] === '-' ? 'bulletList' : 'orderedList',
        !previousBlank,
      ).content!.push({
        type: 'listItem',
        content: [p(item[2])],
      });
    } else if (line.startsWith('> ')) {
      content.push({ type: 'callout', content: [p(line.slice(2))] });
    } else if (line.startsWith('|')) {
      const table = open('table', !previousBlank);
      const cell = table.content!.length ? 'tableCell' : 'tableHeader';
      table.content!.push({
        type: 'tableRow',
        content: line
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => ({ type: cell, content: [p(c.trim())] })),
      });
    } else if (line.startsWith('?? ')) {
      (open('faqList', true).attrs!.items as object[]).push({
        q: line.slice(3),
        a: '',
      });
    } else if (line.startsWith(':: ')) {
      const items = open('faqList', true).attrs!.items as Array<{ a: string }>;
      items[items.length - 1].a = line.slice(3);
    } else {
      content.push(p(line));
    }
    previousBlank = false;
  }
  // FAQ answers are plain text in the editor, so links there keep only their text.
  for (const node of content) {
    if (node.type !== 'faqList') continue;
    for (const it of node.attrs!.items as Array<{ a: string }>) {
      it.a = it.a.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    }
  }
  return { type: 'doc', content };
}

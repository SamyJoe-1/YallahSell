/**
 * The documentation content model.
 *
 * Every page in this site is DATA, not JSX. One reason: the site ships in two
 * languages and both must stay complete. A page written as components lets a
 * contributor add an English paragraph and forget the Arabic one, and nothing
 * catches it. Here the unit of authoring is `Localized` — a value that cannot
 * be constructed without both languages, so an untranslated string is a
 * TypeScript error rather than a hole a reader finds.
 *
 * The second reason is the search box: a typed tree can be walked and indexed
 * at build time. A tree of components cannot.
 */

export type Locale = "en" | "ar";

/** A string that exists in both languages. Both keys are required. */
export type Localized = { en: string; ar: string };

/**
 * Inline markup understood inside every `Localized` body string. Parsed by
 * `components/doc/RichText.tsx`; there is no HTML in content and no
 * `dangerouslySetInnerHTML` anywhere in this app.
 *
 *   **bold**              emphasis
 *   `code`                inline code / a field or column name
 *   ==text==              KEY highlight    — the thing that matters most here
 *   !!text!!              CAUTION highlight — a trap, a one-way door
 *   ++text++              GOOD highlight    — the outcome you want
 *   ~~text~~              BAD highlight     — the failure mode
 *   [label](/en/orders)   link; an absolute http(s) URL opens in a new tab
 *
 * Four highlight tones, deliberately. A fifth colour carries no meaning a
 * reader can remember, and a page with five tints is decoration, not emphasis.
 */
export type HlTone = "key" | "warn" | "good" | "bad";

/** Where a screenshot's explanation sits relative to it, on desktop. */
export type ShotSide = "start" | "end";

export interface Shot {
  /** Path under `/public/shots`, e.g. "products/create-step-1.png". */
  src: string;
  /** Alt text. Required — a screenshot with no alt is invisible to a screen
   *  reader and to a search engine, and this whole site is those two readers. */
  alt: Localized;
  /** Intrinsic pixel size. Required so the browser reserves the box and the
   *  page never shifts while images decode. */
  width: number;
  height: number;
  caption?: Localized;
}

export type Block =
  /** A heading inside the page. `id` is the anchor and the in-page ToC entry. */
  | { kind: "h"; level: 2 | 3; id: string; text: Localized }
  | { kind: "p"; text: Localized }
  | { kind: "list"; ordered?: boolean; items: Localized[] }
  /** A full-width screenshot, used when the image is wide enough that a
   *  side-by-side column would shrink it past legibility. */
  | { kind: "shot"; shot: Shot }
  /**
   * THE workhorse block: one screenshot with its explanation beside it.
   * Two columns on desktop (the image sticks while the prose scrolls),
   * stacked on mobile with the image first.
   */
  | { kind: "split"; shot: Shot; side?: ShotSide; body: Block[] }
  /** Field-by-field reference for a form. */
  | {
      kind: "fields";
      title?: Localized;
      rows: Array<{
        name: Localized;
        /** Marked with an asterisk, never with the word "optional" — an
         *  asterisk is the convention the product's own forms use. */
        required?: boolean;
        type?: Localized;
        desc: Localized;
      }>;
    }
  /** Numbered procedure. */
  | { kind: "steps"; items: Array<{ title: Localized; body: Localized }> }
  /** Called-out aside. */
  | { kind: "note"; tone: "info" | "warn" | "danger" | "success"; title?: Localized; text: Localized }
  /** Generic data table. `head.length` must equal every row's length. */
  | { kind: "table"; head: Localized[]; rows: Localized[][] }
  /** A pipeline: statuses, gates, stages. Renders as connected chips. */
  | { kind: "flow"; items: Array<{ label: Localized; desc: Localized }> }
  /** Verbatim code or a shell command. Never translated. */
  | { kind: "code"; lang?: string; code: string };

export interface DocPage {
  /** URL path after the locale segment, e.g. "products/add-product". */
  slug: string;
  title: Localized;
  /** One sentence. Used as the page lede, the search result snippet and the
   *  meta description — three places that must not drift apart. */
  summary: Localized;
  /**
   * The files in the platform repo this page describes. Not rendered to
   * readers; it is the maintenance trail, so that when a form changes the
   * person changing it can grep for the page that documents it.
   */
  source?: string[];
  blocks: Block[];
}

/** Sidebar tree. A node with children is a toggler; a node with a slug is a page. */
export interface NavNode {
  key: string;
  title: Localized;
  /** Present on leaves only. */
  slug?: string;
  children?: NavNode[];
}

export interface NavSection {
  key: string;
  title: Localized;
  nodes: NavNode[];
}

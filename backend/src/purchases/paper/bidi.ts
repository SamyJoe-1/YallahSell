/**
 * Puts a line of mixed Arabic and Latin text in the order it is drawn. The PDF
 * library joins Arabic letters but knows nothing about direction, so without
 * this "الهاتف: 0551" comes out with its words reversed. A small subset of the
 * Unicode bidirectional algorithm: letters, digits, punctuation, brackets.
 */

/** Left-to-right fence: what is inside keeps its own order in an Arabic line. */
const OPEN = '\u2066';
const CLOSE = '\u2069';
const ARABIC = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/** Money, refs, dates, phones. Text with Arabic letters already flows right. */
export const ltr = (v: string | number): string => {
  const s = String(v);
  return ARABIC.test(s) ? s : `${OPEN}${s}${CLOSE}`;
};
export const plain = (s: string): string => s.replace(/[\u2066\u2069]/g, '');

export interface Char<S> {
  c: string;
  style: S;
  /** Inside a fence. */
  fenced: boolean;
}
export interface Piece<S> {
  text: string;
  style: S;
}

type Kind = 'R' | 'L' | 'N' | 'M' | 'X';

const MIRROR: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '«': '»',
  '»': '«',
  '<': '>',
  '>': '<',
};

export function chars<S>(text: string, style: S): Char<S>[] {
  const out: Char<S>[] = [];
  let fenced = false;
  for (const c of text) {
    if (c === OPEN) fenced = true;
    else if (c === CLOSE) fenced = false;
    // Invisible marks have no glyph and would print as an empty box.
    else if (!/[\p{Cc}\p{Cf}]/u.test(c)) out.push({ c, style, fenced });
  }
  return out;
}

function kindOf(c: string): Kind {
  if (/\p{Nd}/u.test(c)) return 'N';
  if (/\p{M}/u.test(c)) return 'M';
  if (c === '\u0640' || (ARABIC.test(c) && /\p{L}/u.test(c))) return 'R';
  return /\p{L}/u.test(c) ? 'L' : 'X';
}

function levels<S>(line: readonly Char<S>[], rtl: boolean): number[] {
  const kinds = line.map((x): Kind => (x.fenced ? 'L' : kindOf(x.c)));
  kinds.forEach((k, i) => {
    if (k === 'M') kinds[i] = i > 0 ? kinds[i - 1] : 'X';
  });
  // 1,250.00 and 29/12/2026 are one number; so is 15%.
  line.forEach(({ c }, i) => {
    if (kinds[i] !== 'X') return;
    if (/[.,:/-]/.test(c) && kinds[i - 1] === 'N' && kinds[i + 1] === 'N')
      kinds[i] = 'N';
    else if (c === '%' && kinds[i - 1] === 'N') kinds[i] = 'N';
  });
  // A number after Latin text belongs to it.
  let strong: Kind = rtl ? 'R' : 'L';
  kinds.forEach((k, i) => {
    if (k === 'L' || k === 'R') strong = k;
    else if (k === 'N' && strong === 'L') kinds[i] = 'L';
  });
  const base: Kind = rtl ? 'R' : 'L';
  const side = (k: Kind | undefined): Kind =>
    k === undefined ? base : k === 'N' ? 'R' : k;
  for (let i = 0; i < kinds.length; i += 1) {
    if (kinds[i] !== 'X') continue;
    let end = i;
    while (end < kinds.length && kinds[end] === 'X') end += 1;
    const before = side(kinds[i - 1]);
    const to = before === side(kinds[end]) ? before : base;
    for (; i < end; i += 1) kinds[i] = to;
  }
  return kinds.map((k) => (k === 'R' ? 1 : k === 'N' ? 2 : rtl ? 2 : 0));
}

/** One wrapped line, left to right, as pieces a font can draw as they are. */
export function visual<S>(line: readonly Char<S>[], rtl: boolean): Piece<S>[] {
  const level = levels(line, rtl);
  const order = line.map((_, i) => i);
  for (let l = Math.max(0, ...level); l > 0; l -= 1) {
    for (let i = 0; i < order.length; i += 1) {
      if (level[order[i]] < l) continue;
      let end = i;
      while (end < order.length && level[order[end]] >= l) end += 1;
      const run = order.slice(i, end).reverse();
      order.splice(i, run.length, ...run);
      i = end;
    }
  }
  const out: Array<Piece<S> & { rtl: boolean }> = [];
  let last = -1;
  for (const i of order) {
    const { c, style } = line[i];
    const back = level[i] === 1;
    const word = back && /[\p{L}\p{M}\u0640]/u.test(c);
    const prev = out[out.length - 1];
    if (prev && prev.style === style && level[last] === level[i]) {
      // Arabic goes back to reading order: the font joins and reverses it.
      if (word && prev.rtl) {
        prev.text = c + prev.text;
        last = i;
        continue;
      }
      // Apart around a slash: the font turns "1/2" into a half sign, even in 01/2027.
      if (!back && c !== '/' && !prev.text.endsWith('/')) {
        prev.text += c;
        last = i;
        continue;
      }
    }
    out.push({ text: back ? (MIRROR[c] ?? c) : c, style, rtl: word });
    last = i;
  }
  return out.map(({ text, style }) => ({ text, style }));
}

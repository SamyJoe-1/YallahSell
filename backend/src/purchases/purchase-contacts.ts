import { Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { HIDDEN, type PurchaseCaps } from './purchases.access';

/** What is on file for one supplier, as the row holds it. */
export interface ContactSource {
  name: string;
  phone: string | null;
  email: string | null;
  bankDetails: unknown;
}

/** Everything that may stand between two characters of a number people typed. */
const SEP = '[\\s\\-._()/@+\\u200e\\u200f\\u2066-\\u2069]{0,3}';
/** Longer than this it cannot be a coincidence, whatever it touches. */
const LONG = 10;

/** Arabic and Persian digits as 0-9, lower case, letters and digits only. */
const plain = (v: string): string =>
  v
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** One character, a digit in any of the three scripts. Never needs escaping. */
const char = (c: string): string =>
  /\d/.test(c)
    ? `[${c}${String.fromCharCode(0x660 + Number(c), 0x6f0 + Number(c))}]`
    : c;
const chars = (v: string): string => [...v].map(char).join(SEP);

interface Secret {
  /** Cheap look before the expression runs. */
  key: string;
  find: RegExp;
}

const secret = (key: string, body: string): Secret => ({
  key,
  find: new RegExp(body, 'giu'),
});

/** With or without the country code, 0 or 00, spaces and dashes. */
function phoneSecret(phone: string): Secret | null {
  const digits = plain(phone).replace(/\D/g, '');
  if (digits.length < 5) return null;
  const tail = digits.slice(-8);
  const zero = `(?:${char('0')}${SEP}){0,2}`;
  const code = [...digits.slice(0, -8)]
    .map((d) => `${zero}(?:${char(d)}${SEP})?`)
    .join('');
  return secret(
    tail,
    `(?<!\\p{N})(?:\\+${SEP})?${code}${zero}${chars(tail)}(?!\\p{N})`,
  );
}

function wordSecret(value: string, min: number): Secret | null {
  const v = plain(value);
  if (v.length < min) return null;
  const open = v.length >= LONG && /\d/.test(v);
  return secret(
    v,
    open ? chars(v) : `(?<![\\p{L}\\p{N}])${chars(v)}(?![\\p{L}\\p{N}])`,
  );
}

/**
 * Takes supplier phones, emails and bank details out of any text for someone
 * without `purchases.suppliers.contact`, whoever's they are and wherever they
 * were typed. A value that is not on file for any supplier cannot be known.
 */
export class ContactHider {
  private readonly numbers: Secret[] = [];
  private readonly names: Secret[] = [];

  constructor(suppliers: readonly ContactSource[]) {
    const own = suppliers.map((s) => plain(s.name)).join('\n');
    const add = (list: Secret[], s: Secret | null): void => {
      if (s) list.push(s);
    };
    for (const s of suppliers) {
      const bank = (s.bankDetails ?? {}) as Record<string, unknown>;
      const field = (k: string): string => {
        const v = bank[k];
        return typeof v === 'string' ? v : '';
      };
      add(this.numbers, s.phone ? phoneSecret(s.phone) : null);
      add(this.numbers, s.email ? wordSecret(s.email, 5) : null);
      for (const k of ['iban', 'accountNumber', 'swift'])
        add(this.numbers, wordSecret(field(k), 5));
      for (const k of ['bankName', 'accountName']) {
        // An account in the supplier's own name: that name is shown anyway.
        if (!own.includes(plain(field(k))))
          add(this.names, wordSecret(field(k), 3));
      }
    }
    // An IBAN holds the account number: the longer one goes first.
    const longest = (a: Secret, b: Secret): number =>
      b.key.length - a.key.length;
    this.numbers.sort(longest);
    this.names.sort(longest);
  }

  /** Visible and hidden parts, one after the other: the odd ones are hidden. */
  private static split(v: string, secrets: readonly Secret[]): string[] {
    const key = plain(v);
    let parts = [v];
    for (const s of secrets) {
      if (!key.includes(s.key)) continue;
      parts = parts.flatMap((part, i) => {
        if (i % 2) return [part];
        const out: string[] = [];
        let at = 0;
        for (const m of part.matchAll(s.find)) {
          out.push(part.slice(at, m.index), m[0]);
          at = m.index + m[0].length;
        }
        return [...out, part.slice(at)];
      });
    }
    return parts;
  }

  private static hide(v: string, secrets: readonly Secret[]): string {
    return ContactHider.split(v, secrets)
      .map((p, i) => (i % 2 ? HIDDEN : p))
      .join('');
  }

  /** Notes, references, codes, file names. */
  text<T extends string | null>(v: T): T {
    return (
      v ? ContactHider.hide(v, [...this.numbers, ...this.names]) : v
    ) as T;
  }

  /** A supplier's name: numbers only, it may well be the name on the account. */
  name<T extends string | null>(v: T): T {
    return (v ? ContactHider.hide(v, this.numbers) : v) as T;
  }

  /** Every text inside a history line. */
  deep<T>(v: T): T {
    if (typeof v === 'string') return this.text(v);
    if (Array.isArray(v)) return v.map((x: unknown) => this.deep(x)) as T;
    if (v && typeof v === 'object')
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, this.deep(x as unknown)]),
      ) as T;
    return v;
  }

  /**
   * A text coming back from someone who saw ******: the real values return to
   * their places, so saving the page never wipes them.
   */
  restore<T extends string | null | undefined>(
    stored: string | null,
    typed: T,
    kind: 'text' | 'name' = 'text',
  ): T {
    if (!typed?.includes(HIDDEN) || typed === stored) return typed;
    const found = ContactHider.split(
      stored ?? '',
      kind === 'name' ? this.numbers : [...this.numbers, ...this.names],
    ).filter((_, i) => i % 2);
    const parts = typed.split(HIDDEN);
    if (parts.length - 1 !== found.length)
      throw AppException.validation(
        `Keep the ${HIDDEN} as it is, or remove all of it.`,
      );
    return parts.reduce((a, p, i) => a + found[i - 1] + p) as T;
  }

  /** The same for a list, each one matched to the one it was shown for. */
  restoreAll(stored: readonly string[], typed: readonly string[]): string[] {
    const left = [...stored];
    return typed.map((t) => {
      if (!t.includes(HIDDEN)) return t;
      const at = left.findIndex((s) => this.text(s) === t);
      if (at < 0)
        throw AppException.validation(
          `Keep the ${HIDDEN} as it is, or remove it.`,
        );
      return left.splice(at, 1)[0];
    });
  }
}

/** Hides nothing: for someone who may see contacts. */
const OPEN = new ContactHider([]);

/**
 * Not cached on its own: it only runs while a page is being built, and those
 * pages are cached per permission and refreshed when a supplier changes.
 */
@Injectable()
export class PurchaseContacts {
  constructor(private readonly db: CatalogPrismaService) {}

  async hider(caps: Pick<PurchaseCaps, 'contact'>): Promise<ContactHider> {
    if (caps.contact) return OPEN;
    return new ContactHider(
      await this.db.purchaseSupplier.findMany({
        select: { name: true, phone: true, email: true, bankDetails: true },
      }),
    );
  }
}

import { createHash } from 'node:crypto';
import { domainToASCII } from 'node:url';
import { PUBLIC_CATALOG_URL } from '../common/public-urls';

/**
 * 090 — store hostnames. Pure: no Prisma, no I/O.
 *
 * Two kinds of host serve a store:
 *   • `<slug>.<root>`  — every store, free, from one wildcard DNS record.
 *   • a custom domain  — the seller's own (`shop.brand.com`), one row in
 *                        `store_domains`.
 *
 * Configuration (all optional — unset means "custom domains off", the store
 * keeps answering on `/s/<slug>` exactly as before):
 *   STORE_ROOT_URL      `https://yallahsell.app` (dev: `http://localhost:3001`)
 *   STORE_CNAME_TARGET  what sellers CNAME to; default `connect.<root host>`
 */

export interface StoreRoot {
  /** `https:` / `http:` */
  protocol: string;
  /** Root hostname, no port: `yallahsell.app`. */
  host: string;
  /** `:3001` in dev, '' in production. */
  port: string;
}

function parseRoot(): StoreRoot | null {
  const raw = (process.env.STORE_ROOT_URL ?? '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return { protocol: u.protocol, host: u.hostname.toLowerCase(), port: u.port ? `:${u.port}` : '' };
  } catch {
    return null;
  }
}

/**
 * Read lazily, not at import: this module can be imported before `.env` is
 * loaded (ConfigModule runs during module bootstrap), which would freeze the
 * feature OFF for the life of the process.
 */
let rootMemo: { v: StoreRoot | null } | null = null;
export function storeRoot(): StoreRoot | null {
  if (!rootMemo) rootMemo = { v: parseRoot() };
  return rootMemo.v;
}

export function storeCnameTarget(): string | null {
  const explicit = (process.env.STORE_CNAME_TARGET ?? '').trim().toLowerCase();
  if (explicit) return explicit;
  const root = storeRoot();
  return root ? `connect.${root.host}` : null;
}

/**
 * Custom domains are on when we know what sellers should CNAME to. That is
 * true with a root (subdomains + custom domains) OR with only an explicit
 * STORE_CNAME_TARGET ("path mode": stores stay on `<catalog>/s/<slug>`, sellers
 * may still bring their own domain, no wildcard subdomains).
 */
export function domainsEnabled(): boolean {
  return storeCnameTarget() !== null;
}

/** `https://<slug>.yallahsell.app`, or null when subdomains are not configured. */
export function subdomainUrl(slug: string): string | null {
  const root = storeRoot();
  if (!root) return null;
  return `${root.protocol}//${slug}.${root.host}${root.port}`;
}

/** Custom domains are always served over HTTPS (Cloudflare terminates TLS). */
export function customDomainUrl(host: string): string {
  return `https://${host}`;
}

/** The store's canonical home: active custom domain › subdomain › `/s/<slug>`. */
export function storeHomeUrl(slug: string, domain?: { hostname: string; status: string } | null): string {
  if (domain && domain.status === 'active') return customDomainUrl(domain.hostname);
  return subdomainUrl(slug) ?? `${PUBLIC_CATALOG_URL}/s/${slug}`;
}

/** If `host` is `<slug>.<root>`, the slug; otherwise null. */
export function slugFromSubdomain(host: string): string | null {
  const root = storeRoot();
  if (!root) return null;
  const suffix = `.${root.host}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return /^[a-z0-9-]{1,63}$/.test(label) ? label : null;
}

const LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * Normalise a Host header (or what a seller typed) to bare lowercase ASCII:
 * no scheme, port, path or trailing dot; IDNs to punycode. Null when it is not
 * a hostname at all.
 */
export function normaliseHost(raw: string | null | undefined): string | null {
  let s = (raw ?? '').trim().toLowerCase();
  if (!s || s.length > 300) return null;
  s = s.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
  const ascii = domainToASCII(s);
  if (!ascii || ascii.length > 253) return null;
  const labels = ascii.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL_RE.test(l))) return null;
  return ascii;
}

/** Hosts a seller may never claim: ours. */
const OWN_HOSTS = (): string[] =>
  [
    storeRoot()?.host,
    ...['PRODUCTS_ORIGIN', 'FRONTEND_ORIGIN', 'PUBLIC_MEDIA_URL'].flatMap((k) =>
      (process.env[k] ?? '').split(','),
    ),
    'yallahsell.com',
    'yallahsell.app',
  ]
    .map((v) => normaliseHost(v ?? ''))
    .filter((v): v is string => Boolean(v));

export class HostError extends Error {}

/** Validate a domain the seller typed. Throws `HostError` with a sentence he can act on. */
export function assertCustomHost(raw: string): string {
  const host = normaliseHost(raw);
  if (!host) {
    throw new HostError('Enter a domain like shop.yourbrand.com — letters, numbers, dots and dashes only.');
  }
  const tld = host.split('.').pop() ?? '';
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) {
    throw new HostError('That does not look like a real domain.');
  }
  if (host === 'localhost' || host.endsWith('.localhost') || /^\d+(?:\.\d+){3}$/.test(host)) {
    throw new HostError('Enter a domain name, not an IP address or localhost.');
  }
  for (const own of OWN_HOSTS()) {
    if (host === own || host.endsWith(`.${own}`)) {
      throw new HostError('That is one of our own domains. Enter a domain you own.');
    }
  }
  return host;
}

/**
 * 103 — DOMAIN OWNERSHIP PROOF. The seller publishes a TXT record
 * `_yallahsell-verify.<host>` = `ownershipToken(storeId, host)`.
 *
 * The token is deterministic and NOT secret, on purpose: what proves ownership
 * is the ability to publish a record in that domain's DNS, which a squatter
 * does not have however well he knows the value. Binding it to the store id
 * means one store's proof can never be replayed as another's, and makes a
 * challenger's token computable without storing anything for him.
 */
export const OWNERSHIP_LABEL = '_yallahsell-verify';
export function ownershipTxtName(host: string): string {
  return `${OWNERSHIP_LABEL}.${host}`;
}
export function ownershipToken(storeId: bigint, host: string): string {
  return createHash('sha256').update(`yallahsell-domain|${storeId}|${host}`).digest('hex').slice(0, 32);
}

/**
 * Best-effort "is this the bare root of the domain" hint for the dashboard.
 * Most registrars refuse a CNAME on the root, so the UI recommends `www.`.
 * Not authoritative (no public-suffix list) — it only picks which help text
 * to show.
 */
const SECOND_LEVEL = new Set(['com', 'net', 'org', 'co', 'gov', 'edu', 'ac', 'sch']);
export function looksLikeApex(host: string): boolean {
  const labels = host.split('.');
  if (labels.length === 2) return true;
  return labels.length === 3 && SECOND_LEVEL.has(labels[1]) && labels[2].length === 2;
}

/** The CNAME record's NAME as the seller types it at his DNS provider. */
export function cnameName(host: string): string {
  if (looksLikeApex(host)) return '@';
  const labels = host.split('.');
  const keep = labels.length >= 3 && SECOND_LEVEL.has(labels[labels.length - 2]) && labels[labels.length - 1].length === 2 ? 3 : 2;
  return labels.slice(0, labels.length - keep).join('.');
}

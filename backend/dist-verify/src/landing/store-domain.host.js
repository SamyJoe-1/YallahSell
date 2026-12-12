"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OWNERSHIP_LABEL = exports.HostError = void 0;
exports.storeRoot = storeRoot;
exports.storeCnameTarget = storeCnameTarget;
exports.domainsEnabled = domainsEnabled;
exports.subdomainUrl = subdomainUrl;
exports.customDomainUrl = customDomainUrl;
exports.storeHomeUrl = storeHomeUrl;
exports.slugFromSubdomain = slugFromSubdomain;
exports.normaliseHost = normaliseHost;
exports.assertCustomHost = assertCustomHost;
exports.ownershipTxtName = ownershipTxtName;
exports.ownershipToken = ownershipToken;
exports.looksLikeApex = looksLikeApex;
exports.cnameName = cnameName;
const node_crypto_1 = require("node:crypto");
const node_url_1 = require("node:url");
const public_urls_1 = require("../common/public-urls");
function parseRoot() {
    const raw = (process.env.STORE_ROOT_URL ?? '').trim();
    if (!raw)
        return null;
    try {
        const u = new URL(raw);
        return { protocol: u.protocol, host: u.hostname.toLowerCase(), port: u.port ? `:${u.port}` : '' };
    }
    catch {
        return null;
    }
}
let rootMemo = null;
function storeRoot() {
    if (!rootMemo)
        rootMemo = { v: parseRoot() };
    return rootMemo.v;
}
function storeCnameTarget() {
    const explicit = (process.env.STORE_CNAME_TARGET ?? '').trim().toLowerCase();
    if (explicit)
        return explicit;
    const root = storeRoot();
    return root ? `connect.${root.host}` : null;
}
function domainsEnabled() {
    return storeCnameTarget() !== null;
}
function subdomainUrl(slug) {
    const root = storeRoot();
    if (!root)
        return null;
    return `${root.protocol}//${slug}.${root.host}${root.port}`;
}
function customDomainUrl(host) {
    return `https://${host}`;
}
function storeHomeUrl(slug, domain) {
    if (domain && domain.status === 'active')
        return customDomainUrl(domain.hostname);
    return subdomainUrl(slug) ?? `${public_urls_1.PUBLIC_CATALOG_URL}/s/${slug}`;
}
function slugFromSubdomain(host) {
    const root = storeRoot();
    if (!root)
        return null;
    const suffix = `.${root.host}`;
    if (!host.endsWith(suffix))
        return null;
    const label = host.slice(0, -suffix.length);
    return /^[a-z0-9-]{1,63}$/.test(label) ? label : null;
}
const LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
function normaliseHost(raw) {
    let s = (raw ?? '').trim().toLowerCase();
    if (!s || s.length > 300)
        return null;
    s = s.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
    const ascii = (0, node_url_1.domainToASCII)(s);
    if (!ascii || ascii.length > 253)
        return null;
    const labels = ascii.split('.');
    if (labels.length < 2 || !labels.every((l) => LABEL_RE.test(l)))
        return null;
    return ascii;
}
const OWN_HOSTS = () => [
    storeRoot()?.host,
    ...['PRODUCTS_ORIGIN', 'FRONTEND_ORIGIN', 'PUBLIC_MEDIA_URL'].flatMap((k) => (process.env[k] ?? '').split(',')),
    'yallahsell.com',
    'yallahsell.app',
]
    .map((v) => normaliseHost(v ?? ''))
    .filter((v) => Boolean(v));
class HostError extends Error {
}
exports.HostError = HostError;
function assertCustomHost(raw) {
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
exports.OWNERSHIP_LABEL = '_yallahsell-verify';
function ownershipTxtName(host) {
    return `${exports.OWNERSHIP_LABEL}.${host}`;
}
function ownershipToken(storeId, host) {
    return (0, node_crypto_1.createHash)('sha256').update(`yallahsell-domain|${storeId}|${host}`).digest('hex').slice(0, 32);
}
const SECOND_LEVEL = new Set(['com', 'net', 'org', 'co', 'gov', 'edu', 'ac', 'sch']);
function looksLikeApex(host) {
    const labels = host.split('.');
    if (labels.length === 2)
        return true;
    return labels.length === 3 && SECOND_LEVEL.has(labels[1]) && labels[2].length === 2;
}
function cnameName(host) {
    if (looksLikeApex(host))
        return '@';
    const labels = host.split('.');
    const keep = labels.length >= 3 && SECOND_LEVEL.has(labels[labels.length - 2]) && labels[labels.length - 1].length === 2 ? 3 : 2;
    return labels.slice(0, labels.length - keep).join('.');
}
//# sourceMappingURL=store-domain.host.js.map
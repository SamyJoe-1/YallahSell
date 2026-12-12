"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_MAPPING = exports.ADDED_SKU_FIELDS = exports.ADDED_PRODUCT_FIELDS = exports.SKU_FIELDS = exports.PRODUCT_FIELDS = void 0;
exports.normaliseMapping = normaliseMapping;
exports.mapSku = mapSku;
exports.mapProduct = mapProduct;
exports.buildBody = buildBody;
exports.feedUrl = feedUrl;
exports.fingerprintMapping = fingerprintMapping;
const outbound_1 = require("../common/net/outbound");
exports.PRODUCT_FIELDS = [
    'id',
    'title',
    'price',
    'stock',
    'description',
    'properties',
    'images',
    'skus',
    'countries',
];
exports.SKU_FIELDS = ['sku', 'price', 'stock', 'country', 'currency', 'variants'];
exports.ADDED_PRODUCT_FIELDS = ['countries'];
exports.ADDED_SKU_FIELDS = ['currency', 'variants'];
exports.DEFAULT_MAPPING = {
    wrapper: 'products',
    product: {
        id: '',
        price: '',
        stock: '',
        title: 'title',
        description: 'description',
        properties: 'properties',
        images: 'images',
        skus: 'skus',
        countries: 'countries',
    },
    sku: {
        sku: 'sku',
        price: 'price',
        stock: 'stock',
        country: 'country',
        currency: 'currency',
        variants: 'variants',
    },
};
const KEY_RE = /^[A-Za-z0-9_\-$]+(\.[A-Za-z0-9_\-$]+)*$/;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
function normaliseMapping(raw) {
    const src = (raw ?? {});
    const key = (v, where) => {
        const s = typeof v === 'string' ? v.trim() : '';
        if (s === '')
            return '';
        if (s.length > 120 || !KEY_RE.test(s))
            throw new Error(`"${where}" key "${s}" is invalid (letters, digits, _ - $ and dots).`);
        if (s.split('.').some((p) => FORBIDDEN.has(p)))
            throw new Error(`"${where}" key "${s}" is not allowed.`);
        return s;
    };
    const product = {};
    for (const f of exports.PRODUCT_FIELDS) {
        const raw = src.product?.[f];
        product[f] = key(raw === undefined && exports.ADDED_PRODUCT_FIELDS.includes(f) ? exports.DEFAULT_MAPPING.product[f] : raw, f);
    }
    const sku = {};
    for (const f of exports.SKU_FIELDS) {
        const raw = src.sku?.[f];
        sku[f] = key(raw === undefined && exports.ADDED_SKU_FIELDS.includes(f) ? exports.DEFAULT_MAPPING.sku[f] : raw, `sku.${f}`);
    }
    const used = (o, label) => {
        const seen = new Set();
        for (const v of Object.values(o)) {
            if (!v)
                continue;
            if (seen.has(v))
                throw new Error(`Two ${label} fields map to the same key "${v}".`);
            seen.add(v);
        }
    };
    used(product, 'product');
    used(sku, 'SKU');
    if (Object.values(product).every((v) => !v))
        throw new Error('Map at least one product field.');
    return { wrapper: key(src.wrapper, 'wrapper'), product, sku };
}
function setPath(target, path, value) {
    const parts = path.split('.');
    let cur = target;
    for (let i = 0; i < parts.length - 1; i++) {
        const p = parts[i];
        const next = cur[p];
        if (typeof next !== 'object' || next === null || Array.isArray(next))
            cur[p] = {};
        cur = cur[p];
    }
    cur[parts[parts.length - 1]] = value;
}
function mapSku(s, m) {
    const out = {};
    for (const f of exports.SKU_FIELDS)
        if (m.sku[f])
            setPath(out, m.sku[f], s[f]);
    return out;
}
function mapProduct(p, m) {
    const out = {};
    for (const f of exports.PRODUCT_FIELDS) {
        const k = m.product[f];
        if (!k)
            continue;
        setPath(out, k, f === 'skus' ? p.skus.map((s) => mapSku(s, m)) : p[f]);
    }
    return out;
}
function buildBody(products, m) {
    const list = products.map((p) => mapProduct(p, m));
    if (!m.wrapper)
        return list;
    const out = {};
    setPath(out, m.wrapper, list);
    return out;
}
function feedUrl(baseUrl, path) {
    const base = baseUrl.trim().replace(/\/+$/, '');
    const p = path.trim();
    const full = p === '' ? base : `${base}/${p.replace(/^\/+/, '')}`;
    return (0, outbound_1.assertPublicHttpsUrl)(full).toString();
}
function fingerprintMapping(m) {
    const pick = (o, skip) => Object.fromEntries(Object.entries(o).filter(([k]) => !skip.includes(k)));
    return {
        wrapper: m.wrapper,
        product: pick(m.product, exports.ADDED_PRODUCT_FIELDS),
        sku: pick(m.sku, exports.ADDED_SKU_FIELDS),
    };
}
//# sourceMappingURL=custom-platform.mapping.js.map
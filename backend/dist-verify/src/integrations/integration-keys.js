"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MappingError = exports.REQUIRED_PRODUCT_KEYS = exports.REQUIRED_ORDER_KEYS = exports.PRODUCTS_GROUP = exports.PRODUCT_KEYS = exports.ORDER_KEYS = void 0;
exports.isOrderKey = isOrderKey;
exports.isProductKey = isProductKey;
exports.buildMappingDocument = buildMappingDocument;
exports.invertMapping = invertMapping;
exports.readMappingDocument = readMappingDocument;
exports.ORDER_KEYS = [
    {
        key: 'Reference',
        labelKey: 'intKey.reference',
        requirement: 'optional',
        hint: 'Their order id, echoed back on every report.',
    },
    { key: 'Name', labelKey: 'intKey.name', requirement: 'required' },
    {
        key: 'Phone',
        labelKey: 'intKey.phone',
        requirement: 'required',
        hint: 'A COD lead with no phone number cannot be called, and is rejected.',
    },
    { key: 'City', labelKey: 'intKey.city', requirement: 'required' },
    { key: 'Address', labelKey: 'intKey.address', requirement: 'required' },
    {
        key: 'COD Amount',
        labelKey: 'intKey.codAmount',
        requirement: 'required',
        hint: 'What the courier collects at the door, in the country currency.',
    },
    {
        key: 'National Address',
        labelKey: 'intKey.nationalAddress',
        requirement: 'optional',
    },
    { key: 'Note', labelKey: 'intKey.note', requirement: 'optional' },
    { key: 'Store', labelKey: 'intKey.store', requirement: 'optional' },
    {
        key: 'Product Description',
        labelKey: 'intKey.productDescription',
        requirement: 'optional',
    },
    { key: 'Area', labelKey: 'intKey.area', requirement: 'optional' },
    {
        key: 'Payment Type',
        labelKey: 'intKey.paymentType',
        requirement: 'optional',
    },
    { key: 'Weight', labelKey: 'intKey.weight', requirement: 'optional' },
    {
        key: 'Date',
        labelKey: 'intKey.date',
        requirement: 'optional',
        hint: 'When the order was placed on their side, if they send it.',
    },
];
exports.PRODUCT_KEYS = [
    {
        key: 'SKU',
        labelKey: 'intKey.sku',
        requirement: 'required',
        hint: 'Must match a SKU code from the products attached below.',
    },
    { key: 'Pieces', labelKey: 'intKey.pieces', requirement: 'required' },
    {
        key: 'Price',
        labelKey: 'intKey.price',
        requirement: 'optional',
        hint: 'Left blank, we use the SKU trader price.',
    },
];
exports.PRODUCTS_GROUP = 'Products';
const TOP_LEVEL = new Set(exports.ORDER_KEYS.map((k) => k.key));
const LINE_ITEM = new Set(exports.PRODUCT_KEYS.map((k) => k.key));
function isOrderKey(key) {
    return TOP_LEVEL.has(key);
}
function isProductKey(key) {
    return LINE_ITEM.has(key);
}
exports.REQUIRED_ORDER_KEYS = exports.ORDER_KEYS.filter((k) => k.requirement === 'required').map((k) => k.key);
exports.REQUIRED_PRODUCT_KEYS = exports.PRODUCT_KEYS.filter((k) => k.requirement === 'required').map((k) => k.key);
class MappingError extends Error {
}
exports.MappingError = MappingError;
function buildMappingDocument(input) {
    const doc = {};
    const claimed = new Map();
    const take = (ourKey, theirParam, scope) => {
        const param = theirParam.trim();
        if (!param) {
            throw new MappingError(`"${ourKey}" needs the matching field name.`);
        }
        const seenAs = claimed.get(`${scope}:${param.toLowerCase()}`);
        if (seenAs) {
            throw new MappingError(`"${param}" is mapped to both "${seenAs}" and "${ourKey}" — one field cannot fill two. Clear it from one of them.`);
        }
        claimed.set(`${scope}:${param.toLowerCase()}`, ourKey);
        return param;
    };
    for (const [ourKey, theirParam] of Object.entries(input.fields)) {
        if (!isOrderKey(ourKey)) {
            throw new MappingError(`Unknown field "${ourKey}".`);
        }
        if (!theirParam?.trim())
            continue;
        doc[ourKey] = take(ourKey, theirParam, 'top');
    }
    for (const key of exports.REQUIRED_ORDER_KEYS) {
        if (!doc[key])
            throw new MappingError(`"${key}" must be mapped.`);
    }
    const products = {};
    for (const [ourKey, theirParam] of Object.entries(input.products)) {
        if (!isProductKey(ourKey)) {
            throw new MappingError(`Unknown product field "${ourKey}".`);
        }
        if (!theirParam?.trim())
            continue;
        products[ourKey] = take(ourKey, theirParam, 'item');
    }
    for (const key of exports.REQUIRED_PRODUCT_KEYS) {
        if (!products[key]) {
            throw new MappingError(`Product field "${key}" must be mapped.`);
        }
    }
    doc[exports.PRODUCTS_GROUP] = products;
    for (const [name, theirParam] of Object.entries(input.extras ?? {})) {
        const clean = name.trim();
        if (!clean)
            continue;
        if (isOrderKey(clean) || clean === exports.PRODUCTS_GROUP) {
            throw new MappingError(`"${clean}" is a standard field — map it above instead of adding it as an extra.`);
        }
        doc[clean] = take(clean, theirParam || clean, 'top');
    }
    return doc;
}
function invertMapping(doc) {
    const fields = new Map();
    const products = new Map();
    for (const [ourKey, value] of Object.entries(doc ?? {})) {
        if (ourKey === exports.PRODUCTS_GROUP && value && typeof value === 'object') {
            for (const [pKey, pParam] of Object.entries(value)) {
                if (typeof pParam === 'string')
                    products.set(pParam, pKey);
            }
        }
        else if (typeof value === 'string') {
            fields.set(value, ourKey);
        }
    }
    return { fields, products };
}
function readMappingDocument(raw) {
    const out = { fields: {}, products: {}, extras: {} };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return out;
    for (const [key, value] of Object.entries(raw)) {
        if (key === exports.PRODUCTS_GROUP) {
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                for (const [pKey, pParam] of Object.entries(value)) {
                    if (isProductKey(pKey) && typeof pParam === 'string') {
                        out.products[pKey] = pParam;
                    }
                }
            }
            continue;
        }
        if (typeof value !== 'string')
            continue;
        if (isOrderKey(key))
            out.fields[key] = value;
        else
            out.extras[key] = value;
    }
    return out;
}
//# sourceMappingURL=integration-keys.js.map
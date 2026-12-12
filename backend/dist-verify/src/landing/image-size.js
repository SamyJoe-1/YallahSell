"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.imageSize = imageSize;
const outbound_1 = require("../common/net/outbound");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const HEAD_BYTES = 65_536;
const FETCH_TIMEOUT_MS = 4_000;
async function imageSize(ref) {
    try {
        const head = /^https?:\/\//i.test(ref)
            ? await headFromUrl(ref)
            : await headFromDisk(ref);
        return head ? parse(head) : null;
    }
    catch {
        return null;
    }
}
async function headFromDisk(ref) {
    if (!ref.startsWith('/uploads/'))
        return null;
    const root = node_path_1.default.resolve(process.cwd(), 'storage', 'uploads');
    const target = node_path_1.default.resolve(root, ref.slice('/uploads/'.length));
    if (target !== root && !target.startsWith(root + node_path_1.default.sep))
        return null;
    const fh = await (0, promises_1.open)(target, 'r');
    try {
        const buf = Buffer.alloc(HEAD_BYTES);
        const { bytesRead } = await fh.read(buf, 0, HEAD_BYTES, 0);
        return bytesRead > 0 ? buf.subarray(0, bytesRead) : null;
    }
    finally {
        await fh.close();
    }
}
async function headFromUrl(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await (0, outbound_1.safeRequest)(url, {
            method: 'GET',
            headers: { range: `bytes=0-${HEAD_BYTES - 1}` },
            body: '',
            signal: ctrl.signal,
            maxBytes: HEAD_BYTES,
        });
        if (res.status < 200 || res.status >= 300 || res.buffer.length === 0)
            return null;
        return res.buffer;
    }
    finally {
        clearTimeout(timer);
    }
}
function parse(b) {
    return png(b) ?? gif(b) ?? webp(b) ?? jpeg(b);
}
function png(b) {
    if (b.length < 24)
        return null;
    if (b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) {
        return null;
    }
    if (b.toString('ascii', 12, 16) !== 'IHDR')
        return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}
function gif(b) {
    if (b.length < 10)
        return null;
    if (b.toString('ascii', 0, 3) !== 'GIF')
        return null;
    return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
}
function webp(b) {
    if (b.length < 30)
        return null;
    if (b.toString('ascii', 0, 4) !== 'RIFF')
        return null;
    if (b.toString('ascii', 8, 12) !== 'WEBP')
        return null;
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') {
        if (b.length < 30)
            return null;
        if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a)
            return null;
        return {
            width: b.readUInt16LE(26) & 0x3fff,
            height: b.readUInt16LE(28) & 0x3fff,
        };
    }
    if (chunk === 'VP8L') {
        if (b.length < 25 || b[20] !== 0x2f)
            return null;
        const bits = b.readUInt32LE(21);
        return {
            width: (bits & 0x3fff) + 1,
            height: ((bits >> 14) & 0x3fff) + 1,
        };
    }
    if (chunk === 'VP8X') {
        if (b.length < 30)
            return null;
        const w = b[24] | (b[25] << 8) | (b[26] << 16);
        const h = b[27] | (b[28] << 8) | (b[29] << 16);
        return { width: w + 1, height: h + 1 };
    }
    return null;
}
function jpeg(b) {
    if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8)
        return null;
    let i = 2;
    while (i + 9 < b.length) {
        if (b[i] !== 0xff) {
            i++;
            continue;
        }
        const marker = b[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            i += 2;
            continue;
        }
        if (marker === 0xda || marker === 0xd9)
            return null;
        const len = b.readUInt16BE(i + 2);
        if (len < 2)
            return null;
        const isSof = marker >= 0xc0 &&
            marker <= 0xcf &&
            marker !== 0xc4 &&
            marker !== 0xc8 &&
            marker !== 0xcc;
        if (isSof) {
            return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
        }
        i += 2 + len;
    }
    return null;
}
//# sourceMappingURL=image-size.js.map
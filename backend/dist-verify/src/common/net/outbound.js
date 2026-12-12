"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TIMESTAMP_HEADER = exports.SIGNATURE_HEADER = exports.OutboundBlockedError = void 0;
exports.isBlockedIp = isBlockedIp;
exports.assertPublicHttpsUrl = assertPublicHttpsUrl;
exports.guardedLookup = guardedLookup;
exports.safeRequest = safeRequest;
exports.signBody = signBody;
exports.verifySignature = verifySignature;
const node_crypto_1 = require("node:crypto");
const node_dns_1 = require("node:dns");
const node_https_1 = require("node:https");
const node_net_1 = require("node:net");
const BLOCKED = new node_net_1.BlockList();
for (const [net, bits] of [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
])
    BLOCKED.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
    ['::', 128],
    ['::1', 128],
    ['fc00::', 7],
    ['fe80::', 10],
    ['ff00::', 8],
    ['2001:db8::', 32],
])
    BLOCKED.addSubnet(net, bits, 'ipv6');
class OutboundBlockedError extends Error {
}
exports.OutboundBlockedError = OutboundBlockedError;
function isBlockedIp(ip) {
    const v4mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    const addr = v4mapped ? v4mapped[1] : ip;
    const fam = (0, node_net_1.isIP)(addr);
    if (!fam)
        return true;
    return BLOCKED.check(addr, fam === 4 ? 'ipv4' : 'ipv6');
}
function assertPublicHttpsUrl(raw) {
    let u;
    try {
        u = new URL(raw);
    }
    catch {
        throw new OutboundBlockedError('Enter a valid URL, e.g. https://api.example.com');
    }
    if (u.protocol !== 'https:')
        throw new OutboundBlockedError('URL must start with https:// (plain http is not allowed).');
    if (u.username || u.password)
        throw new OutboundBlockedError('Do not put credentials in the URL; use the credentials section.');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const lower = host.toLowerCase();
    if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.internal') || lower.endsWith('.local'))
        throw new OutboundBlockedError('Internal addresses are not allowed.');
    if ((0, node_net_1.isIP)(host) && isBlockedIp(host))
        throw new OutboundBlockedError('Internal addresses are not allowed.');
    return u;
}
function guardedLookup(hostname, options, cb) {
    const all = typeof options === 'object' && options !== null && options.all === true;
    (0, node_dns_1.lookup)(hostname, { all: true }, (err, addrs) => {
        if (err)
            return cb(err);
        if (!addrs.length || addrs.some((a) => isBlockedIp(a.address)))
            return cb(new OutboundBlockedError('That host resolves to an internal address.'));
        if (all)
            return cb(null, addrs);
        cb(null, addrs[0].address, addrs[0].family);
    });
}
function safeRequest(url, init) {
    return new Promise((resolve, reject) => {
        let u;
        try {
            u = assertPublicHttpsUrl(url);
        }
        catch (e) {
            return reject(e);
        }
        const max = init.maxBytes ?? 2000;
        const req = (0, node_https_1.request)(u, {
            method: init.method,
            headers: { ...init.headers, 'Content-Length': String(Buffer.byteLength(init.body)) },
            lookup: guardedLookup,
            signal: init.signal,
        }, (res) => {
            const chunks = [];
            let size = 0;
            let done = false;
            const finish = () => {
                if (done)
                    return;
                done = true;
                const buffer = Buffer.concat(chunks).subarray(0, max);
                resolve({ status: res.statusCode ?? 0, text: buffer.toString('utf8'), buffer });
            };
            res.on('data', (c) => {
                chunks.push(c);
                size += c.length;
                if (size >= max) {
                    finish();
                    res.destroy();
                }
            });
            res.on('end', finish);
            res.on('close', finish);
            res.on('error', (e) => (done ? undefined : reject(e)));
        });
        req.on('error', reject);
        req.end(init.body);
    });
}
exports.SIGNATURE_HEADER = 'X-Yallahsell-Signature';
exports.TIMESTAMP_HEADER = 'X-Yallahsell-Timestamp';
function signBody(secret, timestamp, body) {
    return 'v1=' + (0, node_crypto_1.createHmac)('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}
function verifySignature(secret, timestamp, body, signature, nowMs = Date.now(), toleranceSec = 300) {
    const age = Math.abs(nowMs / 1000 - Number(timestamp));
    if (!Number.isFinite(age) || age > toleranceSec)
        return false;
    const a = Buffer.from(signBody(secret, timestamp, body));
    const b = Buffer.from(signature);
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
//# sourceMappingURL=outbound.js.map
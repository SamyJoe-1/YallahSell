"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normaliseIp = normaliseIp;
exports.isCloudflareIp = isCloudflareIp;
exports.clientIp = clientIp;
exports.clientCountry = clientCountry;
const node_net_1 = require("node:net");
const CF_V4 = [
    '173.245.48.0/20',
    '103.21.244.0/22',
    '103.22.200.0/22',
    '103.31.4.0/22',
    '141.101.64.0/18',
    '108.162.192.0/18',
    '190.93.240.0/20',
    '188.114.96.0/20',
    '197.234.240.0/22',
    '198.41.128.0/17',
    '162.158.0.0/15',
    '104.16.0.0/13',
    '104.24.0.0/14',
    '172.64.0.0/13',
    '131.0.72.0/22',
];
const CF_V6 = [
    '2400:cb00::/32',
    '2606:4700::/32',
    '2803:f800::/32',
    '2405:b500::/32',
    '2405:8100::/32',
    '2a06:98c0::/29',
    '2c0f:f248::/32',
];
let memo = null;
function cloudflare() {
    if (memo)
        return memo;
    const list = new node_net_1.BlockList();
    const extra = (process.env.CLOUDFLARE_IPS ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    for (const cidr of [...CF_V4, ...CF_V6, ...extra]) {
        const [addr, bits] = cidr.split('/');
        const family = (0, node_net_1.isIP)(addr);
        if (!family || !bits)
            continue;
        list.addSubnet(addr, Number(bits), family === 6 ? 'ipv6' : 'ipv4');
    }
    memo = list;
    return list;
}
function normaliseIp(raw) {
    if (!raw)
        return null;
    let ip = raw.trim();
    if (ip.startsWith('::ffff:') && (0, node_net_1.isIP)(ip.slice(7)) === 4)
        ip = ip.slice(7);
    return (0, node_net_1.isIP)(ip) ? ip : null;
}
function isCloudflareIp(raw) {
    const ip = normaliseIp(raw);
    if (!ip)
        return false;
    return cloudflare().check(ip, (0, node_net_1.isIP)(ip) === 6 ? 'ipv6' : 'ipv4');
}
function clientIp(req) {
    const edge = normaliseIp(req.ip ?? req.socket?.remoteAddress);
    if (edge && isCloudflareIp(edge)) {
        const cf = req.headers['cf-connecting-ip'];
        const viaCf = normaliseIp(typeof cf === 'string' ? cf : null);
        if (viaCf)
            return viaCf;
    }
    return edge ?? undefined;
}
function clientCountry(req) {
    const edge = normaliseIp(req.ip ?? req.socket?.remoteAddress);
    if (!edge || !isCloudflareIp(edge))
        return null;
    const raw = req.headers['cf-ipcountry'];
    const c = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    return /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
}
//# sourceMappingURL=client-ip.js.map
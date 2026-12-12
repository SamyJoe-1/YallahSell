"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_OFFERS = exports.OfferError = void 0;
exports.readOffers = readOffers;
exports.assertOffers = assertOffers;
exports.totalFor = totalFor;
exports.normaliseWhatsapp = normaliseWhatsapp;
const generated_1 = require("../prisma/catalog/generated");
class OfferError extends Error {
}
exports.OfferError = OfferError;
exports.MAX_OFFERS = 5;
function readOffers(raw) {
    if (!Array.isArray(raw))
        return [];
    const out = [];
    for (const r of raw) {
        if (!r || typeof r !== 'object')
            continue;
        const qty = Number(r.qty);
        const total = typeof r.total === 'string' ? r.total : String(r.total ?? '');
        if (!Number.isInteger(qty) || qty < 2 || !/^\d+(\.\d{1,2})?$/.test(total))
            continue;
        out.push({
            qty,
            total: new generated_1.Prisma.Decimal(total).toFixed(2),
            label: typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 30) : null,
        });
    }
    return out.sort((a, b) => a.qty - b.qty);
}
function assertOffers(input, unitPrices, floor) {
    if (!input?.length)
        return [];
    if (input.length > exports.MAX_OFFERS) {
        throw new OfferError(`A page can carry at most ${exports.MAX_OFFERS} quantity offers.`);
    }
    const unit = unitPrices[0];
    if (!unit || unitPrices.some((p) => !p.equals(unit))) {
        throw new OfferError('Quantity offers need every variety on the page at the same price.');
    }
    const rungs = [...input].sort((a, b) => a.qty - b.qty);
    const seen = new Set();
    let prev = unit;
    return rungs.map((r) => {
        if (!Number.isInteger(r.qty) || r.qty < 2 || r.qty > 20) {
            throw new OfferError('An offer quantity has to be between 2 and 20.');
        }
        if (seen.has(r.qty)) {
            throw new OfferError(`There are two offers for ${r.qty} pieces.`);
        }
        seen.add(r.qty);
        let total;
        try {
            total = new generated_1.Prisma.Decimal(r.total).toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
        }
        catch {
            throw new OfferError('An offer price is not a number.');
        }
        if (!total.isFinite() || total.lessThanOrEqualTo(0)) {
            throw new OfferError('An offer price has to be above zero.');
        }
        if (total.greaterThanOrEqualTo(unit.mul(r.qty))) {
            throw new OfferError(`The offer for ${r.qty} has to cost less than ${unit.mul(r.qty).toFixed(2)} — otherwise it is not an offer.`);
        }
        if (total.lessThanOrEqualTo(prev)) {
            throw new OfferError(`The offer for ${r.qty} has to cost more than the smaller bundle before it.`);
        }
        if (floor) {
            const min = floor.mul(r.qty).toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_UP);
            if (total.lessThan(min)) {
                throw new OfferError(`The offer for ${r.qty} cannot be below ${min.toFixed(2)} (${floor.toFixed(2)} per piece).`);
            }
        }
        prev = total;
        return {
            qty: r.qty,
            total: total.toFixed(2),
            label: r.label?.trim() ? r.label.trim().slice(0, 30) : null,
        };
    });
}
function totalFor(unit, qty, offers) {
    const rung = offers.find((o) => o.qty === qty);
    return rung
        ? new generated_1.Prisma.Decimal(rung.total)
        : unit.mul(qty).toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
}
function normaliseWhatsapp(raw) {
    const s = (raw ?? '').trim();
    if (!s)
        return null;
    if (!/^[+\d\s\-()]+$/.test(s)) {
        throw new OfferError('The WhatsApp number can only contain digits.');
    }
    const digits = s.replace(/\D/g, '').replace(/^00/, '');
    if (digits.length < 8 || digits.length > 15) {
        throw new OfferError('Write the WhatsApp number with its country code, e.g. 966501234567.');
    }
    return digits;
}
//# sourceMappingURL=landing.offers.js.map
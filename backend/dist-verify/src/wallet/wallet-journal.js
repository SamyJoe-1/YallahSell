"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeJournal = writeJournal;
const generated_1 = require("../prisma/catalog/generated");
async function writeJournal(tx, userId, deltaBase, e) {
    const rows = await tx.$queryRaw `
    SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ${userId}`;
    const balanceAfter = new generated_1.Prisma.Decimal(rows[0]?.withdrawn_base ?? 0);
    const local = await localChain(tx, userId, balanceAfter, e);
    await tx.walletJournal.create({
        data: {
            userId,
            event: e.event,
            deltaBase,
            balanceAfterBase: balanceAfter,
            deltaSrc: local.deltaSrc,
            balanceAfterSrc: local.balanceAfterSrc,
            currencyCode: local.currencyCode,
            walletTxnId: e.walletTxnId ?? null,
            orderId: e.orderId ?? null,
            epoch: e.epoch ?? null,
            note: e.note ? e.note.slice(0, 255) : null,
            actorId: e.actorId ?? null,
        },
    });
}
async function localChain(tx, userId, balanceAfter, e) {
    const prev = await tx.walletJournal.findFirst({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { balanceAfterSrc: true, currencyCode: true },
    });
    const src = e.deltaSrc ?? null;
    const cur = e.currencyCode ?? null;
    if (balanceAfter.isZero()) {
        const prevCur = prev?.balanceAfterSrc != null ? prev.currencyCode : null;
        const sameCur = prevCur != null && cur === prevCur && src != null;
        return {
            deltaSrc: sameCur
                ? src
                : prev?.balanceAfterSrc != null
                    ? prev.balanceAfterSrc.negated()
                    : src,
            balanceAfterSrc: new generated_1.Prisma.Decimal(0),
            currencyCode: prevCur ?? cur,
        };
    }
    if (src == null || cur == null) {
        return { deltaSrc: src, balanceAfterSrc: null, currencyCode: cur };
    }
    if (!prev) {
        return { deltaSrc: src, balanceAfterSrc: src, currencyCode: cur };
    }
    if (prev.balanceAfterSrc != null &&
        (prev.currencyCode === cur || prev.balanceAfterSrc.isZero())) {
        return {
            deltaSrc: src,
            balanceAfterSrc: prev.balanceAfterSrc.add(src),
            currencyCode: cur,
        };
    }
    return { deltaSrc: src, balanceAfterSrc: null, currencyCode: cur };
}
//# sourceMappingURL=wallet-journal.js.map
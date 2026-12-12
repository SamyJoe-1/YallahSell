"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.giftUnitsAllowed = giftUnitsAllowed;
exports.giftRatioError = giftRatioError;
function giftUnitsAllowed(upSellUnits) {
    return Math.floor(Math.max(0, upSellUnits) / 2);
}
function giftRatioError(upSellUnits, giftUnitsAfter) {
    const allowed = giftUnitsAllowed(upSellUnits);
    if (giftUnitsAfter <= allowed)
        return null;
    return upSellUnits === 0
        ? 'A free gift needs up-sell units to fund it — add an up-sell first'
        : `This order allows ${allowed} free-gift unit(s) (2 up-sell units each); ` +
            `it has ${upSellUnits} up-sell unit(s)`;
}
//# sourceMappingURL=free-gift-ratio.js.map
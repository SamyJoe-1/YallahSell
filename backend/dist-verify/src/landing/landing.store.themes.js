"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STORE_THEMES = void 0;
exports.readTheme = readTheme;
exports.STORE_THEMES = [
    'classic',
    'moonlight',
    'heritage',
    'blossom',
    'coral',
    'emerald',
    'petal',
    'blush',
    'velvet',
    'deals',
];
function readTheme(v) {
    return exports.STORE_THEMES.includes(v ?? '')
        ? v
        : 'classic';
}
//# sourceMappingURL=landing.store.themes.js.map
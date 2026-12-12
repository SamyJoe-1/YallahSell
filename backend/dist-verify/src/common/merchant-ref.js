"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantRef = merchantRef;
function merchantRef(id, username, canViewPii) {
    const tag = `#${id}`;
    return canViewPii && username ? `${tag} ${username}` : tag;
}
//# sourceMappingURL=merchant-ref.js.map
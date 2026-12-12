"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logContext = void 0;
const node_async_hooks_1 = require("node:async_hooks");
const node_crypto_1 = require("node:crypto");
const als = new node_async_hooks_1.AsyncLocalStorage();
exports.logContext = {
    run(seed, fn) {
        return als.run({ traceId: (0, node_crypto_1.randomUUID)(), ...seed }, fn);
    },
    get() {
        return als.getStore();
    },
    traceId() {
        return als.getStore()?.traceId ?? (0, node_crypto_1.randomUUID)();
    },
    set(patch) {
        const store = als.getStore();
        if (!store)
            return;
        Object.assign(store, patch);
    },
};
//# sourceMappingURL=log-context.js.map
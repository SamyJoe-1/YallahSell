"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.diagnosticsPlugin = void 0;
const runtime_flags_1 = require("../runtime-flags");
exports.diagnosticsPlugin = {
    async requestDidStart() {
        const startedAt = process.hrtime.bigint();
        return {
            async willSendResponse({ request, response }) {
                if (!runtime_flags_1.runtimeFlags.diagnosticsMode)
                    return;
                if (response.body.kind !== 'single')
                    return;
                const serverMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
                response.body.singleResult.extensions = {
                    ...response.body.singleResult.extensions,
                    diagnostics: {
                        operation: request.operationName ?? 'anonymous',
                        serverMs: Math.round(serverMs * 10) / 10,
                    },
                };
            },
        };
    },
};
//# sourceMappingURL=diagnostics.plugin.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.perfPlugin = void 0;
const runtime_flags_1 = require("../runtime-flags");
const perf_log_1 = require("../../perf/perf-log");
function headerString(req, name, max) {
    const raw = req?.headers[name];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value)
        return undefined;
    return value.slice(0, max);
}
exports.perfPlugin = {
    async requestDidStart() {
        const startedAt = process.hrtime.bigint();
        let operationName;
        return {
            async didResolveOperation({ operationName: resolved }) {
                operationName = resolved ?? undefined;
            },
            async willSendResponse({ request, response, contextValue }) {
                if (!runtime_flags_1.runtimeFlags.perfLogMode)
                    return;
                const op = operationName ?? request.operationName ?? 'anonymous';
                if (op === 'RecordPageView')
                    return;
                const serverMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
                const queries = perf_log_1.perfContext.takeQueries();
                let errorCode;
                let traceId;
                if (response.body.kind === 'single' &&
                    response.body.singleResult.errors?.length) {
                    const ext = response.body.singleResult.errors[0].extensions;
                    errorCode = typeof ext?.code === 'string' ? ext.code : undefined;
                    traceId = typeof ext?.traceId === 'string' ? ext.traceId : undefined;
                }
                const req = contextValue.req;
                perf_log_1.perfLog.write({
                    t: new Date().toISOString(),
                    type: 'operation',
                    navId: headerString(req, 'x-cs-nav', 64),
                    page: headerString(req, 'x-cs-page', 512),
                    op,
                    serverMs: Math.round(serverMs * 10) / 10,
                    queryMs: Math.round(queries.reduce((sum, q) => sum + q.ms, 0) * 10) / 10,
                    queries,
                    errorCode,
                    traceId,
                    userId: req?.user?.id?.toString(),
                });
            },
        };
    },
};
//# sourceMappingURL=perf.plugin.js.map
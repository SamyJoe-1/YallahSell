"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loggingPlugin = void 0;
const log_context_1 = require("../../logging/log-context");
const log_stats_1 = require("../../logging/log-stats");
const log_sections_1 = require("../../logging/log-sections");
exports.loggingPlugin = {
    async requestDidStart() {
        return {
            async didResolveOperation({ operationName, contextValue }) {
                const op = operationName ?? undefined;
                const userId = contextValue.req?.user?.id?.toString();
                log_context_1.logContext.set({
                    op,
                    section: (0, log_sections_1.resolveSection)({ op, route: log_context_1.logContext.get()?.route }),
                    userId,
                });
            },
            async willSendResponse({ request, response, contextValue }) {
                const ctx = log_context_1.logContext.get();
                const op = ctx?.op ?? request.operationName ?? 'anonymous';
                if (op === 'RecordPageView' || op === 'RecordClientError')
                    return;
                const failed = response.body.kind === 'single' &&
                    (response.body.singleResult.errors?.length ?? 0) > 0;
                log_stats_1.logStats.record({
                    section: ctx?.section,
                    op,
                    route: ctx?.route,
                    ok: !failed,
                });
                void contextValue;
            },
        };
    },
};
//# sourceMappingURL=logging.plugin.js.map
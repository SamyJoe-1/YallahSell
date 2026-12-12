"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatGraphqlError = formatGraphqlError;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../errors/app.exception");
const error_codes_1 = require("../errors/error-codes");
const runtime_flags_1 = require("../runtime-flags");
const app_log_1 = require("../../logging/app-log");
const log_context_1 = require("../../logging/log-context");
const log_sections_1 = require("../../logging/log-sections");
const NOT_WORTH_A_LOG_LINE = new Set([
    error_codes_1.ErrorCode.TOKEN_EXPIRED,
    error_codes_1.ErrorCode.UNAUTHENTICATED,
    error_codes_1.ErrorCode.FORBIDDEN,
    error_codes_1.ErrorCode.INVALID_CREDENTIALS,
    error_codes_1.ErrorCode.OTP_INVALID,
    error_codes_1.ErrorCode.OTP_EXPIRED,
    error_codes_1.ErrorCode.EMAIL_NOT_VERIFIED,
    error_codes_1.ErrorCode.SESSION_INVALID,
    error_codes_1.ErrorCode.NOT_FOUND,
]);
function persist(code, message, traceId, error) {
    if (NOT_WORTH_A_LOG_LINE.has(code))
        return;
    const ctx = log_context_1.logContext.get();
    const isOurFault = code === error_codes_1.ErrorCode.INTERNAL;
    const cause = error?.originalError ?? error;
    app_log_1.appLog.write({
        t: new Date().toISOString(),
        level: isOurFault ? 'error' : 'warn',
        section: (0, log_sections_1.resolveSection)({
            section: ctx?.section,
            op: ctx?.op,
            route: ctx?.route,
        }),
        code,
        message: cause instanceof Error ? cause.message : message,
        traceId,
        op: ctx?.op,
        route: ctx?.route,
        userId: ctx?.userId,
        origin: 'server',
        context: { clientMessage: message },
        stack: isOurFault && cause instanceof Error
            ? cause.stack?.split('\n').map((l) => l.trim())
            : undefined,
    });
}
function debugDetail(formatted, error, original) {
    if (!runtime_flags_1.runtimeFlags.debugMode)
        return undefined;
    const source = (original ?? error);
    return {
        originalMessage: source?.message ?? formatted.message,
        exception: source?.constructor?.name,
        stack: source?.stack?.split('\n').map((l) => l.trim()),
        path: formatted.path,
    };
}
function withDebug(result, debug) {
    if (!debug)
        return result;
    return {
        ...result,
        extensions: { ...result.extensions, debug },
    };
}
const GQL_SAFE_CODES = new Set([
    'GRAPHQL_VALIDATION_FAILED',
    'GRAPHQL_PARSE_FAILED',
    'BAD_USER_INPUT',
]);
function formatGraphqlError(formatted, error) {
    const traceId = log_context_1.logContext.traceId();
    const original = error?.originalError;
    const debug = debugDetail(formatted, error, original);
    if (original instanceof app_exception_1.AppException) {
        persist(original.code, original.message, traceId, error);
        return withDebug({
            message: original.message,
            extensions: { code: original.code, traceId, details: original.details },
        }, debug);
    }
    if (original instanceof common_1.HttpException) {
        const res = original.getResponse();
        const messages = Array.isArray(res?.message)
            ? res.message
            : [res?.message ?? original.message];
        persist(error_codes_1.ErrorCode.VALIDATION_ERROR, messages[0], traceId, error);
        return withDebug({
            message: messages[0],
            extensions: {
                code: error_codes_1.ErrorCode.VALIDATION_ERROR,
                traceId,
                details: { messages },
            },
        }, debug);
    }
    const code = formatted.extensions?.code;
    if (code && GQL_SAFE_CODES.has(code)) {
        persist(error_codes_1.ErrorCode.INTERNAL, 'Something went wrong. Please try again.', traceId, error);
        console.error(`[${traceId}] GraphQL validation error:`, formatted.message);
        return withDebug({
            message: 'Something went wrong. Please try again.',
            extensions: { code: error_codes_1.ErrorCode.INTERNAL, traceId },
        }, debug);
    }
    if (code === 'BAD_REQUEST') {
        persist(error_codes_1.ErrorCode.VALIDATION_ERROR, formatted.message, traceId, error);
        return withDebug({
            message: 'Invalid request.',
            extensions: { code: error_codes_1.ErrorCode.VALIDATION_ERROR, traceId },
        }, debug);
    }
    persist(error_codes_1.ErrorCode.INTERNAL, 'Something went wrong. Please try again.', traceId, error);
    console.error(`[${traceId}] Unhandled GraphQL error:`, error);
    return withDebug({
        message: 'Something went wrong. Please try again.',
        extensions: { code: error_codes_1.ErrorCode.INTERNAL, traceId },
    }, debug);
}
//# sourceMappingURL=format-error.js.map
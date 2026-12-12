"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppException = void 0;
exports.toGraphQLError = toGraphQLError;
const graphql_1 = require("graphql");
const node_crypto_1 = require("node:crypto");
const error_codes_1 = require("./error-codes");
class AppException extends Error {
    code;
    details;
    constructor(code, message, details) {
        super(message);
        this.name = 'AppException';
        this.code = code;
        this.details = details;
    }
    static validation(message, details) {
        return new AppException(error_codes_1.ErrorCode.VALIDATION_ERROR, message, details);
    }
    static unauthenticated(message = 'Authentication required') {
        return new AppException(error_codes_1.ErrorCode.UNAUTHENTICATED, message);
    }
    static forbidden(message = 'You do not have access to this resource') {
        return new AppException(error_codes_1.ErrorCode.FORBIDDEN, message);
    }
    static notFound(message = 'Resource not found') {
        return new AppException(error_codes_1.ErrorCode.NOT_FOUND, message);
    }
    static conflict(message, details) {
        return new AppException(error_codes_1.ErrorCode.CONFLICT, message, details);
    }
}
exports.AppException = AppException;
function toGraphQLError(error) {
    const traceId = (0, node_crypto_1.randomUUID)();
    if (error instanceof AppException) {
        return new graphql_1.GraphQLError(error.message, {
            extensions: { code: error.code, traceId, details: error.details },
        });
    }
    if (error instanceof graphql_1.GraphQLError) {
        const code = error.extensions?.code ?? error_codes_1.ErrorCode.VALIDATION_ERROR;
        return new graphql_1.GraphQLError(error.message, {
            nodes: error.nodes,
            source: error.source,
            positions: error.positions,
            path: error.path,
            extensions: { ...error.extensions, code, traceId },
        });
    }
    console.error(`[${traceId}] Unhandled error:`, error);
    return new graphql_1.GraphQLError('Something went wrong. Please try again.', {
        extensions: { code: error_codes_1.ErrorCode.INTERNAL, traceId },
    });
}
//# sourceMappingURL=app.exception.js.map
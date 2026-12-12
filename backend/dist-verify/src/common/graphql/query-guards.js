"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_QUERY_NODES = exports.MAX_QUERY_DEPTH = void 0;
exports.depthLimitRule = depthLimitRule;
exports.nodeLimitRule = nodeLimitRule;
const graphql_1 = require("graphql");
const error_codes_1 = require("../errors/error-codes");
exports.MAX_QUERY_DEPTH = 15;
exports.MAX_QUERY_NODES = 1500;
function depthLimitRule(maxDepth = exports.MAX_QUERY_DEPTH) {
    return (context) => {
        let depth = 0;
        let reported = false;
        return {
            Field: {
                enter() {
                    depth++;
                    if (depth > maxDepth && !reported) {
                        reported = true;
                        context.reportError(new graphql_1.GraphQLError(`Query is too deeply nested (max depth ${maxDepth}).`, { extensions: { code: error_codes_1.ErrorCode.VALIDATION_ERROR } }));
                    }
                },
                leave() {
                    depth--;
                },
            },
        };
    };
}
function nodeLimitRule(maxNodes = exports.MAX_QUERY_NODES) {
    return (context) => {
        let count = 0;
        let reported = false;
        return {
            Field() {
                count++;
                if (count > maxNodes && !reported) {
                    reported = true;
                    context.reportError(new graphql_1.GraphQLError(`Query requests too many fields (max ${maxNodes}).`, { extensions: { code: error_codes_1.ErrorCode.VALIDATION_ERROR } }));
                }
            },
        };
    };
}
//# sourceMappingURL=query-guards.js.map
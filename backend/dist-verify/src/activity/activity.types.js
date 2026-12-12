"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.entityFeedKey = exports.CACHED_FEED_ENTITY_TYPES = exports.MAX_DIFF_BYTES = void 0;
exports.truncateDiff = truncateDiff;
exports.MAX_DIFF_BYTES = 4_000;
function truncateDiff(diff) {
    if (!diff || Object.keys(diff).length === 0)
        return null;
    const json = JSON.stringify(diff);
    if (json.length <= exports.MAX_DIFF_BYTES)
        return json;
    return JSON.stringify({
        _truncated: true,
        _originalBytes: json.length,
        fields: Object.keys(diff),
    });
}
exports.CACHED_FEED_ENTITY_TYPES = new Set(['order']);
const entityFeedKey = (entityType, entityId) => `act:feed:${entityType}:${entityId}`;
exports.entityFeedKey = entityFeedKey;
//# sourceMappingURL=activity.types.js.map
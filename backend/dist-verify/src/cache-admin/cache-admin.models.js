"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FlushResultModel = exports.FlushPlanModel = exports.FlushPlanStepModel = exports.CacheGroupModel = exports.RedisStatsModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let RedisStatsModel = class RedisStatsModel {
    up;
    totalKeys;
    usedMemory;
};
exports.RedisStatsModel = RedisStatsModel;
__decorate([
    (0, graphql_1.Field)(() => Boolean, { description: 'Whether Redis is reachable right now.' }),
    __metadata("design:type", Boolean)
], RedisStatsModel.prototype, "up", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { description: 'Total keys in the database (DBSIZE).' }),
    __metadata("design:type", Number)
], RedisStatsModel.prototype, "totalKeys", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { description: 'Human-readable memory usage.' }),
    __metadata("design:type", String)
], RedisStatsModel.prototype, "usedMemory", void 0);
exports.RedisStatsModel = RedisStatsModel = __decorate([
    (0, graphql_1.ObjectType)()
], RedisStatsModel);
let CacheGroupModel = class CacheGroupModel {
    id;
    label;
    description;
    impact;
    strategy;
    itemAddressable;
    cascades;
    nextTags;
    keyCount;
    countTruncated;
};
exports.CacheGroupModel = CacheGroupModel;
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], CacheGroupModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], CacheGroupModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], CacheGroupModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { description: 'low | medium | high' }),
    __metadata("design:type", String)
], CacheGroupModel.prototype, "impact", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { description: 'version | pattern | noop' }),
    __metadata("design:type", String)
], CacheGroupModel.prototype, "strategy", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, {
        description: 'Whether this group accepts a specific item id.',
    }),
    __metadata("design:type", Boolean)
], CacheGroupModel.prototype, "itemAddressable", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], {
        description: 'Group ids also flushed when this one is flushed.',
    }),
    __metadata("design:type", Array)
], CacheGroupModel.prototype, "cascades", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { description: 'Storefront cache tags revalidated.' }),
    __metadata("design:type", Array)
], CacheGroupModel.prototype, "nextTags", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        nullable: true,
        description: 'Live key count via SCAN; null when Redis is down.',
    }),
    __metadata("design:type", Object)
], CacheGroupModel.prototype, "keyCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, {
        description: 'True when the count walk was cut short and undercounts.',
    }),
    __metadata("design:type", Boolean)
], CacheGroupModel.prototype, "countTruncated", void 0);
exports.CacheGroupModel = CacheGroupModel = __decorate([
    (0, graphql_1.ObjectType)({
        description: 'One flushable cache group, rendered from the backend cache registry.',
    })
], CacheGroupModel);
let FlushPlanStepModel = class FlushPlanStepModel {
    groupId;
    label;
    action;
    patterns;
    keys;
};
exports.FlushPlanStepModel = FlushPlanStepModel;
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], FlushPlanStepModel.prototype, "groupId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], FlushPlanStepModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], FlushPlanStepModel.prototype, "action", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushPlanStepModel.prototype, "patterns", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushPlanStepModel.prototype, "keys", void 0);
exports.FlushPlanStepModel = FlushPlanStepModel = __decorate([
    (0, graphql_1.ObjectType)()
], FlushPlanStepModel);
let FlushPlanModel = class FlushPlanModel {
    target;
    itemId;
    steps;
    nextTags;
    rewarm;
    warnings;
};
exports.FlushPlanModel = FlushPlanModel;
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], FlushPlanModel.prototype, "target", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", String)
], FlushPlanModel.prototype, "itemId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [FlushPlanStepModel]),
    __metadata("design:type", Array)
], FlushPlanModel.prototype, "steps", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushPlanModel.prototype, "nextTags", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean),
    __metadata("design:type", Boolean)
], FlushPlanModel.prototype, "rewarm", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushPlanModel.prototype, "warnings", void 0);
exports.FlushPlanModel = FlushPlanModel = __decorate([
    (0, graphql_1.ObjectType)({
        description: 'Dry run: exactly what a flush would touch, so the blast radius is visible before it fires.',
    })
], FlushPlanModel);
let FlushResultModel = class FlushResultModel {
    target;
    itemId;
    ok;
    keysDeleted;
    versionsBumped;
    groupsFlushed;
    rewarmed;
    storefront;
    durationMs;
    warnings;
};
exports.FlushResultModel = FlushResultModel;
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], FlushResultModel.prototype, "target", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", String)
], FlushResultModel.prototype, "itemId", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean),
    __metadata("design:type", Boolean)
], FlushResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], FlushResultModel.prototype, "keysDeleted", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushResultModel.prototype, "versionsBumped", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushResultModel.prototype, "groupsFlushed", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean),
    __metadata("design:type", Boolean)
], FlushResultModel.prototype, "rewarmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], FlushResultModel.prototype, "storefront", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], FlushResultModel.prototype, "durationMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], FlushResultModel.prototype, "warnings", void 0);
exports.FlushResultModel = FlushResultModel = __decorate([
    (0, graphql_1.ObjectType)()
], FlushResultModel);
//# sourceMappingURL=cache-admin.models.js.map
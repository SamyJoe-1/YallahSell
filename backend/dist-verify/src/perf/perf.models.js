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
exports.PerfLogPage = exports.PerfLogEntryModel = exports.PerfQueryModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let PerfQueryModel = class PerfQueryModel {
    sql;
    ms;
};
exports.PerfQueryModel = PerfQueryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PerfQueryModel.prototype, "sql", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], PerfQueryModel.prototype, "ms", void 0);
exports.PerfQueryModel = PerfQueryModel = __decorate([
    (0, graphql_1.ObjectType)()
], PerfQueryModel);
let PerfLogEntryModel = class PerfLogEntryModel {
    t;
    type;
    navId;
    page;
    userId;
    op;
    serverMs;
    queryMs;
    queries;
    errorCode;
    traceId;
    navType;
    durationMs;
    ttfbMs;
    fcpMs;
    lcpMs;
    domReadyMs;
};
exports.PerfLogEntryModel = PerfLogEntryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "t", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "navId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "op", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "serverMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "queryMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PerfQueryModel], { nullable: true }),
    __metadata("design:type", Array)
], PerfLogEntryModel.prototype, "queries", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "errorCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "traceId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PerfLogEntryModel.prototype, "navType", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "durationMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "ttfbMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "fcpMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "lcpMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], PerfLogEntryModel.prototype, "domReadyMs", void 0);
exports.PerfLogEntryModel = PerfLogEntryModel = __decorate([
    (0, graphql_1.ObjectType)()
], PerfLogEntryModel);
let PerfLogPage = class PerfLogPage {
    entries;
    total;
};
exports.PerfLogPage = PerfLogPage;
__decorate([
    (0, graphql_1.Field)(() => [PerfLogEntryModel]),
    __metadata("design:type", Array)
], PerfLogPage.prototype, "entries", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PerfLogPage.prototype, "total", void 0);
exports.PerfLogPage = PerfLogPage = __decorate([
    (0, graphql_1.ObjectType)()
], PerfLogPage);
//# sourceMappingURL=perf.models.js.map
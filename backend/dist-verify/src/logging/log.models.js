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
exports.LogStatsModel = exports.LogSectionCount = exports.LogStatRow = exports.AppLogPage = exports.AppLogEntryModel = exports.LogSectionModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let LogSectionModel = class LogSectionModel {
    id;
    label;
    description;
    bytes;
    files;
};
exports.LogSectionModel = LogSectionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LogSectionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LogSectionModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LogSectionModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], LogSectionModel.prototype, "bytes", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogSectionModel.prototype, "files", void 0);
exports.LogSectionModel = LogSectionModel = __decorate([
    (0, graphql_1.ObjectType)()
], LogSectionModel);
let AppLogEntryModel = class AppLogEntryModel {
    t;
    level;
    section;
    code;
    message;
    origin;
    traceId;
    op;
    route;
    userId;
    ms;
    contextJson;
    stack;
};
exports.AppLogEntryModel = AppLogEntryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "t", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "level", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "origin", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "traceId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "op", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "route", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Number)
], AppLogEntryModel.prototype, "ms", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppLogEntryModel.prototype, "contextJson", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    __metadata("design:type", Array)
], AppLogEntryModel.prototype, "stack", void 0);
exports.AppLogEntryModel = AppLogEntryModel = __decorate([
    (0, graphql_1.ObjectType)()
], AppLogEntryModel);
let AppLogPage = class AppLogPage {
    entries;
    total;
};
exports.AppLogPage = AppLogPage;
__decorate([
    (0, graphql_1.Field)(() => [AppLogEntryModel]),
    __metadata("design:type", Array)
], AppLogPage.prototype, "entries", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AppLogPage.prototype, "total", void 0);
exports.AppLogPage = AppLogPage = __decorate([
    (0, graphql_1.ObjectType)()
], AppLogPage);
let LogStatRow = class LogStatRow {
    key;
    ok;
    err;
    errorRate;
};
exports.LogStatRow = LogStatRow;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LogStatRow.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogStatRow.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogStatRow.prototype, "err", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], LogStatRow.prototype, "errorRate", void 0);
exports.LogStatRow = LogStatRow = __decorate([
    (0, graphql_1.ObjectType)()
], LogStatRow);
let LogSectionCount = class LogSectionCount {
    section;
    errors;
    warnings;
    infos;
};
exports.LogSectionCount = LogSectionCount;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LogSectionCount.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogSectionCount.prototype, "errors", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogSectionCount.prototype, "warnings", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogSectionCount.prototype, "infos", void 0);
exports.LogSectionCount = LogSectionCount = __decorate([
    (0, graphql_1.ObjectType)()
], LogSectionCount);
let LogStatsModel = class LogStatsModel {
    available;
    day;
    total;
    sections;
    operations;
    routes;
    errors;
    warnings;
    infos;
    sectionCounts;
};
exports.LogStatsModel = LogStatsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LogStatsModel.prototype, "available", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LogStatsModel.prototype, "day", void 0);
__decorate([
    (0, graphql_1.Field)(() => LogStatRow),
    __metadata("design:type", LogStatRow)
], LogStatsModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LogStatRow]),
    __metadata("design:type", Array)
], LogStatsModel.prototype, "sections", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LogStatRow]),
    __metadata("design:type", Array)
], LogStatsModel.prototype, "operations", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LogStatRow]),
    __metadata("design:type", Array)
], LogStatsModel.prototype, "routes", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogStatsModel.prototype, "errors", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogStatsModel.prototype, "warnings", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LogStatsModel.prototype, "infos", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LogSectionCount]),
    __metadata("design:type", Array)
], LogStatsModel.prototype, "sectionCounts", void 0);
exports.LogStatsModel = LogStatsModel = __decorate([
    (0, graphql_1.ObjectType)()
], LogStatsModel);
//# sourceMappingURL=log.models.js.map
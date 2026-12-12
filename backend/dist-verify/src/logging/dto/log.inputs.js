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
exports.RecordClientErrorInput = exports.ClearAppLogsInput = exports.AppLogFilterInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const app_log_1 = require("../app-log");
const log_sections_1 = require("../log-sections");
const DAY = /^\d{4}-\d{2}-\d{2}$/;
let AppLogFilterInput = class AppLogFilterInput {
    day;
    hour;
    sections;
    levels;
    search;
    traceId;
    code;
    offset;
    limit;
};
exports.AppLogFilterInput = AppLogFilterInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(DAY, { message: 'day must be YYYY-MM-DD' }),
    __metadata("design:type", String)
], AppLogFilterInput.prototype, "day", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(23),
    __metadata("design:type", Number)
], AppLogFilterInput.prototype, "hour", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsIn)(log_sections_1.LOG_SECTION_IDS, { each: true }),
    __metadata("design:type", Array)
], AppLogFilterInput.prototype, "sections", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsIn)(app_log_1.LOG_LEVELS, { each: true }),
    __metadata("design:type", Array)
], AppLogFilterInput.prototype, "levels", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], AppLogFilterInput.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], AppLogFilterInput.prototype, "traceId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], AppLogFilterInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], AppLogFilterInput.prototype, "offset", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(500),
    __metadata("design:type", Number)
], AppLogFilterInput.prototype, "limit", void 0);
exports.AppLogFilterInput = AppLogFilterInput = __decorate([
    (0, graphql_1.InputType)()
], AppLogFilterInput);
let ClearAppLogsInput = class ClearAppLogsInput {
    section;
    day;
    resetStats;
};
exports.ClearAppLogsInput = ClearAppLogsInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(log_sections_1.LOG_SECTION_IDS),
    __metadata("design:type", String)
], ClearAppLogsInput.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(DAY, { message: 'day must be YYYY-MM-DD' }),
    __metadata("design:type", String)
], ClearAppLogsInput.prototype, "day", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ClearAppLogsInput.prototype, "resetStats", void 0);
exports.ClearAppLogsInput = ClearAppLogsInput = __decorate([
    (0, graphql_1.InputType)()
], ClearAppLogsInput);
let RecordClientErrorInput = class RecordClientErrorInput {
    code;
    message;
    route;
    source;
    traceId;
    stack;
    level;
};
exports.RecordClientErrorInput = RecordClientErrorInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], RecordClientErrorInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], RecordClientErrorInput.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], RecordClientErrorInput.prototype, "route", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], RecordClientErrorInput.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], RecordClientErrorInput.prototype, "traceId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(300, { each: true }),
    __metadata("design:type", Array)
], RecordClientErrorInput.prototype, "stack", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['error', 'warn']),
    __metadata("design:type", String)
], RecordClientErrorInput.prototype, "level", void 0);
exports.RecordClientErrorInput = RecordClientErrorInput = __decorate([
    (0, graphql_1.InputType)()
], RecordClientErrorInput);
//# sourceMappingURL=log.inputs.js.map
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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PerfResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const runtime_flags_1 = require("../common/runtime-flags");
const perf_inputs_1 = require("./dto/perf.inputs");
const perf_models_1 = require("./perf.models");
const perf_log_1 = require("./perf-log");
function toModel(entry) {
    return entry;
}
let PerfResolver = class PerfResolver {
    recordPageView(input) {
        if (!runtime_flags_1.runtimeFlags.perfLogMode)
            return false;
        perf_log_1.perfLog.write({
            t: new Date().toISOString(),
            type: 'pageview',
            navId: input.navId,
            page: input.page,
            navType: input.navType,
            durationMs: Math.round(input.durationMs * 10) / 10,
            ttfbMs: input.ttfbMs,
            fcpMs: input.fcpMs,
            lcpMs: input.lcpMs,
            domReadyMs: input.domReadyMs,
        });
        return true;
    }
    async clearPerfLogs() {
        return perf_log_1.perfLog.purgeAll();
    }
    async perfLogDays() {
        return perf_log_1.perfLog.listDays();
    }
    async perfLogHours(day) {
        return perf_log_1.perfLog.listHours(day);
    }
    async perfLogEntries(input) {
        const { entries, total } = await perf_log_1.perfLog.readEntries({
            day: input.day,
            hour: input.hour !== undefined ? String(input.hour) : undefined,
            type: input.type,
            route: input.route,
            navId: input.navId,
            minMs: input.minMs,
            offset: input.offset ?? 0,
            limit: input.limit ?? 100,
        });
        return { entries: entries.map(toModel), total };
    }
};
exports.PerfResolver = PerfResolver;
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [perf_inputs_1.RecordPageViewInput]),
    __metadata("design:returntype", Boolean)
], PerfResolver.prototype, "recordPageView", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PerfResolver.prototype, "clearPerfLogs", null);
__decorate([
    (0, graphql_1.Query)(() => [String]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PerfResolver.prototype, "perfLogDays", null);
__decorate([
    (0, graphql_1.Query)(() => [String]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __param(0, (0, graphql_1.Args)('day')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PerfResolver.prototype, "perfLogHours", null);
__decorate([
    (0, graphql_1.Query)(() => perf_models_1.PerfLogPage),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [perf_inputs_1.PerfLogFilterInput]),
    __metadata("design:returntype", Promise)
], PerfResolver.prototype, "perfLogEntries", null);
exports.PerfResolver = PerfResolver = __decorate([
    (0, graphql_1.Resolver)()
], PerfResolver);
//# sourceMappingURL=perf.resolver.js.map
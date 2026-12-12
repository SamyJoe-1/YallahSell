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
exports.LogResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const app_log_1 = require("./app-log");
const log_context_1 = require("./log-context");
const log_inputs_1 = require("./dto/log.inputs");
const log_models_1 = require("./log.models");
const log_service_1 = require("./log.service");
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const MAX_TRACKED_IPS = 10_000;
const ipHits = new Map();
function allowReport(ip) {
    const now = Date.now();
    const hit = ipHits.get(ip);
    if (!hit || now >= hit.resetAt) {
        if (ipHits.size >= MAX_TRACKED_IPS) {
            for (const [k, v] of ipHits)
                if (now >= v.resetAt)
                    ipHits.delete(k);
            if (ipHits.size >= MAX_TRACKED_IPS)
                ipHits.clear();
        }
        ipHits.set(ip, { n: 1, resetAt: now + WINDOW_MS });
        return true;
    }
    if (hit.n >= MAX_PER_WINDOW)
        return false;
    hit.n++;
    return true;
}
function toModel(entry) {
    const { context, ...rest } = entry;
    return {
        ...rest,
        contextJson: context ? JSON.stringify(context) : undefined,
    };
}
let LogResolver = class LogResolver {
    logs;
    constructor(logs) {
        this.logs = logs;
    }
    recordClientError(input, ctx) {
        const traceId = input.traceId ?? log_context_1.logContext.traceId();
        const ip = ctx.req?.ip ?? 'unknown';
        if (!allowReport(ip))
            return traceId;
        app_log_1.appLog.write({
            t: new Date().toISOString(),
            level: input.level ?? 'error',
            section: 'frontend',
            code: input.code,
            message: input.message,
            traceId,
            route: input.route,
            origin: 'client',
            context: {
                source: input.source,
                userAgent: ctx.req?.headers['user-agent']?.slice(0, 200),
            },
            stack: input.stack,
        });
        return traceId;
    }
    appLogSections() {
        return this.logs.listSections();
    }
    appLogDays(section) {
        return this.logs.listDays(section);
    }
    appLogHours(day, section) {
        return this.logs.listHours(day, section);
    }
    async appLogEntries(input) {
        await app_log_1.appLog.flushNow();
        const { entries, total } = await app_log_1.appLog.readEntries({
            day: input.day,
            hour: input.hour !== undefined ? String(input.hour) : undefined,
            sections: input.sections,
            levels: input.levels,
            search: input.search,
            traceId: input.traceId,
            code: input.code,
            offset: input.offset ?? 0,
            limit: input.limit ?? 100,
        });
        return { entries: entries.map(toModel), total };
    }
    appLogStats(day) {
        return this.logs.stats(day);
    }
    clearAppLogs(input) {
        return this.logs.clear(input);
    }
};
exports.LogResolver = LogResolver;
__decorate([
    (0, graphql_1.Mutation)(() => String),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [log_inputs_1.RecordClientErrorInput, Object]),
    __metadata("design:returntype", String)
], LogResolver.prototype, "recordClientError", null);
__decorate([
    (0, graphql_1.Query)(() => [log_models_1.LogSectionModel]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], LogResolver.prototype, "appLogSections", null);
__decorate([
    (0, graphql_1.Query)(() => [String]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __param(0, (0, graphql_1.Args)('section', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], LogResolver.prototype, "appLogDays", null);
__decorate([
    (0, graphql_1.Query)(() => [String]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __param(0, (0, graphql_1.Args)('day')),
    __param(1, (0, graphql_1.Args)('section', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], LogResolver.prototype, "appLogHours", null);
__decorate([
    (0, graphql_1.Query)(() => log_models_1.AppLogPage),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [log_inputs_1.AppLogFilterInput]),
    __metadata("design:returntype", Promise)
], LogResolver.prototype, "appLogEntries", null);
__decorate([
    (0, graphql_1.Query)(() => log_models_1.LogStatsModel),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.view'),
    __param(0, (0, graphql_1.Args)('day')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], LogResolver.prototype, "appLogStats", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('logs.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [log_inputs_1.ClearAppLogsInput]),
    __metadata("design:returntype", Promise)
], LogResolver.prototype, "clearAppLogs", null);
exports.LogResolver = LogResolver = __decorate([
    (0, graphql_1.Resolver)(),
    __metadata("design:paramtypes", [log_service_1.LogService])
], LogResolver);
//# sourceMappingURL=log.resolver.js.map
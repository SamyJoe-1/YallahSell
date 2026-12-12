"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppLoggerService = void 0;
const common_1 = require("@nestjs/common");
const app_log_1 = require("./app-log");
const log_context_1 = require("./log-context");
const log_sections_1 = require("./log-sections");
let AppLoggerService = class AppLoggerService {
    console = new common_1.Logger('App');
    error(code, message, meta = {}) {
        this.emit('error', code, message, meta);
        this.console.error(`[${code}] ${message}`);
    }
    warn(code, message, meta = {}) {
        this.emit('warn', code, message, meta);
    }
    info(code, message, meta = {}) {
        this.emit('info', code, message, meta);
    }
    emit(level, code, message, meta) {
        const ctx = log_context_1.logContext.get();
        const entry = {
            t: new Date().toISOString(),
            level,
            section: (0, log_sections_1.resolveSection)({
                section: meta.section ?? ctx?.section,
                op: ctx?.op,
                route: ctx?.route,
            }),
            code,
            message,
            traceId: ctx?.traceId,
            op: ctx?.op,
            route: ctx?.route,
            userId: ctx?.userId,
            ms: meta.ms,
            origin: 'server',
            context: meta.context,
            stack: level === 'error' && meta.error instanceof Error
                ? meta.error.stack?.split('\n').map((l) => l.trim())
                : undefined,
        };
        app_log_1.appLog.write(entry);
    }
};
exports.AppLoggerService = AppLoggerService;
exports.AppLoggerService = AppLoggerService = __decorate([
    (0, common_1.Injectable)()
], AppLoggerService);
//# sourceMappingURL=app-logger.service.js.map
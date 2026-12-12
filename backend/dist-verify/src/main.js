"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const webhook_shield_1 = require("./integrations/webhook.shield");
const express_1 = __importDefault(require("express"));
const node_path_1 = __importDefault(require("node:path"));
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const app_module_1 = require("./app.module");
const runtime_flags_1 = require("./common/runtime-flags");
const app_exception_filter_1 = require("./common/errors/app-exception.filter");
const perf_log_1 = require("./perf/perf-log");
const app_log_1 = require("./logging/app-log");
const log_context_1 = require("./logging/log-context");
const zoned_time_1 = require("./common/datetime/zoned-time");
const log_stats_1 = require("./logging/log-stats");
function installProcessGuards() {
    process.on('unhandledRejection', (reason) => {
        app_log_1.appLog.write({
            t: new Date().toISOString(),
            level: 'error',
            section: 'infra',
            code: 'UNHANDLED_REJECTION',
            message: reason instanceof Error ? reason.message : String(reason),
            origin: 'server',
            stack: reason instanceof Error
                ? reason.stack?.split('\n').map((l) => l.trim())
                : undefined,
        });
        void app_log_1.appLog.flushNow();
    });
    process.on('uncaughtException', (err) => {
        app_log_1.appLog.write({
            t: new Date().toISOString(),
            level: 'error',
            section: 'infra',
            code: 'UNCAUGHT_EXCEPTION',
            message: err.message,
            origin: 'server',
            stack: err.stack?.split('\n').map((l) => l.trim()),
        });
        void app_log_1.appLog.flushNow();
        common_1.Logger.error(`Uncaught exception — exiting: ${err.message}`, 'Bootstrap');
        setTimeout(() => process.exit(1), 200).unref();
    });
}
BigInt.prototype.toJSON = function () {
    return this.toString();
};
async function bootstrap() {
    installProcessGuards();
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    app.set('trust proxy', 1);
    app.use((_req, res, next) => {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Frame-Options', 'DENY');
        next();
    });
    app.use('/webhook', app.get(webhook_shield_1.WebhookShield).middleware);
    app.use('/webhook', express_1.default.raw({ type: '*/*', limit: '1mb' }));
    app.use('/integrations/shopify-app/compliance', express_1.default.raw({ type: '*/*', limit: '1mb' }));
    app.use('/orders/import/parse', express_1.default.raw({ type: '*/*', limit: '25mb' }));
    app.use('/clients/import/parse', express_1.default.raw({ type: '*/*', limit: '25mb' }));
    app.use('/products/bulk/parse', express_1.default.raw({ type: '*/*', limit: '25mb' }));
    app.use('/blog-api/e', express_1.default.text({ type: '*/*', limit: '4kb' }));
    app.useBodyParser('json', { limit: '12mb' });
    app.useBodyParser('urlencoded', { limit: '12mb', extended: true });
    app.use('/uploads', express_1.default.static(node_path_1.default.join(process.cwd(), 'storage', 'uploads'), {
        index: false,
        dotfiles: 'deny',
        maxAge: '365d',
        immutable: true,
        setHeaders: (res) => {
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
        },
    }));
    const config = app.get(config_1.ConfigService);
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
    }));
    app.useGlobalFilters(new app_exception_filter_1.AppExceptionFilter());
    app.enableCors({
        origin: config.get('frontendOrigins') ?? [
            'http://localhost:3000',
            'http://localhost:3001',
        ],
        credentials: true,
    });
    app.use('/graphql', (req, _res, next) => {
        const rawPage = req?.headers?.['x-cs-page'];
        const route = typeof rawPage === 'string' ? rawPage.slice(0, 300) : undefined;
        const rawTz = req?.headers?.['x-cs-tz'];
        const tz = (0, zoned_time_1.isValidTimeZone)(rawTz) ? rawTz : undefined;
        log_context_1.logContext.run({ route, tz }, () => {
            if (runtime_flags_1.runtimeFlags.perfLogMode)
                perf_log_1.perfContext.run(next);
            else
                next();
        });
    });
    app.enableShutdownHooks();
    const drain = () => {
        void perf_log_1.perfLog.flushNow();
        void app_log_1.appLog.flushNow();
        void log_stats_1.logStats.flushNow();
    };
    process.on('beforeExit', drain);
    process.on('SIGTERM', drain);
    process.on('SIGINT', drain);
    const port = config.get('port') ?? 4000;
    await app.listen(port, '0.0.0.0');
    common_1.Logger.log(`🚀 YallahSell API ready at http://localhost:${port}/graphql`, 'Bootstrap');
}
bootstrap().catch((err) => {
    const error = err instanceof Error ? err : new Error(String(err));
    app_log_1.appLog.write({
        t: new Date().toISOString(),
        level: 'error',
        section: 'infra',
        code: 'BOOT_FAILED',
        message: error.message,
        origin: 'server',
        stack: error.stack?.split('\n').map((l) => l.trim()),
    });
    common_1.Logger.error(`Boot failed — exiting: ${error.message}`, 'Bootstrap');
    void app_log_1.appLog.flushNow().finally(() => process.exit(1));
});
//# sourceMappingURL=main.js.map
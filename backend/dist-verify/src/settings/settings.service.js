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
var SettingsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettingsService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const runtime_flags_1 = require("../common/runtime-flags");
const settings_keys_1 = require("./settings.keys");
let SettingsService = class SettingsService {
    static { SettingsService_1 = this; }
    prisma;
    logger = new common_1.Logger(SettingsService_1.name);
    pollTimer;
    static POLL_MS = 30_000;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async onModuleInit() {
        await this.ensureDefaults();
        await this.reload();
        this.pollTimer = setInterval(() => {
            void this.reload().catch((e) => this.logger.warn(`Settings re-sync failed: ${e.message}`));
        }, SettingsService_1.POLL_MS);
        this.pollTimer.unref();
    }
    onModuleDestroy() {
        if (this.pollTimer)
            clearInterval(this.pollTimer);
    }
    async ensureDefaults() {
        for (const key of settings_keys_1.SETTING_KEYS) {
            const def = settings_keys_1.SETTING_DEFAULTS[key];
            await this.prisma.appSetting.upsert({
                where: { key },
                update: {},
                create: { key, value: def.value, description: def.description },
            });
        }
    }
    async reload() {
        const rows = await this.prisma.appSetting.findMany({
            where: { key: { in: settings_keys_1.SETTING_KEYS } },
            select: { key: true, value: true },
        });
        for (const row of rows) {
            const on = row.value === true;
            if (row.key === 'debug_mode')
                runtime_flags_1.runtimeFlags.debugMode = on;
            if (row.key === 'diagnostics_mode')
                runtime_flags_1.runtimeFlags.diagnosticsMode = on;
            if (row.key === 'perf_log_mode')
                runtime_flags_1.runtimeFlags.perfLogMode = on;
        }
    }
    async list() {
        return this.prisma.appSetting.findMany({
            where: { key: { in: settings_keys_1.SETTING_KEYS } },
            orderBy: { key: 'asc' },
        });
    }
    async update(key, value, updatedById) {
        const row = await this.prisma.appSetting.upsert({
            where: { key },
            update: { value, updatedById },
            create: {
                key,
                value,
                updatedById,
                description: settings_keys_1.SETTING_DEFAULTS[key].description,
            },
        });
        await this.reload();
        this.logger.log(`Setting "${key}" set to ${value} by user ${updatedById}`);
        return row;
    }
};
exports.SettingsService = SettingsService;
exports.SettingsService = SettingsService = SettingsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], SettingsService);
//# sourceMappingURL=settings.service.js.map
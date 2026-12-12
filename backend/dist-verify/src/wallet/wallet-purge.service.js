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
var WalletPurgeService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WalletPurgeService = void 0;
const common_1 = require("@nestjs/common");
const wallet_write_service_1 = require("./wallet-write.service");
let WalletPurgeService = class WalletPurgeService {
    static { WalletPurgeService_1 = this; }
    write;
    logger = new common_1.Logger(WalletPurgeService_1.name);
    static SWEEP_MS = 86_400_000;
    static RETAIN_DAYS = 30;
    timer;
    constructor(write) {
        this.write = write;
    }
    onModuleInit() {
        this.logger.log('wallet_txn 30-day sweep is DISABLED (owner instruction) — rows are kept.');
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async sweep(reason) {
        try {
            const removed = await this.write.purgeExpired(WalletPurgeService_1.RETAIN_DAYS);
            if (removed > 0) {
                this.logger.log(`Swept ${removed} wallet_txn row(s) older than ${WalletPurgeService_1.RETAIN_DAYS}d (${reason}).`);
            }
        }
        catch (err) {
            this.logger.error(`wallet_txn sweep failed (${reason}): ${err.message}`);
        }
    }
};
exports.WalletPurgeService = WalletPurgeService;
exports.WalletPurgeService = WalletPurgeService = WalletPurgeService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [wallet_write_service_1.WalletWriteService])
], WalletPurgeService);
//# sourceMappingURL=wallet-purge.service.js.map
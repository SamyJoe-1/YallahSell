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
var QsWebhookController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsWebhookController = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const qs_webhook_service_1 = require("./qs-webhook.service");
let QsWebhookController = class QsWebhookController {
    static { QsWebhookController_1 = this; }
    webhooks;
    cache;
    static logger = new common_1.Logger(QsWebhookController_1.name);
    static LIMIT_PER_MIN = 600;
    constructor(webhooks, cache) {
        this.webhooks = webhooks;
        this.cache = cache;
    }
    async receive(token, req) {
        const n = await this.cache.incrWindow('qs:webhook:rate', 60);
        if (n > QsWebhookController_1.LIMIT_PER_MIN) {
            QsWebhookController_1.logger.warn('QS webhook rate limit hit');
            return { status: 'rate_limited' };
        }
        if (!(await this.webhooks.verify(token))) {
            QsWebhookController_1.logger.warn('QS webhook rejected: bad token');
            return { status: 'rejected' };
        }
        const raw = Buffer.isBuffer(req.body)
            ? req.body.toString('utf8')
            : typeof req.body === 'string'
                ? req.body
                : JSON.stringify(req.body ?? null);
        let body = null;
        try {
            body = raw ? JSON.parse(raw) : null;
        }
        catch {
            await this.webhooks.logCall('invalid JSON', raw, false, 'invalid JSON');
            return { status: 'ignored' };
        }
        const awb = (0, qs_webhook_service_1.extractAwb)(body);
        const reference = (0, qs_webhook_service_1.extractReference)(body);
        const summary = `awb=${awb ?? '?'} ref=${reference ?? '-'} ${(0, qs_webhook_service_1.extractEvent)(body)}`;
        if (!awb) {
            await this.webhooks.logCall(summary, raw, false, 'no AWB found in payload');
            return { status: 'ignored' };
        }
        if (!(await this.webhooks.knows(awb, reference))) {
            await this.webhooks.logCall(summary, raw, false, 'AWB not found in our shipments');
            return { status: 'unknown_awb' };
        }
        await this.webhooks.logCall(summary, raw, true, null);
        void this.webhooks.handle(awb, reference);
        return { status: 'accepted' };
    }
};
exports.QsWebhookController = QsWebhookController;
__decorate([
    (0, common_1.Post)(),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Headers)(qs_webhook_service_1.QS_WEBHOOK_HEADER)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], QsWebhookController.prototype, "receive", null);
exports.QsWebhookController = QsWebhookController = QsWebhookController_1 = __decorate([
    (0, common_1.Controller)('webhook/qs'),
    __metadata("design:paramtypes", [qs_webhook_service_1.QsWebhookService,
        cache_service_1.CacheService])
], QsWebhookController);
//# sourceMappingURL=qs-webhook.controller.js.map
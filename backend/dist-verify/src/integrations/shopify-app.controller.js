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
var ShopifyAppController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ShopifyAppController = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const shopify_app_service_1 = require("./shopify-app.service");
let ShopifyAppController = class ShopifyAppController {
    static { ShopifyAppController_1 = this; }
    shopify;
    config;
    static logger = new common_1.Logger(ShopifyAppController_1.name);
    constructor(shopify, config) {
        this.shopify = shopify;
        this.config = config;
    }
    origin() {
        return this.config.get('frontendOrigins')?.[0] ?? '';
    }
    async install(res, shop) {
        try {
            const url = await this.shopify.installUrl(shop);
            res.redirect(url ?? `${this.origin()}/shopify/connect?status=error`);
        }
        catch (e) {
            ShopifyAppController_1.logger.warn(`install failed: ${e instanceof Error ? e.message : String(e)}`);
            res.redirect(`${this.origin()}/shopify/connect?status=error`);
        }
    }
    async callback(req, res) {
        const origin = this.origin();
        const rawQuery = req.originalUrl.split('?')[1] ?? '';
        if (typeof req.query.error === 'string' || !rawQuery) {
            return res.redirect(`${origin}/shopify/connect?status=denied`);
        }
        try {
            const grant = await this.shopify.handleCallback(rawQuery, req.query);
            res.redirect(`${origin}/shopify/connect?g=${encodeURIComponent(grant)}`);
        }
        catch (e) {
            ShopifyAppController_1.logger.warn(`callback failed: ${e instanceof Error ? e.message : String(e)}`);
            res.redirect(`${origin}/shopify/connect?status=error`);
        }
    }
    async compliance(req, res) {
        const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? ''));
        if (!this.shopify.verifyWebhookHmac(req.get('X-Shopify-Hmac-Sha256'), raw)) {
            res.status(401).json({ status: 'unauthorized' });
            return;
        }
        await this.shopify.handleCompliance(req.get('X-Shopify-Topic') ?? undefined, raw);
        res.status(200).json({ status: 'ok' });
    }
};
exports.ShopifyAppController = ShopifyAppController;
__decorate([
    (0, common_1.Get)('install'),
    __param(0, (0, common_1.Res)()),
    __param(1, (0, common_1.Query)('shop')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], ShopifyAppController.prototype, "install", null);
__decorate([
    (0, common_1.Get)('callback'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ShopifyAppController.prototype, "callback", null);
__decorate([
    (0, common_1.Post)('compliance'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ShopifyAppController.prototype, "compliance", null);
exports.ShopifyAppController = ShopifyAppController = ShopifyAppController_1 = __decorate([
    (0, common_1.Controller)('integrations/shopify-app'),
    __metadata("design:paramtypes", [shopify_app_service_1.ShopifyAppService,
        config_1.ConfigService])
], ShopifyAppController);
//# sourceMappingURL=shopify-app.controller.js.map
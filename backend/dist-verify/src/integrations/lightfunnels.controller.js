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
var LightfunnelsController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LightfunnelsController = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const lightfunnels_service_1 = require("./lightfunnels.service");
let LightfunnelsController = class LightfunnelsController {
    static { LightfunnelsController_1 = this; }
    lightfunnels;
    config;
    static logger = new common_1.Logger(LightfunnelsController_1.name);
    constructor(lightfunnels, config) {
        this.lightfunnels = lightfunnels;
        this.config = config;
    }
    install(res) {
        const clientId = process.env.LIGHTFUNNELS_CLIENT_ID?.trim();
        const redirectUri = process.env.LIGHTFUNNELS_REDIRECT_URI?.trim();
        if (!clientId || !redirectUri) {
            const origin = this.config.get('frontendOrigins')?.[0] ?? '';
            return res.redirect(`${origin}/lightfunnels/connect?status=error`);
        }
        const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, scope: 'orders' });
        res.redirect(`https://app.lightfunnels.com/admin/oauth?${query}`);
    }
    async callback(res, code, error) {
        const origin = this.config.get('frontendOrigins')?.[0] ?? '';
        const fail = (status) => res.redirect(`${origin}/lightfunnels/connect?status=${status}`);
        if (error || !code)
            return fail('denied');
        try {
            const grant = await this.lightfunnels.handleCallback(code);
            res.redirect(`${origin}/lightfunnels/connect?g=${encodeURIComponent(grant)}`);
        }
        catch (e) {
            LightfunnelsController_1.logger.warn(`callback failed: ${e instanceof Error ? e.message : String(e)}`);
            fail('error');
        }
    }
};
exports.LightfunnelsController = LightfunnelsController;
__decorate([
    (0, common_1.Get)('install'),
    __param(0, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], LightfunnelsController.prototype, "install", null);
__decorate([
    (0, common_1.Get)('callback'),
    __param(0, (0, common_1.Res)()),
    __param(1, (0, common_1.Query)('code')),
    __param(2, (0, common_1.Query)('error')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], LightfunnelsController.prototype, "callback", null);
exports.LightfunnelsController = LightfunnelsController = LightfunnelsController_1 = __decorate([
    (0, common_1.Controller)('integrations/lightfunnels'),
    __metadata("design:paramtypes", [lightfunnels_service_1.LightfunnelsService,
        config_1.ConfigService])
], LightfunnelsController);
//# sourceMappingURL=lightfunnels.controller.js.map
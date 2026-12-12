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
var GoogleOAuthController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleOAuthController = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const google_oauth_service_1 = require("./google-oauth.service");
let GoogleOAuthController = class GoogleOAuthController {
    static { GoogleOAuthController_1 = this; }
    oauth;
    config;
    static logger = new common_1.Logger(GoogleOAuthController_1.name);
    constructor(oauth, config) {
        this.oauth = oauth;
        this.config = config;
    }
    async callback(res, code, state, error) {
        const origin = this.config.get('frontendOrigins')?.[0] ?? '';
        const fallbackReturn = '/integrations';
        const send = (status, returnTo, extra = '') => {
            const q = new URLSearchParams({ status, returnTo });
            res.redirect(`${origin}/google-linked?${q.toString()}${extra}`);
        };
        if (error)
            return send('denied', fallbackReturn);
        if (!code || !state)
            return send('error', fallbackReturn);
        try {
            const { email, accountId, returnTo } = await this.oauth.handleCallback(code, state);
            return send('connected', returnTo || fallbackReturn, `&account=${encodeURIComponent(accountId)}&email=${encodeURIComponent(email)}`);
        }
        catch (e) {
            GoogleOAuthController_1.logger.warn(`callback failed: ${e instanceof Error ? e.message : String(e)}`);
            return send('error', fallbackReturn);
        }
    }
};
exports.GoogleOAuthController = GoogleOAuthController;
__decorate([
    (0, common_1.Get)('callback'),
    __param(0, (0, common_1.Res)()),
    __param(1, (0, common_1.Query)('code')),
    __param(2, (0, common_1.Query)('state')),
    __param(3, (0, common_1.Query)('error')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String]),
    __metadata("design:returntype", Promise)
], GoogleOAuthController.prototype, "callback", null);
exports.GoogleOAuthController = GoogleOAuthController = GoogleOAuthController_1 = __decorate([
    (0, common_1.Controller)('integrations/google'),
    __metadata("design:paramtypes", [google_oauth_service_1.GoogleOAuthService,
        config_1.ConfigService])
], GoogleOAuthController);
//# sourceMappingURL=google-oauth.controller.js.map
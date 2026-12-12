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
exports.CustomPlatformPayloadController = void 0;
const common_1 = require("@nestjs/common");
const http_auth_guard_1 = require("../auth/guards/http-auth.guard");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const custom_platform_service_1 = require("./custom-platform.service");
let CustomPlatformPayloadController = class CustomPlatformPayloadController {
    platforms;
    authz;
    constructor(platforms, authz) {
        this.platforms = platforms;
        this.authz = authz;
    }
    async download(id, req, res) {
        const staff = await this.authz.hasAny(req.user.id, ['custom-platform.access']);
        const p = await this.platforms.payloadOf(id);
        if (!staff) {
            const mine = p !== null &&
                (await this.authz.hasAny(req.user.id, ['api-manager.view'])) &&
                (await this.platforms.ownerOfFeed(p.feedId)) === BigInt(req.user.id);
            if (!mine)
                throw app_exception_1.AppException.notFound('No payload was kept for this run.');
        }
        if (!p)
            throw app_exception_1.AppException.notFound('No payload was kept for this run.');
        const stamp = new Date(p.createdAt).toISOString().replace(/[:.]/g, '-');
        const buf = Buffer.from(p.body, 'utf8');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="payload-feed${p.feedId}-run${id}-${stamp}.json"`);
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'no-store');
        res.end(buf);
    }
};
exports.CustomPlatformPayloadController = CustomPlatformPayloadController;
__decorate([
    (0, common_1.Get)(':id/payload'),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], CustomPlatformPayloadController.prototype, "download", null);
exports.CustomPlatformPayloadController = CustomPlatformPayloadController = __decorate([
    (0, common_1.Controller)('custom-platform/runs'),
    (0, common_1.UseGuards)(http_auth_guard_1.HttpAuthGuard),
    __metadata("design:paramtypes", [custom_platform_service_1.CustomPlatformService,
        authz_service_1.AuthzService])
], CustomPlatformPayloadController);
//# sourceMappingURL=custom-platform.payload.controller.js.map
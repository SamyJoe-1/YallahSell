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
exports.LegacyLinkController = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const legacy_link_service_1 = require("./legacy-link.service");
let LegacyLinkController = class LegacyLinkController {
    legacyLink;
    config;
    constructor(legacyLink, config) {
        this.legacyLink = legacyLink;
        this.config = config;
    }
    assertSecret(provided) {
        const expected = this.config.get('legacyLink.secret') ?? '';
        const a = Buffer.from(provided ?? '');
        const b = Buffer.from(expected);
        if (!expected ||
            a.length !== b.length ||
            !(0, node_crypto_1.timingSafeEqual)(a, b)) {
            throw new common_1.ForbiddenException('Invalid internal secret');
        }
    }
    async verify(secret, token) {
        this.assertSecret(secret);
        if (!token)
            throw new common_1.BadRequestException('token is required');
        const payload = await this.legacyLink.consume(token);
        if (!payload)
            throw new common_1.ForbiddenException('Invalid or expired token');
        return payload;
    }
};
exports.LegacyLinkController = LegacyLinkController;
__decorate([
    (0, common_1.Post)('verify'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Headers)('x-internal-secret')),
    __param(1, (0, common_1.Body)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], LegacyLinkController.prototype, "verify", null);
exports.LegacyLinkController = LegacyLinkController = __decorate([
    (0, common_1.Controller)('internal/legacy'),
    __metadata("design:paramtypes", [legacy_link_service_1.LegacyLinkService,
        config_1.ConfigService])
], LegacyLinkController);
//# sourceMappingURL=legacy-link.controller.js.map
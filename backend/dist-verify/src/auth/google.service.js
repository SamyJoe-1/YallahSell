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
var GoogleService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const google_auth_library_1 = require("google-auth-library");
const app_exception_1 = require("../common/errors/app.exception");
const error_codes_1 = require("../common/errors/error-codes");
let GoogleService = GoogleService_1 = class GoogleService {
    config;
    logger = new common_1.Logger(GoogleService_1.name);
    client;
    constructor(config) {
        this.config = config;
    }
    async verify(idToken) {
        const clientId = this.config.get('google.clientId');
        const env = this.config.get('nodeEnv') ?? 'development';
        const unverifiedAllowed = env === 'development' || env === 'test';
        if (!clientId) {
            if (!unverifiedAllowed) {
                throw new app_exception_1.AppException(error_codes_1.ErrorCode.INTERNAL, 'Google sign-in is not configured.');
            }
            this.logger.warn('GOOGLE_CLIENT_ID not set — decoding ID token WITHOUT verification (dev only).');
            return this.decodeUnverified(idToken);
        }
        this.client ??= new google_auth_library_1.OAuth2Client(clientId);
        let payload;
        try {
            const ticket = await this.client.verifyIdToken({
                idToken,
                audience: clientId,
            });
            payload = ticket.getPayload();
        }
        catch {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.VALIDATION_ERROR, 'Invalid Google token.');
        }
        if (!payload?.sub || !payload.email) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.VALIDATION_ERROR, 'Invalid Google token.');
        }
        const [gn, ...rest] = (payload.name ?? '').split(' ');
        return {
            providerUserId: payload.sub,
            email: payload.email,
            firstName: payload.given_name ?? gn ?? '',
            lastName: payload.family_name ?? rest.join(' ') ?? '',
            emailVerified: payload.email_verified ?? true,
        };
    }
    decodeUnverified(idToken) {
        try {
            const [, payload] = idToken.split('.');
            const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
            const [gn, ...rest] = (json.name ?? '').split(' ');
            return {
                providerUserId: json.sub,
                email: json.email,
                firstName: json.given_name ?? gn ?? '',
                lastName: json.family_name ?? rest.join(' ') ?? '',
                emailVerified: json.email_verified ?? true,
            };
        }
        catch {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.VALIDATION_ERROR, 'Invalid Google token.');
        }
    }
};
exports.GoogleService = GoogleService;
exports.GoogleService = GoogleService = GoogleService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], GoogleService);
//# sourceMappingURL=google.service.js.map
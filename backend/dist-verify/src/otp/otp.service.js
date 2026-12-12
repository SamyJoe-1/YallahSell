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
Object.defineProperty(exports, "__esModule", { value: true });
exports.OtpService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const mail_service_1 = require("../mail/mail.service");
const app_exception_1 = require("../common/errors/app.exception");
const error_codes_1 = require("../common/errors/error-codes");
const RESEND_COOLDOWN_MS = 30_000;
const MAX_ATTEMPTS = 5;
let OtpService = class OtpService {
    prisma;
    mail;
    config;
    constructor(prisma, mail, config) {
        this.prisma = prisma;
        this.mail = mail;
        this.config = config;
    }
    hash(code, target) {
        return (0, node_crypto_1.createHash)('sha256').update(`${code}:${target}`).digest('hex');
    }
    generateCode(length) {
        let code = '';
        for (let i = 0; i < length; i++)
            code += (0, node_crypto_1.randomInt)(0, 10).toString();
        return code;
    }
    async issue(target, purpose, userId) {
        const recent = await this.prisma.otpCode.findFirst({
            where: { target, purpose, consumedAt: null },
            orderBy: { createdAt: 'desc' },
        });
        if (recent &&
            Date.now() - recent.createdAt.getTime() < RESEND_COOLDOWN_MS) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.OTP_THROTTLED, 'Please wait a moment before requesting another code.');
        }
        const length = this.config.get('otp.length') ?? 6;
        const ttl = this.config.get('otp.ttlSeconds') ?? 300;
        const code = this.generateCode(length);
        await this.prisma.otpCode.create({
            data: {
                userId: userId ?? null,
                target,
                purpose,
                codeHash: this.hash(code, target),
                expiresAt: new Date(Date.now() + ttl * 1000),
            },
        });
        await this.mail.sendOtp(target, code, purpose);
    }
    async verify(target, purpose, code) {
        const otp = await this.prisma.otpCode.findFirst({
            where: { target, purpose, consumedAt: null },
            orderBy: { createdAt: 'desc' },
        });
        if (!otp) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.OTP_INVALID, 'No active code. Please request a new one.');
        }
        if (otp.expiresAt.getTime() < Date.now()) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.OTP_EXPIRED, 'This code has expired. Please request a new one.');
        }
        if (otp.attempts >= MAX_ATTEMPTS) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.OTP_THROTTLED, 'Too many attempts. Please request a new code.');
        }
        if (otp.codeHash !== this.hash(code, target)) {
            await this.prisma.otpCode.update({
                where: { id: otp.id },
                data: { attempts: { increment: 1 } },
            });
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.OTP_INVALID, 'Incorrect code.');
        }
        await this.prisma.otpCode.update({
            where: { id: otp.id },
            data: { consumedAt: new Date() },
        });
        return otp.userId;
    }
};
exports.OtpService = OtpService;
exports.OtpService = OtpService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        mail_service_1.MailService,
        config_1.ConfigService])
], OtpService);
//# sourceMappingURL=otp.service.js.map
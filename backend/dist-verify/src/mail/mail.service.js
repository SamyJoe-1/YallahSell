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
var MailService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MailService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const mail_transport_1 = require("./mail.transport");
const mail_templates_1 = require("./mail.templates");
let MailService = MailService_1 = class MailService {
    config;
    logger = new common_1.Logger(MailService_1.name);
    settings;
    enabled;
    transporter;
    constructor(config) {
        this.config = config;
        this.settings = {
            host: this.config.get('smtp.host') ?? '',
            port: this.config.get('smtp.port') ?? 465,
            user: this.config.get('smtp.user') ?? '',
            password: this.config.get('smtp.password') ?? '',
            from: (0, mail_transport_1.resolveFrom)(this.config.get('smtp.from'), this.config.get('smtp.user') ?? ''),
        };
        this.enabled = !!this.settings.host;
        if (!this.enabled) {
            this.logger.warn('SMTP_HOST not set — mail runs in dev log mode (nothing is delivered).');
        }
    }
    tx() {
        if (!this.transporter)
            this.transporter = (0, mail_transport_1.buildTransport)(this.settings);
        return this.transporter;
    }
    async verifyConnection() {
        if (!this.enabled)
            throw new Error('SMTP is not configured (SMTP_HOST empty).');
        await this.tx().verify();
    }
    async send(msg) {
        if (!this.enabled) {
            this.logger.warn(`[DEV MAIL] to=${msg.to} | ${msg.subject}\n${msg.text}`);
            return;
        }
        try {
            const info = await this.tx().sendMail({
                from: this.settings.from,
                to: msg.to,
                subject: msg.subject,
                text: msg.text,
                html: msg.html,
            });
            this.logger.log(`Mail sent to ${msg.to} (${msg.subject}) id=${info.messageId}`);
        }
        catch (e) {
            this.logger.error(`Mail to ${msg.to} (${msg.subject}) FAILED: ${e instanceof Error ? e.message : String(e)}`);
            throw e;
        }
    }
    async sendOtp(to, code, purpose) {
        const { subject, text, html } = (0, mail_templates_1.otpEmail)(code, purpose);
        await this.send({ to, subject, text, html });
    }
    async sendAccessLinkUsed(to, actorName, ip) {
        const { subject, text, html } = (0, mail_templates_1.accessLinkEmail)(actorName, ip);
        await this.send({ to, subject, text, html });
    }
};
exports.MailService = MailService;
exports.MailService = MailService = MailService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], MailService);
//# sourceMappingURL=mail.service.js.map
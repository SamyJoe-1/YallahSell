"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.smtpFromEnv = smtpFromEnv;
exports.resolveFrom = resolveFrom;
exports.buildTransport = buildTransport;
const nodemailer_1 = __importDefault(require("nodemailer"));
function smtpFromEnv() {
    const user = process.env.SMTP_USER ?? '';
    return {
        host: process.env.SMTP_HOST ?? '',
        port: parseInt(process.env.SMTP_PORT ?? '465', 10),
        user,
        password: process.env.SMTP_PASSWORD ?? '',
        from: resolveFrom(process.env.SMTP_FROM, user),
    };
}
function resolveFrom(explicit, smtpUser) {
    const trimmed = explicit?.trim();
    if (trimmed)
        return trimmed;
    if (smtpUser) {
        return /</.test(smtpUser) ? smtpUser : `YallahSell <${smtpUser}>`;
    }
    return 'YallahSell <no-reply@yallahsell.com>';
}
function buildTransport(s) {
    const secure = s.port === 465;
    return nodemailer_1.default.createTransport({
        host: s.host,
        port: s.port,
        secure,
        requireTLS: !secure,
        auth: s.user ? { user: s.user, pass: s.password } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
    });
}
//# sourceMappingURL=mail.transport.js.map
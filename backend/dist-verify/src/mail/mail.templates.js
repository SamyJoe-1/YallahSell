"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAIL_TEMPLATES = void 0;
exports.otpEmail = otpEmail;
exports.accessLinkEmail = accessLinkEmail;
const email_layout_1 = require("./email-layout");
const PURPOSE_LABEL = {
    login_2fa: 'sign-in verification',
    email_verify: 'email verification',
    phone_verify: 'phone verification',
    password_reset: 'password reset',
};
function otpEmail(code, purpose) {
    const label = PURPOSE_LABEL[purpose] ?? 'verification';
    const { html, text } = (0, email_layout_1.renderEmail)({
        heading: 'Your verification code',
        intro: `Use this code to complete your ${label} on YallahSell. It expires in a few minutes.`,
        code,
        footnote: "Didn't request this code? You can safely ignore this email — someone may have mistyped their address.",
    });
    return { subject: 'Your YallahSell verification code', html, text };
}
function accessLinkEmail(actorName, ip) {
    const where = ip ? ` from ${ip}` : '';
    const { html, text } = (0, email_layout_1.renderEmail)({
        heading: 'A support agent accessed your account',
        intro: `${actorName} signed in to your YallahSell account using a one-time support access link${where}.`,
        paragraphs: [
            'This is a normal support action and the sign-in has already completed. No action is needed if you were expecting help from our team.',
        ],
        footnote: "If you did not expect this, contact us immediately and change your password.",
    });
    return {
        subject: 'A support agent accessed your YallahSell account',
        html,
        text,
    };
}
exports.MAIL_TEMPLATES = {
    otp: () => otpEmail('483920', 'login_2fa'),
    'otp-email-verify': () => otpEmail('102938', 'email_verify'),
    'otp-password-reset': () => otpEmail('564738', 'password_reset'),
    'access-link': () => accessLinkEmail('Sara from Support', '196.65.201.14'),
};
//# sourceMappingURL=mail.templates.js.map
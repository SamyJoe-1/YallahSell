"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INVALID_PHONE_MESSAGE = void 0;
exports.requireValidPhone = requireValidPhone;
exports.resolvePhoneForSave = resolvePhoneForSave;
const app_exception_1 = require("../errors/app.exception");
const phone_normalizer_1 = require("./phone-normalizer");
exports.INVALID_PHONE_MESSAGE = 'This is not a valid phone number';
function requireValidPhone(input) {
    const r = (0, phone_normalizer_1.normalizePhone)(input);
    if (!r.ok) {
        throw app_exception_1.AppException.validation(exports.INVALID_PHONE_MESSAGE, {
            field: 'phone',
            reason: r.reason,
        });
    }
    return r.e164;
}
function resolvePhoneForSave(input) {
    const raw = input.raw?.trim() ?? '';
    if (!raw)
        return null;
    const r = (0, phone_normalizer_1.normalizePhone)({ raw, dialCode: input.dialCode, country: input.country });
    if (r.ok)
        return r.e164;
    const sent = input.dialCode ? `+${input.dialCode}${raw}` : raw;
    if (input.current && input.current === sent)
        return input.current;
    throw app_exception_1.AppException.validation(exports.INVALID_PHONE_MESSAGE, {
        field: 'phone',
        reason: r.reason,
    });
}
//# sourceMappingURL=phone.guard.js.map
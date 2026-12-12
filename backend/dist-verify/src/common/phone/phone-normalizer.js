"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizePhone = normalizePhone;
const max_1 = require("libphonenumber-js/max");
const ACCEPTED_TYPES = new Set([
    'MOBILE',
    'FIXED_LINE',
    'FIXED_LINE_OR_MOBILE',
]);
const CALLING_CODES = new Set((0, max_1.getCountries)().map((c) => (0, max_1.getCountryCallingCode)(c)));
function toAsciiDigits(s) {
    return s
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[‎‏‪-‮⁦-⁩]/g, '');
}
const MESSAGES = {
    EMPTY: 'Enter your phone number.',
    NOT_A_NUMBER: 'A phone number can only contain digits.',
    UNKNOWN_DIAL_CODE: 'Select a valid country code.',
    TOO_SHORT: 'This phone number is too short for the selected country code.',
    TOO_LONG: 'This phone number is too long for the selected country code.',
    INVALID_FOR_COUNTRY: 'This is not a valid phone number for the selected country code.',
    UNSUPPORTED_TYPE: 'Only mobile or landline numbers are accepted (no toll-free, premium or VoIP).',
};
const fail = (reason) => ({
    ok: false,
    reason,
    message: MESSAGES[reason],
});
function resolveSelection(dialCode, country) {
    const iso = (country ?? '').trim().toUpperCase();
    const supported = (0, max_1.isSupportedCountry)(iso) ? iso : undefined;
    const dc = (dialCode ?? '').replace(/\D/g, '');
    if (!dc) {
        return supported
            ? { callingCode: (0, max_1.getCountryCallingCode)(supported), region: supported, area: '' }
            : null;
    }
    const cc = [1, 2, 3].map((n) => dc.slice(0, n)).find((p) => CALLING_CODES.has(p));
    if (!cc)
        return 'unknown';
    const area = dc.slice(cc.length);
    if (area && !(cc === '1' && area.length === 3))
        return 'unknown';
    const region = supported && (0, max_1.getCountryCallingCode)(supported) === cc ? supported : undefined;
    return { callingCode: cc, region, area };
}
function normalizePhone(input) {
    const raw = toAsciiDigits(input.raw ?? '').trim();
    if (!raw)
        return fail('EMPTY');
    if (/[^\d\s+\-().\/]/.test(raw) || raw.lastIndexOf('+') > 0) {
        return fail('NOT_A_NUMBER');
    }
    if (raw.length > 40)
        return fail('TOO_LONG');
    let digits = raw.replace(/\D/g, '');
    const explicitIntl = raw.startsWith('+') || digits.startsWith('00');
    if (!raw.startsWith('+') && digits.startsWith('00'))
        digits = digits.slice(2);
    if (!digits)
        return fail('EMPTY');
    const sel = resolveSelection(input.dialCode, input.country);
    if (sel === 'unknown')
        return fail('UNKNOWN_DIAL_CODE');
    let sawUnsupportedType = false;
    const accept = (pn, mustMatchSelected) => {
        if (!pn || !pn.isValid())
            return null;
        if (mustMatchSelected && sel && pn.countryCallingCode !== sel.callingCode) {
            return null;
        }
        const type = pn.getType();
        if (!type || !ACCEPTED_TYPES.has(type)) {
            sawUnsupportedType = true;
            return null;
        }
        return {
            ok: true,
            e164: pn.number,
            callingCode: pn.countryCallingCode,
            nationalNumber: pn.nationalNumber,
            country: pn.country ?? null,
            type,
            dialCodeSwitched: !!sel && pn.countryCallingCode !== sel.callingCode,
        };
    };
    const intl = (d) => (0, max_1.parsePhoneNumberFromString)(`+${d}`);
    const national = (d, s) => (0, max_1.parsePhoneNumberFromString)(d, s.region ? { defaultCountry: s.region } : { defaultCallingCode: s.callingCode });
    const attempts = [];
    if (explicitIntl)
        attempts.push(() => accept(intl(digits), false));
    if (sel) {
        attempts.push(() => {
            const r = accept(national(digits, sel), true);
            if (r?.ok && r.type !== 'MOBILE' && digits.startsWith(sel.callingCode)) {
                const stripped = accept(intl(digits), true);
                if (stripped?.ok && stripped.type === 'MOBILE')
                    return stripped;
            }
            return r;
        });
        if (sel.area && !digits.startsWith(sel.area)) {
            attempts.push(() => accept(national(sel.area + digits, sel), true));
        }
        const z = digits.replace(/^0+/, '');
        if (z !== digits && z.startsWith(sel.callingCode)) {
            attempts.push(() => accept(intl(z), true));
        }
    }
    if (!explicitIntl && !digits.startsWith('0')) {
        attempts.push(() => accept(intl(digits), false));
    }
    for (const attempt of attempts) {
        const r = attempt();
        if (r)
            return r;
    }
    if (sawUnsupportedType)
        return fail('UNSUPPORTED_TYPE');
    const len = sel
        ? (0, max_1.validatePhoneNumberLength)(digits, sel.region ? sel.region : { defaultCallingCode: sel.callingCode })
        : (0, max_1.validatePhoneNumberLength)(`+${digits}`);
    if (len === 'TOO_SHORT')
        return fail('TOO_SHORT');
    if (len === 'TOO_LONG')
        return fail('TOO_LONG');
    return fail('INVALID_FOR_COUNTRY');
}
//# sourceMappingURL=phone-normalizer.js.map
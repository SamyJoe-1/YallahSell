"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PhoneError = void 0;
exports.normalisePhone = normalisePhone;
exports.normalisePhoneImport = normalisePhoneImport;
exports.normalisePhoneLoose = normalisePhoneLoose;
exports.formatPhone = formatPhone;
const LENGTHS = {
    '966': { min: 9, max: 9 },
    '965': { min: 8, max: 8 },
    '971': { min: 9, max: 9 },
    '973': { min: 8, max: 8 },
    '974': { min: 8, max: 8 },
    '968': { min: 8, max: 8 },
    '218': { min: 9, max: 9 },
    '964': { min: 10, max: 10 },
    '962': { min: 9, max: 9 },
};
const DEFAULT_LENGTH = { min: 6, max: 14 };
class PhoneError extends Error {
}
exports.PhoneError = PhoneError;
function toAsciiDigits(input) {
    let out = '';
    for (const ch of input) {
        const c = ch.codePointAt(0);
        if (c >= 0x0660 && c <= 0x0669)
            out += String(c - 0x0660);
        else if (c >= 0x06f0 && c <= 0x06f9)
            out += String(c - 0x06f0);
        else
            out += ch;
    }
    return out;
}
function normalisePhone(raw, preferredCode, knownCodes) {
    const cleaned = toAsciiDigits(String(raw ?? '')).trim();
    const explicitlyInternational = /^\s*(\+|00)/.test(cleaned);
    let digits = cleaned.replace(/\D/g, '');
    if (explicitlyInternational)
        digits = digits.replace(/^0+/, '');
    if (!digits)
        throw new PhoneError('Phone number is required');
    const codes = [...new Set([preferredCode, ...knownCodes].filter(Boolean))].sort((a, b) => b.length - a.length);
    const limits = (code) => LENGTHS[code] ?? DEFAULT_LENGTH;
    const strip = (s) => s.replace(/^0+/, '');
    const fits = (code, national) => {
        const l = limits(code);
        return national.length >= l.min && national.length <= l.max;
    };
    for (const code of codes) {
        if (!digits.startsWith(code))
            continue;
        const national = strip(digits.slice(code.length));
        if (fits(code, national))
            return { code, national, e164: code + national };
    }
    {
        const national = strip(digits);
        if (fits(preferredCode, national)) {
            return {
                code: preferredCode,
                national,
                e164: preferredCode + national,
            };
        }
    }
    if (explicitlyInternational) {
        for (const code of codes) {
            if (digits.startsWith(code) && digits.length > code.length) {
                const national = strip(digits.slice(code.length));
                return { code, national, e164: code + national };
            }
        }
    }
    const l = limits(preferredCode);
    throw new PhoneError(l.min === l.max
        ? `A phone number for +${preferredCode} has ${l.min} digits after the country code`
        : `That phone number does not look valid for +${preferredCode}`);
}
const WORLD_DIAL_CODES = [
    '1',
    '7',
    '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47',
    '48', '49', '51', '52', '53', '54', '55', '56', '57', '58', '60', '61', '62', '63', '64', '65',
    '66', '81', '82', '84', '86', '90', '91', '92', '93', '94', '95', '98',
    '211', '212', '213', '216', '218', '220', '221', '222', '223', '224', '225', '226', '227',
    '228', '229', '230', '231', '232', '233', '234', '235', '236', '237', '238', '239', '240',
    '241', '242', '243', '244', '245', '246', '248', '249', '250', '251', '252', '253', '254',
    '255', '256', '257', '258', '260', '261', '262', '263', '264', '265', '266', '267', '268',
    '269', '290', '291', '297', '298', '299', '350', '351', '352', '353', '354', '355', '356',
    '357', '358', '359', '370', '371', '372', '373', '374', '375', '376', '377', '378', '380',
    '381', '382', '383', '385', '386', '387', '389', '420', '421', '423', '500', '501', '502',
    '503', '504', '505', '506', '507', '508', '509', '590', '591', '592', '593', '594', '595',
    '596', '597', '598', '599', '670', '672', '673', '674', '675', '676', '677', '678', '679',
    '680', '681', '682', '683', '685', '686', '687', '688', '689', '690', '691', '692', '850',
    '852', '853', '855', '856', '870', '880', '886', '960', '961', '962', '963', '964', '965',
    '966', '967', '968', '970', '971', '972', '973', '974', '975', '976', '977', '992', '993',
    '994', '995', '996', '998',
];
function normalisePhoneImport(raw, preferredCode, knownCodes) {
    try {
        return normalisePhone(raw, preferredCode, knownCodes);
    }
    catch (e) {
        if (!(e instanceof PhoneError))
            throw e;
        const digits = toAsciiDigits(String(raw ?? '')).replace(/\D/g, '').replace(/^0+/, '');
        if (digits.length >= 11 && digits.length <= 15) {
            const codes = [...WORLD_DIAL_CODES].sort((a, b) => b.length - a.length);
            for (const code of codes) {
                if (!digits.startsWith(code))
                    continue;
                const national = digits.slice(code.length).replace(/^0+/, '');
                if (national.length >= 7 && national.length <= 12) {
                    return { code, national, e164: code + national };
                }
            }
        }
        throw e;
    }
}
function normalisePhoneLoose(raw, preferredCode, knownCodes) {
    try {
        return normalisePhone(raw, preferredCode, knownCodes);
    }
    catch (e) {
        if (!(e instanceof PhoneError))
            throw e;
    }
    const cleaned = toAsciiDigits(String(raw ?? '')).trim();
    const explicitlyInternational = /^\s*(\+|00)/.test(cleaned);
    let digits = cleaned.replace(/\D/g, '');
    if (explicitlyInternational)
        digits = digits.replace(/^0+/, '');
    if (!digits)
        throw new PhoneError('Phone number is required');
    const strip = (s) => s.replace(/^0+/, '');
    const withinCheck = (s) => s.length >= 6 && s.length <= 20;
    if (explicitlyInternational) {
        const codes = [
            ...new Set([preferredCode, ...knownCodes, ...WORLD_DIAL_CODES].filter(Boolean)),
        ].sort((a, b) => b.length - a.length);
        for (const code of codes) {
            if (!digits.startsWith(code))
                continue;
            const national = strip(digits.slice(code.length));
            if (national.length >= 4 && withinCheck(code + national)) {
                return { code, national, e164: code + national };
            }
        }
        if (withinCheck(digits)) {
            return { code: '', national: digits, e164: digits };
        }
        throw new PhoneError('Phone number is not a usable length');
    }
    const national = strip(digits);
    const e164 = preferredCode + national;
    if (withinCheck(e164)) {
        return { code: preferredCode, national, e164 };
    }
    if (withinCheck(national)) {
        return { code: '', national, e164: national };
    }
    throw new PhoneError('Phone number is not a usable length');
}
function formatPhone(code, national) {
    return code ? `+${code} ${national}` : national;
}
//# sourceMappingURL=phone.js.map
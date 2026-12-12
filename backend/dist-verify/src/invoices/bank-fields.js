"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BANK_FIELD_VALUE_MAX = exports.BANK_FIELD_KEY_MAX = exports.BANK_FIELDS_MAX = void 0;
exports.bankFields = bankFields;
exports.bankLabel = bankLabel;
exports.BANK_FIELDS_MAX = 100;
exports.BANK_FIELD_KEY_MAX = 80;
exports.BANK_FIELD_VALUE_MAX = 500;
function bankFields(json) {
    if (!Array.isArray(json))
        return [];
    return json.filter((f) => typeof f?.key === 'string' &&
        typeof f.value === 'string');
}
function bankLabel(bankName, json) {
    const first = bankFields(json)[0];
    return first ? `${bankName} · ${first.key}: ${first.value}` : bankName;
}
//# sourceMappingURL=bank-fields.js.map
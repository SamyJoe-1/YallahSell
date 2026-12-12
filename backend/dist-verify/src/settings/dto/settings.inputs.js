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
exports.UpdateAppSettingInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const settings_keys_1 = require("../settings.keys");
let UpdateAppSettingInput = class UpdateAppSettingInput {
    key;
    value;
};
exports.UpdateAppSettingInput = UpdateAppSettingInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(settings_keys_1.SETTING_KEYS, {
        message: 'Unknown setting key',
    }),
    __metadata("design:type", String)
], UpdateAppSettingInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateAppSettingInput.prototype, "value", void 0);
exports.UpdateAppSettingInput = UpdateAppSettingInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateAppSettingInput);
//# sourceMappingURL=settings.inputs.js.map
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
exports.FlushCacheInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
let FlushCacheInput = class FlushCacheInput {
    target;
    itemId;
};
exports.FlushCacheInput = FlushCacheInput;
__decorate([
    (0, graphql_1.Field)(() => String, {
        description: 'Cache group id from `cacheGroups` (e.g. "catalog", "catalog.home", "user").',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    (0, class_validator_1.Matches)(/^[a-z][a-z0-9.]*$/, {
        message: 'target must be a lowercase dotted cache group id',
    }),
    __metadata("design:type", String)
], FlushCacheInput.prototype, "target", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Optional item id (e.g. a product or user id) for item-addressable groups.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9_-]+$/, {
        message: 'itemId must be alphanumeric (dash and underscore allowed)',
    }),
    __metadata("design:type", String)
], FlushCacheInput.prototype, "itemId", void 0);
exports.FlushCacheInput = FlushCacheInput = __decorate([
    (0, graphql_1.InputType)()
], FlushCacheInput);
//# sourceMappingURL=cache-admin.inputs.js.map
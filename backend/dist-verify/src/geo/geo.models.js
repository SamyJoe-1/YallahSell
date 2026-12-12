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
exports.DialCodeModel = exports.AreaModel = exports.CountryModel = exports.CityModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let CityModel = class CityModel {
    id;
    countryId;
    nameEn;
    nameAr;
};
exports.CityModel = CityModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], CityModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CityModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CityModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CityModel.prototype, "nameAr", void 0);
exports.CityModel = CityModel = __decorate([
    (0, graphql_1.ObjectType)('City')
], CityModel);
let CountryModel = class CountryModel {
    id;
    code;
    nameEn;
    nameAr;
    flagSvg;
};
exports.CountryModel = CountryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CountryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CountryModel.prototype, "flagSvg", void 0);
exports.CountryModel = CountryModel = __decorate([
    (0, graphql_1.ObjectType)('Country')
], CountryModel);
let AreaModel = class AreaModel {
    id;
    cityId;
    nameEn;
    nameAr;
};
exports.AreaModel = AreaModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AreaModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AreaModel.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AreaModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AreaModel.prototype, "nameAr", void 0);
exports.AreaModel = AreaModel = __decorate([
    (0, graphql_1.ObjectType)('Area')
], AreaModel);
let DialCodeModel = class DialCodeModel {
    countryId;
    code;
    phoneCode;
    nameEn;
    nameAr;
    flagSvg;
};
exports.DialCodeModel = DialCodeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], DialCodeModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], DialCodeModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], DialCodeModel.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], DialCodeModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], DialCodeModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], DialCodeModel.prototype, "flagSvg", void 0);
exports.DialCodeModel = DialCodeModel = __decorate([
    (0, graphql_1.ObjectType)('DialCode')
], DialCodeModel);
//# sourceMappingURL=geo.models.js.map
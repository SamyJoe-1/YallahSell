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
exports.SectionBadgeModel = exports.SignalSectionEnum = void 0;
const graphql_1 = require("@nestjs/graphql");
const signals_types_1 = require("./signals.types");
exports.SignalSectionEnum = Object.fromEntries(signals_types_1.SIGNAL_SECTIONS.map((s) => [s, s]));
(0, graphql_1.registerEnumType)(exports.SignalSectionEnum, {
    name: 'SignalSection',
    description: 'A dashboard section that carries a "new arrivals" counter. Closed vocabulary.',
});
let SectionBadgeModel = class SectionBadgeModel {
    section;
    count;
    capped;
};
exports.SectionBadgeModel = SectionBadgeModel;
__decorate([
    (0, graphql_1.Field)(() => exports.SignalSectionEnum),
    __metadata("design:type", String)
], SectionBadgeModel.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        description: 'Arrivals from outside the staff in the last 48h that this viewer has not acknowledged. Capped — see `capped`.',
    }),
    __metadata("design:type", Number)
], SectionBadgeModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, {
        description: 'True at the ceiling, so the client renders "99+" without needing to know the cap.',
    }),
    __metadata("design:type", Boolean)
], SectionBadgeModel.prototype, "capped", void 0);
exports.SectionBadgeModel = SectionBadgeModel = __decorate([
    (0, graphql_1.ObjectType)('SectionBadge', {
        description: 'One section counter. Absent from the list entirely when the viewer lacks the audience permission — absent means "not yours", zero means "nothing new".',
    })
], SectionBadgeModel);
//# sourceMappingURL=signals.models.js.map
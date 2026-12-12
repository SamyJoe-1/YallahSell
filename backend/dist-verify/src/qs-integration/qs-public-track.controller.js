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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var QsPublicTrackController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsPublicTrackController = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const qs_tracking_service_1 = require("./qs-tracking.service");
const AWB = /^[A-Za-z0-9_-]{4,40}$/;
const LIMIT_PER_MIN = 30;
let QsPublicTrackController = QsPublicTrackController_1 = class QsPublicTrackController {
    tracking;
    cache;
    logger = new common_1.Logger(QsPublicTrackController_1.name);
    constructor(tracking, cache) {
        this.tracking = tracking;
        this.cache = cache;
    }
    async get(awbRaw, req) {
        const ip = req.ip ?? 'unknown';
        const n = await this.cache.incrWindow(`qs:public_track:${ip}`, 60);
        if (n > LIMIT_PER_MIN) {
            return { error: 'Please try again in a moment.' };
        }
        const awb = typeof awbRaw === 'string' ? awbRaw.trim() : '';
        if (!AWB.test(awb)) {
            return { error: 'Enter a valid tracking number.' };
        }
        const t = await this.tracking.publicView(awb).catch((e) => {
            this.logger.error(`publicView(${awb}): ${e.message}`);
            return null;
        });
        if (!t)
            return { error: 'Shipment not found.' };
        return { awb: t.awb, events: t.events };
    }
};
exports.QsPublicTrackController = QsPublicTrackController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('awb')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], QsPublicTrackController.prototype, "get", null);
exports.QsPublicTrackController = QsPublicTrackController = QsPublicTrackController_1 = __decorate([
    (0, common_1.Controller)('public/track'),
    __metadata("design:paramtypes", [qs_tracking_service_1.QsTrackingService,
        cache_service_1.CacheService])
], QsPublicTrackController);
//# sourceMappingURL=qs-public-track.controller.js.map
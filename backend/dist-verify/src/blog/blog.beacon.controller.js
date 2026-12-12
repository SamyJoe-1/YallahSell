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
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogBeaconController = void 0;
const common_1 = require("@nestjs/common");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const blog_analytics_service_1 = require("./blog.analytics.service");
const blog_throttle_1 = require("./blog.throttle");
let BlogBeaconController = class BlogBeaconController {
    analytics;
    throttle;
    constructor(analytics, throttle) {
        this.analytics = analytics;
        this.throttle = throttle;
    }
    async event(body, req) {
        const { ip, userAgent } = (0, current_user_decorator_1.requestMeta)(req);
        if (!(await this.throttle.allow('beacon', ip, 120)))
            return;
        const events = blog_analytics_service_1.BlogAnalyticsService.parse(body);
        if (!events.length)
            return;
        const cc = req.headers['cf-ipcountry'];
        await this.analytics.ingest(events, {
            ip,
            ua: userAgent,
            country: typeof cc === 'string' ? cc.toUpperCase() : undefined,
        });
    }
};
exports.BlogBeaconController = BlogBeaconController;
__decorate([
    (0, common_1.Post)('e'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], BlogBeaconController.prototype, "event", null);
exports.BlogBeaconController = BlogBeaconController = __decorate([
    (0, common_1.Controller)('blog-api'),
    __metadata("design:paramtypes", [blog_analytics_service_1.BlogAnalyticsService,
        blog_throttle_1.BlogThrottleService])
], BlogBeaconController);
//# sourceMappingURL=blog.beacon.controller.js.map
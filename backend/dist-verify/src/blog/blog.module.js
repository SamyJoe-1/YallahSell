"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const blog_public_resolver_1 = require("./blog.public.resolver");
const blog_admin_resolver_1 = require("./blog.admin.resolver");
const blog_public_service_1 = require("./blog.public.service");
const blog_admin_service_1 = require("./blog.admin.service");
const blog_analytics_service_1 = require("./blog.analytics.service");
const blog_publisher_service_1 = require("./blog.publisher.service");
const blog_scheduler_service_1 = require("./blog.scheduler.service");
const blog_beacon_controller_1 = require("./blog.beacon.controller");
const blog_throttle_1 = require("./blog.throttle");
let BlogModule = class BlogModule {
};
exports.BlogModule = BlogModule;
exports.BlogModule = BlogModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule, authz_module_1.AuthzModule],
        controllers: [blog_beacon_controller_1.BlogBeaconController],
        providers: [
            blog_public_resolver_1.BlogPublicResolver,
            blog_admin_resolver_1.BlogAdminResolver,
            blog_public_service_1.BlogPublicService,
            blog_admin_service_1.BlogAdminService,
            blog_analytics_service_1.BlogAnalyticsService,
            blog_publisher_service_1.BlogPublisherService,
            blog_scheduler_service_1.BlogSchedulerService,
            blog_throttle_1.BlogThrottleService,
            blog_throttle_1.BlogPublicGuard,
        ],
    })
], BlogModule);
//# sourceMappingURL=blog.module.js.map
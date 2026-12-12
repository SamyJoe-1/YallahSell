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
exports.CatalogModule = void 0;
const common_1 = require("@nestjs/common");
const catalog_service_1 = require("./catalog.service");
const catalog_search_service_1 = require("./catalog.search.service");
const catalog_product_service_1 = require("./catalog.product.service");
const catalog_service_request_service_1 = require("./catalog.service-request.service");
const catalog_sections_service_1 = require("./catalog.sections.service");
const catalog_counts_service_1 = require("./catalog.counts.service");
const product_status_service_1 = require("./product-status.service");
const catalog_resolver_1 = require("./catalog.resolver");
const storefront_module_1 = require("../cache-admin/storefront.module");
let CatalogModule = class CatalogModule {
    sections;
    constructor(sections) {
        this.sections = sections;
    }
    async onModuleInit() {
        await this.sections.ensureSeeded();
    }
};
exports.CatalogModule = CatalogModule;
exports.CatalogModule = CatalogModule = __decorate([
    (0, common_1.Module)({
        imports: [storefront_module_1.StorefrontModule],
        providers: [
            catalog_service_1.CatalogService,
            catalog_search_service_1.CatalogSearchService,
            catalog_product_service_1.CatalogProductService,
            catalog_service_request_service_1.CatalogServiceRequestService,
            catalog_sections_service_1.CatalogSectionsService,
            catalog_counts_service_1.CatalogCountsService,
            catalog_resolver_1.CatalogResolver,
            product_status_service_1.ProductStatusService,
        ],
        exports: [product_status_service_1.ProductStatusService, catalog_service_1.CatalogService, catalog_search_service_1.CatalogSearchService],
    }),
    __metadata("design:paramtypes", [catalog_sections_service_1.CatalogSectionsService])
], CatalogModule);
//# sourceMappingURL=catalog.module.js.map
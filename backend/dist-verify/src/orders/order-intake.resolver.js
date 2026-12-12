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
var OrderIntakeResolver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderIntakeResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const order_create_service_1 = require("./order-create.service");
const order_import_service_1 = require("./order-import.service");
const order_import_constants_1 = require("./order-import.constants");
const orders_models_1 = require("./orders.models");
const orders_service_1 = require("./orders.service");
const in_house_merchants_service_1 = require("../settings/in-house-merchants.service");
const order_intake_models_1 = require("./order-intake.models");
let OrderIntakeResolver = OrderIntakeResolver_1 = class OrderIntakeResolver {
    creates;
    imports;
    orders;
    inHouse;
    constructor(creates, imports, orders, inHouse) {
        this.creates = creates;
        this.imports = imports;
        this.orders = orders;
        this.inHouse = inHouse;
    }
    async coldOrderMerchant() {
        const first = (await this.inHouse.ids())[0];
        if (first === undefined)
            return null;
        const id = String(first);
        const hit = (await this.orders.marketerOptions(id, 5, false)).find((m) => m.id === id);
        return hit ?? { id, label: `#${id}` };
    }
    orderFeeProfiles(type, countryId) {
        return this.creates.feeProfiles(type, countryId);
    }
    coldOrderFeeProfile() {
        const raw = (process.env.COLD_FEE_PROFILE_ID ??
            process.env.NEXT_PUBLIC_COLD_FEE_PROFILE_ID ??
            '').trim();
        const id = Number(raw);
        if (!Number.isInteger(id) || id <= 0)
            return Promise.resolve(null);
        return this.creates.feeProfileScope(id).then((s) => s
            ? { ...s, coldName: (process.env.COLD_FEE_PROFILE_NAME ?? '').trim() || 'Cold Sales' }
            : null);
    }
    orderFeeProfileScope(id) {
        return this.creates.feeProfileScope(id);
    }
    orderImportColumns() {
        return order_import_constants_1.SHEET_FIELDS.map((f) => ({
            key: f.key,
            label: f.label,
            required: f.required,
            hint: f.hint,
            aliases: [...f.aliases],
        }));
    }
    createOrder(input, me) {
        return this.creates.create({
            type: input.type,
            merchantId: BigInt(input.merchantId),
            countryId: input.countryId,
            feeProfileId: input.feeProfileId ?? null,
            dropProfileId: input.dropProfileId ?? null,
            clientName: input.clientName,
            phoneCode: input.phoneCode,
            phone: input.phone,
            cityId: input.cityId ? BigInt(input.cityId) : null,
            areaId: input.areaId ? BigInt(input.areaId) : null,
            lat: input.lat ?? null,
            lng: input.lng ?? null,
            address: input.address ?? null,
            nationalAddress: input.nationalAddress ?? null,
        }, me.id);
    }
    planOrderImport(input) {
        return this.imports.plan(OrderIntakeResolver_1.scope(input.scope), input.rows.map((r) => ({
            row: r.row,
            mobile: r.mobile,
            reference: r.reference ?? null,
        })));
    }
    importOrders(input, me) {
        return this.imports.importChunk(OrderIntakeResolver_1.scope(input.scope), input.groups.map((g) => ({
            key: g.key,
            rows: g.rows.map((r) => ({
                row: r.row,
                product: r.product,
                name: r.name,
                mobile: r.mobile,
                address: r.address,
                quantity: r.quantity,
                codAmount: r.codAmount,
                reference: r.reference ?? null,
                city: r.city ?? null,
                area: r.area ?? null,
                note: r.note ?? null,
                lat: r.lat ?? null,
                lng: r.lng ?? null,
                nationalAddress: r.nationalAddress ?? null,
            })),
        })), input.seenPhones ?? [], me.id);
    }
    static scope(s) {
        return {
            type: s.type,
            merchantId: BigInt(s.merchantId),
            countryId: s.countryId,
            feeProfileId: s.feeProfileId ?? null,
            dropProfileId: s.dropProfileId ?? null,
        };
    }
};
exports.OrderIntakeResolver = OrderIntakeResolver;
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderMarketerOptionModel, { nullable: true }),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "coldOrderMerchant", null);
__decorate([
    (0, graphql_1.Query)(() => [order_intake_models_1.OrderFeeProfileOptionModel], {
        description: 'Fee profiles that may be attached to a new order of this type in this country. Empty for drop_shipping, which takes none. Reference tier, cached 30d.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __param(0, (0, graphql_1.Args)('type', { type: () => orders_models_1.OrderTypeGql })),
    __param(1, (0, graphql_1.Args)('countryId', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number]),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "orderFeeProfiles", null);
__decorate([
    (0, graphql_1.Query)(() => order_intake_models_1.OrderFeeProfileScopeModel, { nullable: true }),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "coldOrderFeeProfile", null);
__decorate([
    (0, graphql_1.Query)(() => order_intake_models_1.OrderFeeProfileScopeModel, { nullable: true }),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "orderFeeProfileScope", null);
__decorate([
    (0, graphql_1.Query)(() => [order_intake_models_1.OrderImportColumnModel], {
        description: 'The import sheet’s columns, their aliases (for auto-mapping the operator’s own headers) and their hints. Static.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.import'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Array)
], OrderIntakeResolver.prototype, "orderImportColumns", null);
__decorate([
    (0, graphql_1.Mutation)(() => order_intake_models_1.CreatedOrderModel, {
        description: 'Create one order from the form. It is born with NO product lines and moves NO stock — the agent adds lines on the view page, where the pricing and scope rules already live.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [order_intake_models_1.CreateOrderInputGql, Object]),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "createOrder", null);
__decorate([
    (0, graphql_1.Mutation)(() => order_intake_models_1.OrderPlanModel, {
        description: 'Phase 1 of a bulk import: group the sheet’s rows into orders (server-side phone normalisation) and validate the scope. Writes nothing.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.import'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [order_intake_models_1.PlanOrderImportInput]),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "planOrderImport", null);
__decorate([
    (0, graphql_1.Mutation)(() => order_intake_models_1.OrderImportResultModel, {
        description: 'Phase 2: import one chunk of grouped rows. Eight statements regardless of chunk size. Each chunk is its own transaction — partial success is intended.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.import'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [order_intake_models_1.ImportOrdersInput, Object]),
    __metadata("design:returntype", Promise)
], OrderIntakeResolver.prototype, "importOrders", null);
exports.OrderIntakeResolver = OrderIntakeResolver = OrderIntakeResolver_1 = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [order_create_service_1.OrderCreateService,
        order_import_service_1.OrderImportService,
        orders_service_1.OrdersService,
        in_house_merchants_service_1.InHouseMerchantsService])
], OrderIntakeResolver);
//# sourceMappingURL=order-intake.resolver.js.map
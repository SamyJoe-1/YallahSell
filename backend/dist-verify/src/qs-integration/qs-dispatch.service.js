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
exports.QsDispatchService = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../common/errors/app.exception");
const dispatch_gate_1 = require("../orders/dispatch-gate");
const qs_attempt_service_1 = require("./qs-attempt.service");
const qs_order_mover_1 = require("./qs-order-mover");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_shipment_service_1 = require("./qs-shipment.service");
const prefixed = (m) => (m.startsWith('QS') ? m : 'QS: ' + m);
const ACTIVE_MEMO_MS = 3000;
let QsDispatchService = class QsDispatchService {
    registry;
    settings;
    shipments;
    attempts;
    mover;
    memo = null;
    constructor(registry, settings, shipments, attempts, mover) {
        this.registry = registry;
        this.settings = settings;
        this.shipments = shipments;
        this.attempts = attempts;
        this.mover = mover;
    }
    onModuleInit() {
        this.registry.register(this);
    }
    async isActive() {
        const now = Date.now();
        if (this.memo && now - this.memo.at < ACTIVE_MEMO_MS)
            return this.memo.on;
        const on = this.mover.wired && (await this.settings.get()).enabled;
        this.memo = { at: now, on };
        return on;
    }
    async prepare(orderIds, actorId, source) {
        const refused = new Map();
        if (orderIds.length === 0)
            return refused;
        if (source !== 'auto')
            await this.shipments.forgiveAttempts(orderIds);
        const results = await this.shipments.pushOrders(orderIds, {
            actorId,
            moveOrders: false,
            source,
        });
        for (const r of results) {
            if (r.outcome === 'pushed' || r.outcome === 'already')
                continue;
            if (r.outcome === 'skipped')
                continue;
            const message = prefixed(r.message);
            refused.set(r.orderId.toString(), message);
            await this.attempts.record(r.orderId, actorId, source, false, message);
        }
        return refused;
    }
    async before(orderId, actorId, source) {
        if (source !== 'auto')
            await this.shipments.forgiveAttempts([orderId]);
        const [r] = await this.shipments.pushOrders([orderId], {
            actorId,
            moveOrders: false,
            source,
        });
        if (!r || r.outcome === 'skipped')
            return { involved: false };
        if (r.outcome === 'pushed' || r.outcome === 'already') {
            return { involved: true };
        }
        throw app_exception_1.AppException.conflict(prefixed(r.message), {
            rule: 'qs_refused',
            outcome: r.outcome,
        });
    }
    async record(orderId, actorId, source, ok, message) {
        await this.attempts.record(orderId, actorId, source, ok, message);
    }
};
exports.QsDispatchService = QsDispatchService;
exports.QsDispatchService = QsDispatchService = __decorate([
    (0, common_1.Injectable)(),
    __param(4, (0, common_1.Inject)(qs_order_mover_1.QS_ORDER_MOVER)),
    __metadata("design:paramtypes", [dispatch_gate_1.DispatchGateRegistry,
        qs_settings_service_1.QsSettingsService,
        qs_shipment_service_1.QsShipmentService,
        qs_attempt_service_1.QsAttemptService, Object])
], QsDispatchService);
//# sourceMappingURL=qs-dispatch.service.js.map
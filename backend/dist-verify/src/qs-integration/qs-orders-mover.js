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
exports.QsOrdersMover = void 0;
const common_1 = require("@nestjs/common");
const order_mutations_service_1 = require("../orders/order-mutations.service");
let QsOrdersMover = class QsOrdersMover {
    mutations;
    wired = true;
    constructor(mutations) {
        this.mutations = mutations;
    }
    async move(orderId, to, actorId, source = 'auto') {
        await this.mutations.transition(orderId, to, actorId, null, null, source);
    }
};
exports.QsOrdersMover = QsOrdersMover;
exports.QsOrdersMover = QsOrdersMover = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [order_mutations_service_1.OrderMutationsService])
], QsOrdersMover);
//# sourceMappingURL=qs-orders-mover.js.map
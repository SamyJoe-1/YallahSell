"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotWiredOrderMover = exports.QS_ORDER_MOVER = void 0;
const common_1 = require("@nestjs/common");
exports.QS_ORDER_MOVER = Symbol('QS_ORDER_MOVER');
let NotWiredOrderMover = class NotWiredOrderMover {
    wired = false;
    move() {
        return Promise.reject(new Error('QS Integration is not wired to the order pipeline yet (QS_ORDER_MOVER).'));
    }
};
exports.NotWiredOrderMover = NotWiredOrderMover;
exports.NotWiredOrderMover = NotWiredOrderMover = __decorate([
    (0, common_1.Injectable)()
], NotWiredOrderMover);
//# sourceMappingURL=qs-order-mover.js.map
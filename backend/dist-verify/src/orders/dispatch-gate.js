"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DispatchGateRegistry = void 0;
const common_1 = require("@nestjs/common");
let DispatchGateRegistry = class DispatchGateRegistry {
    gate = null;
    register(gate) {
        this.gate = gate;
    }
    async active() {
        if (!this.gate)
            return null;
        try {
            return (await this.gate.isActive()) ? this.gate : null;
        }
        catch {
            return null;
        }
    }
};
exports.DispatchGateRegistry = DispatchGateRegistry;
exports.DispatchGateRegistry = DispatchGateRegistry = __decorate([
    (0, common_1.Injectable)()
], DispatchGateRegistry);
//# sourceMappingURL=dispatch-gate.js.map
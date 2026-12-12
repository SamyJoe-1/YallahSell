"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SOURCE_FROM_DB = exports.SOURCE_FROM_URL = exports.sheetAdapter = exports.customAdapter = exports.lightfunnelsOrderNode = exports.lightfunnelsAdapter = exports.sallaOrderData = exports.sallaAdapter = exports.easyOrderAdapter = exports.shopifyAdapter = void 0;
exports.parseJsonObject = parseJsonObject;
__exportStar(require("./canonical-order"), exports);
var shopify_adapter_1 = require("./shopify.adapter");
Object.defineProperty(exports, "shopifyAdapter", { enumerable: true, get: function () { return shopify_adapter_1.shopifyAdapter; } });
var easy_order_adapter_1 = require("./easy-order.adapter");
Object.defineProperty(exports, "easyOrderAdapter", { enumerable: true, get: function () { return easy_order_adapter_1.easyOrderAdapter; } });
var salla_adapter_1 = require("./salla.adapter");
Object.defineProperty(exports, "sallaAdapter", { enumerable: true, get: function () { return salla_adapter_1.sallaAdapter; } });
Object.defineProperty(exports, "sallaOrderData", { enumerable: true, get: function () { return salla_adapter_1.sallaOrderData; } });
var lightfunnels_adapter_1 = require("./lightfunnels.adapter");
Object.defineProperty(exports, "lightfunnelsAdapter", { enumerable: true, get: function () { return lightfunnels_adapter_1.lightfunnelsAdapter; } });
Object.defineProperty(exports, "lightfunnelsOrderNode", { enumerable: true, get: function () { return lightfunnels_adapter_1.lightfunnelsOrderNode; } });
var custom_adapter_1 = require("./custom.adapter");
Object.defineProperty(exports, "customAdapter", { enumerable: true, get: function () { return custom_adapter_1.customAdapter; } });
var sheet_adapter_1 = require("./sheet.adapter");
Object.defineProperty(exports, "sheetAdapter", { enumerable: true, get: function () { return sheet_adapter_1.sheetAdapter; } });
exports.SOURCE_FROM_URL = {
    shopify: 'shopify',
    'easy-order': 'easy_order',
    custom: 'custom',
    'google-sheet': 'google_sheet',
    salla: 'salla',
    lightfunnels: 'lightfunnels',
};
exports.SOURCE_FROM_DB = {
    shopify: 'shopify',
    'easy-order': 'easy_order',
    custom: 'custom',
    'google-sheet': 'google_sheet',
    excel: 'excel',
    salla: 'salla',
    lightfunnels: 'lightfunnels',
};
function parseJsonObject(raw) {
    if (!raw)
        return null;
    try {
        const v = JSON.parse(raw);
        return v && typeof v === 'object' && !Array.isArray(v)
            ? v
            : null;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=index.js.map
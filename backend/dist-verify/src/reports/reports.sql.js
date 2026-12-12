"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HANDLED_NOT_PENDING = exports.CONFIRMED_TREND_IN = exports.DENOM_IN = exports.LIFT_BASE_EXPR = exports.LIFT_LOCAL_EXPR = exports.CROSS_PCS_EXPR = exports.UP_PCS_EXPR = exports.HAS_UPCROSS_EXPR = exports.REVENUE_BASE_EXPR = exports.REVENUE_LOCAL_EXPR = exports.MARGIN_BASE_EXPR = exports.MARGIN_LOCAL_EXPR = exports.ORDER_FEES_JOIN = exports.CONFIRMATION_ELIGIBLE = exports.SHIPPED_IN = exports.SHIPPED_STATUSES = exports.DENOM_STATUSES = void 0;
exports.dateColumn = dateColumn;
exports.scopeWhere = scopeWhere;
const generated_1 = require("../prisma/catalog/generated");
const reports_models_1 = require("./reports.models");
exports.DENOM_STATUSES = [
    'confirmed',
    'wfd',
    'dip',
    'delivered',
    'returned',
];
exports.SHIPPED_STATUSES = ['wfd', 'dip', 'delivered', 'returned'];
exports.SHIPPED_IN = generated_1.Prisma.raw(`o.status IN (${exports.SHIPPED_STATUSES.map((s) => `'${s}'`).join(',')})`);
exports.CONFIRMATION_ELIGIBLE = generated_1.Prisma.raw(`o.status NOT IN ('duplicated','pending') AND o.type <> 'logistic'`);
function dateColumn(field) {
    switch (field) {
        case reports_models_1.ReportDateField.CREATION:
            return 'created_at';
        case reports_models_1.ReportDateField.MODIFICATION:
            return 'updated_at';
        case reports_models_1.ReportDateField.ASSIGNED:
            return 'assigned_at';
        case reports_models_1.ReportDateField.DELIVERED:
            return 'delivered_at';
        case reports_models_1.ReportDateField.CANCELLED:
            return 'cancelled_at';
        case reports_models_1.ReportDateField.RETURNED:
            return 'returned_at';
    }
}
function scopeWhere(scope) {
    const col = generated_1.Prisma.raw(`o.\`${dateColumn(scope.dateField)}\``);
    const parts = [generated_1.Prisma.sql `o.deleted_at IS NULL`];
    if (scope.orderIds && scope.orderIds.length > 0) {
        parts.push(generated_1.Prisma.sql `o.id IN (${generated_1.Prisma.join(scope.orderIds)})`);
    }
    else {
        parts.push(generated_1.Prisma.sql `${col} IS NOT NULL`, generated_1.Prisma.sql `${col} >= ${scope.window.from}`, generated_1.Prisma.sql `${col} < ${scope.window.to}`);
    }
    if (scope.countryIds && scope.countryIds.length > 0) {
        parts.push(generated_1.Prisma.sql `o.country_id IN (${generated_1.Prisma.join(scope.countryIds)})`);
    }
    if (scope.merchantId != null) {
        parts.push(generated_1.Prisma.sql `o.merchant_id = ${scope.merchantId}`);
    }
    if (scope.agencyScope) {
        parts.push(scope.agencyScope.ids.length
            ? generated_1.Prisma.sql `o.merchant_id IN (${generated_1.Prisma.join(scope.agencyScope.ids)})`
            : generated_1.Prisma.sql `1 = 0`);
    }
    if (scope.agentId != null) {
        parts.push(generated_1.Prisma.sql `o.agent_id = ${scope.agentId}`);
    }
    if (scope.orderTypes && scope.orderTypes.length > 0) {
        parts.push(generated_1.Prisma.sql `o.type IN (${generated_1.Prisma.join(scope.orderTypes)})`);
    }
    if (scope.productId != null) {
        parts.push(generated_1.Prisma.sql `EXISTS (SELECT 1 FROM order_items oix WHERE oix.order_id = o.id AND oix.product_id = ${scope.productId})`);
    }
    return generated_1.Prisma.join(parts, ' AND ');
}
exports.ORDER_FEES_JOIN = generated_1.Prisma.sql `
  LEFT JOIN (
    SELECT order_id, epoch, SUM(amount) AS fees
      FROM order_fees
     GROUP BY order_id, epoch
  ) ff ON ff.order_id = o.id AND ff.epoch = o.epoch`;
const AWAITING_PAYMENT = `(o.finance_managed = 1 AND o.payment = 'unpaid')`;
const DELIVERED_MARGIN = `(
    o.grand_total
    - o.primary_cost_total - o.lift_cost_total - o.free_gift_cost
    - o.delivery_fee - o.callcenter_fee - o.rto_fee
    - COALESCE(ff.fees, 0)
  )`;
const RETURN_LOSS = `(o.rto_fee + COALESCE(o.fees_total, 0))`;
exports.MARGIN_LOCAL_EXPR = generated_1.Prisma.raw(`(
  CASE
    WHEN o.status = 'delivered' THEN
      CASE WHEN ${AWAITING_PAYMENT} THEN 0 ELSE ${DELIVERED_MARGIN} END
    WHEN o.status = 'returned' THEN -${RETURN_LOSS}
    ELSE 0
  END
)`);
exports.MARGIN_BASE_EXPR = generated_1.Prisma.raw(`(
  CASE
    WHEN o.status = 'delivered' THEN
      CASE WHEN ${AWAITING_PAYMENT} THEN 0 ELSE ${DELIVERED_MARGIN} / o.exchange_rate END
    WHEN o.status = 'returned' THEN -${RETURN_LOSS} / o.exchange_rate
    ELSE 0
  END
)`);
exports.REVENUE_LOCAL_EXPR = generated_1.Prisma.raw('o.grand_total');
exports.REVENUE_BASE_EXPR = generated_1.Prisma.raw('(o.grand_total / o.exchange_rate)');
exports.HAS_UPCROSS_EXPR = generated_1.Prisma.raw(`EXISTS (SELECT 1 FROM order_items oix WHERE oix.order_id = o.id AND oix.kind IN ('up_sell','cross_sell'))`);
exports.UP_PCS_EXPR = generated_1.Prisma.raw(`(SELECT COALESCE(SUM(oiu.qty), 0) FROM order_items oiu WHERE oiu.order_id = o.id AND oiu.kind = 'up_sell')`);
exports.CROSS_PCS_EXPR = generated_1.Prisma.raw(`(SELECT COALESCE(SUM(oic.qty), 0) FROM order_items oic WHERE oic.order_id = o.id AND oic.kind = 'cross_sell')`);
exports.LIFT_LOCAL_EXPR = generated_1.Prisma.raw('(o.grand_total - o.primary_total)');
exports.LIFT_BASE_EXPR = generated_1.Prisma.raw('((o.grand_total - o.primary_total) / o.exchange_rate)');
exports.DENOM_IN = generated_1.Prisma.raw(`(o.status IN (${exports.DENOM_STATUSES.map((s) => `'${s}'`).join(',')}) AND o.type <> 'logistic')`);
exports.CONFIRMED_TREND_IN = generated_1.Prisma.raw(`(o.status IN ('confirmed','wfd','dip','delivered') OR (o.status = 'returned' AND o.type <> 'logistic'))`);
exports.HANDLED_NOT_PENDING = generated_1.Prisma.raw(`o.status <> 'pending'`);
//# sourceMappingURL=reports.sql.js.map
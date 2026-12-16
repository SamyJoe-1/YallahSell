/**
 * 098 regression — the two guarantees that make the private drop-shipping
 * profile safe to ship:
 *
 *   1. A drop-shipping order WITHOUT a private profile resolves its delivery /
 *      RTO / call-center legs from `country_fees` exactly as before.
 *   2. One WITH a private profile gets the PROFILE's amounts instead (replaced,
 *      never added), a switched-off phase is 0, and the service-fee accrual
 *      (`accrueFee`, keyed on fee_profile_id) charges it NOTHING extra.
 */
import { Prisma } from '../prisma/catalog/generated';
import { OrderApplyService, type ApplyContext } from './order-apply.service';

const D = (v: string | number) => new Prisma.Decimal(v);

function dropCtx(extra: Partial<ApplyContext> = {}): ApplyContext {
  return {
    id: 2001n,
    epoch: 1,
    type: 'drop_shipping',
    status: 'delivered',
    merchantId: 99n,
    countryId: 1,
    stockManaged: true,
    financeManaged: true,
    deductCost: true,
    feeFree: false,
    payment: 'paid',
    feeProfileId: null,
    primaryTotal: D(1000),
    deliveryFee: D(0),
    rtoFee: D(0),
    callcenterFee: D(0),
    currencyCode: 'USD',
    exchangeRate: D(1),
    ...extra,
  };
}

const COUNTRY_FEES = { deliveryFee: D(30), rtoFee: D(12), callcenterFee: D(9) };
const PROFILE = {
  details: {
    call_center: { 'order.confirmed': '4.00' },
    logistic: { 'order.delivered': '20.00', 'order.returned': '6.00' },
  },
};

function tx() {
  return {
    countryFee: { findUnique: jest.fn().mockResolvedValue(COUNTRY_FEES) },
    profileFee: { findUnique: jest.fn().mockResolvedValue(PROFILE) },
    orderItem: { findMany: jest.fn().mockResolvedValue([]) },
    productCountryOffer: { findUnique: jest.fn().mockResolvedValue(null) },
    orderFee: { create: jest.fn() },
  };
}

const svc = new OrderApplyService(
  null as never,
  null as never,
  null as never,
  null as never,
);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const legs = (t: unknown, c: ApplyContext) => (svc as any).resolveShipmentFees(t, c);

describe('resolveShipmentFees — default drop-shipping is untouched', () => {
  it('reads country_fees when there is no private profile', async () => {
    const t = tx();
    const r = await legs(t, dropCtx());
    expect(r.deliveryFee.toString()).toBe('30');
    expect(r.rtoFee.toString()).toBe('12');
    expect(r.callcenterFee.toString()).toBe('9');
    expect(t.profileFee.findUnique).not.toHaveBeenCalled();
  });

  it('treats an explicit null profile the same as an absent one', async () => {
    const t = tx();
    const r = await legs(t, dropCtx({ dropProfileId: null }));
    expect(r.deliveryFee.toString()).toBe('30');
    expect(t.profileFee.findUnique).not.toHaveBeenCalled();
  });
});

describe('resolveShipmentFees — private profile REPLACES the country legs', () => {
  it('uses the profile amounts, not country_fees', async () => {
    const t = tx();
    const r = await legs(t, dropCtx({ dropProfileId: 7 }));
    expect(r.deliveryFee.toString()).toBe('20');
    expect(r.rtoFee.toString()).toBe('6');
    expect(r.callcenterFee.toString()).toBe('4');
    expect(t.countryFee.findUnique).not.toHaveBeenCalled();
  });

  it('a switched-off call centre charges no call-center leg', async () => {
    const t = tx();
    const r = await legs(
      t,
      dropCtx({ dropProfileId: 7, callCenterOn: false, logisticOn: true }),
    );
    expect(r.callcenterFee.toString()).toBe('0');
    expect(r.deliveryFee.toString()).toBe('20');
  });
});

describe('accrueFee — a private-profile drop order is never double charged', () => {
  it('writes no service fee row because fee_profile_id stays null', async () => {
    const t = tx();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await svc.accrueFee(t as any, dropCtx({ dropProfileId: 7 }), 'order.delivered');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await svc.accrueFee(t as any, dropCtx({ dropProfileId: 7 }), 'order.confirmed');
    expect(t.orderFee.create).not.toHaveBeenCalled();
  });
});

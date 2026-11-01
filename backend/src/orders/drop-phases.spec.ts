import {
  BOTH_ON,
  holdsGoodsAndMoney,
  machineType,
  phasesValid,
  profileLegs,
} from './drop-phases';
import {
  canTransition,
  isBillingPoint,
  stockAppliesAt,
  type OrderType,
} from './order-status';

describe('machineType', () => {
  it('leaves the default drop-shipping order exactly as it was', () => {
    expect(machineType('drop_shipping', BOTH_ON)).toBe('drop_shipping');
  });

  it('never touches any other type, whatever the switches say', () => {
    for (const t of ['logistic', 'call_center', 'full_operation'] as OrderType[]) {
      expect(machineType(t, { callCenterOn: false, logisticOn: true })).toBe(t);
    }
  });

  it('logistics-only skips the call centre and gates stock at wfd', () => {
    const m = machineType('drop_shipping', { callCenterOn: false, logisticOn: true });
    expect(canTransition(m, 'pending', 'wfd')).toBe(true);
    expect(canTransition(m, 'pending', 'processing')).toBe(false);
    expect(stockAppliesAt(m)).toBe('wfd');
    expect(isBillingPoint(m, 'delivered')).toBe(true);
  });

  it('call-centre-only ends at confirmed and moves no goods', () => {
    const m = machineType('drop_shipping', { callCenterOn: true, logisticOn: false });
    expect(canTransition(m, 'confirmed', 'wfd')).toBe(false);
    expect(stockAppliesAt(m)).toBeNull();
    expect(isBillingPoint(m, 'confirmed')).toBe(true);
    expect(holdsGoodsAndMoney({ callCenterOn: true, logisticOn: false })).toBe(false);
  });

  it('refuses a profile with both phases off', () => {
    const off = { callCenterOn: false, logisticOn: false };
    expect(phasesValid(off)).toBe(false);
    expect(() => machineType('drop_shipping', off)).toThrow();
  });
});

describe('profileLegs', () => {
  const details = {
    call_center: { 'order.confirmed': '10.00' },
    logistic: { 'order.delivered': '20.00', 'order.returned': '5.00' },
  };

  it('maps the three legs from the profile document', () => {
    expect(profileLegs(details, BOTH_ON)).toEqual({
      callcenterFee: '10',
      deliveryFee: '20',
      rtoFee: '5',
    });
  });

  it('Fulfillment is charged with BOTH delivered and returned (owner: 2.5 + 19 = 21.5)', () => {
    const d = {
      logistic: {
        'order.fulfilled': '2.5',
        'order.delivered': '19',
        'order.returned': '6.50',
        'order.rto_unpacking': '1.25',
      },
    };
    const legs = profileLegs(d, { callCenterOn: false, logisticOn: true });
    expect(legs.deliveryFee).toBe('21.5');
    expect(legs.rtoFee).toBe('10.25'); // 6.5 + 2.5 + 1.25
    expect(legs.callcenterFee).toBe('0');
  });

  it('adds call-centre handling to the confirmed fee, exactly (no float drift)', () => {
    const d = { call_center: { 'order.confirmed': '0.1', 'order.handling': '0.2' } };
    expect(profileLegs(d, BOTH_ON).callcenterFee).toBe('0.3');
  });

  it('a switched-off phase charges nothing even if an amount is stored', () => {
    expect(profileLegs(details, { callCenterOn: false, logisticOn: true })).toEqual({
      callcenterFee: '0',
      deliveryFee: '20',
      rtoFee: '5',
    });
    expect(profileLegs(details, { callCenterOn: true, logisticOn: false })).toEqual({
      callcenterFee: '10',
      deliveryFee: '0',
      rtoFee: '0',
    });
  });

  it('a key that is absent is simply not charged', () => {
    expect(profileLegs({}, BOTH_ON)).toEqual({
      callcenterFee: '0',
      deliveryFee: '0',
      rtoFee: '0',
    });
    expect(profileLegs(null, BOTH_ON).deliveryFee).toBe('0');
  });
});

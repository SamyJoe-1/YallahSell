/**
 * The 2 up-sell : 1 free-gift ratio (044).
 */
import { giftUnitsAllowed, giftRatioError } from './free-gift-ratio';

describe('giftUnitsAllowed', () => {
  it('is floor(upSellUnits / 2)', () => {
    expect(giftUnitsAllowed(0)).toBe(0);
    expect(giftUnitsAllowed(1)).toBe(0);
    expect(giftUnitsAllowed(2)).toBe(1);
    expect(giftUnitsAllowed(3)).toBe(1);
    expect(giftUnitsAllowed(4)).toBe(2);
    expect(giftUnitsAllowed(9)).toBe(4);
  });

  it('never goes negative on a nonsense input', () => {
    expect(giftUnitsAllowed(-5)).toBe(0);
  });
});

describe('giftRatioError', () => {
  it('no up-sell → any gift is refused, with the "add an up-sell first" message', () => {
    expect(giftRatioError(0, 1)).toMatch(/add an up-sell first/);
  });

  it('2 up-sell units → exactly 1 gift unit is allowed', () => {
    expect(giftRatioError(2, 1)).toBeNull();
    expect(giftRatioError(2, 2)).toMatch(/allows 1 free-gift unit/);
  });

  it('4 up-sell units → up to 2 gift units', () => {
    expect(giftRatioError(4, 2)).toBeNull();
    expect(giftRatioError(4, 3)).toMatch(/allows 2 free-gift unit/);
  });

  it('names the current up-sell count in the over-limit message', () => {
    expect(giftRatioError(3, 2)).toMatch(/it has 3 up-sell unit/);
  });
});

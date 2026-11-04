import {
  countryAllowed,
  LandingGuardService,
  phoneKey,
} from './landing.guard.service';

describe('104 — abuse engine pure rules', () => {
  it('phoneKey normalises code + national number', () => {
    expect(phoneKey('+966', '0501234567')).toBe('966501234567');
    expect(phoneKey('966', '966501234567')).toBe('966501234567');
    expect(phoneKey('965', '55512345')).toBe('96555512345');
    expect(phoneKey('966', '12')).toBeNull();
  });

  it('countryAllowed: empty list or unknown visitor = allowed', () => {
    expect(countryAllowed(null, 'SA')).toBe(true);
    expect(countryAllowed([], 'SA')).toBe(true);
    expect(countryAllowed(['KW'], null)).toBe(true);
    expect(countryAllowed(['KW', 'SA'], 'SA')).toBe(true);
    expect(countryAllowed(['KW'], 'EG')).toBe(false);
    expect(countryAllowed(['kw'], 'KW')).toBe(true);
  });

  it('owner spec numbers', () => {
    expect(LandingGuardService.FREE_ATTEMPTS).toBe(3);
    expect(LandingGuardService.ORDERS_PER_PHONE_DAY).toBe(2);
    expect(LandingGuardService.BURST_PER_MINUTE).toBe(3);
    expect(LandingGuardService.BASE.phone_daily).toBe(72 * 3_600_000);
    expect(LandingGuardService.BASE.ip_burst).toBe(3_600_000);
    expect(LandingGuardService.SECOND_STRIKE_MS).toBe(7 * 24 * 3_600_000);
  });

  it('refusals carry the reason the storefront switches on', () => {
    expect(LandingGuardService.blocked().details).toEqual({
      reason: 'blocked',
    });
    expect(LandingGuardService.challenge().details).toEqual({
      reason: 'challenge',
    });
    expect(LandingGuardService.unavailable().details).toEqual({
      reason: 'unavailable',
    });
    expect(LandingGuardService.blocked().message).not.toMatch(/block/i);
  });
});

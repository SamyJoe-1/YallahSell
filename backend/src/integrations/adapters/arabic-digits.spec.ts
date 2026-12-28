import { normalisePhoneLoose } from '../../orders/phone';
import { cleanPhone } from './canonical-order';
import { sallaAdapter } from './salla.adapter';

/** Customers type phones on Arabic keyboards; the digits must survive intake. */
describe('Arabic digits in an integration phone', () => {
  it.each([
    ['٠٥٠١٢٣٤٥٦٧', '0501234567'],
    ['+٩٦٦ ٥٠ ١٢٣ ٤٥٦٧', '+966501234567'],
    ['۰۵۰۱۲۳۴۵۶۷', '0501234567'], // Persian / Urdu keyboard
    ['050123٤٥٦٧', '0501234567'], // mixed: used to be cut to 050123
    ['0501234567', '0501234567'],
  ])('cleanPhone(%s) is %s', (raw, expected) => {
    expect(cleanPhone(raw)).toBe(expected);
  });

  it('still returns null when there is no phone', () => {
    expect(cleanPhone('لا يوجد')).toBeNull();
  });

  it('detects the country code of an Arabic-digit number', () => {
    expect(normalisePhoneLoose(cleanPhone('٩٢٣٣٠٨٩٢٥٤٥٥')!, '966', ['966']).e164).toBe(
      '923308925455',
    );
  });

  it.each(['٥٠١٢٣٤٥٦٧', '50123٤٥٦٧'])('Salla mobile %s keeps every digit', (mobile) => {
    const order = sallaAdapter(
      { data: { customer: { mobile_code: '+٩٦٦', mobile }, items: [] } },
      { storefrontUrl: null },
    );
    expect(order.phone).toBe('+966501234567');
  });
});

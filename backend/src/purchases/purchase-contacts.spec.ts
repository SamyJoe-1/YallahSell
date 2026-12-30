import { AppException } from '../common/errors/app.exception';
import { ContactHider } from './purchase-contacts';

const alpha = {
  name: 'Alpha Trading',
  phone: '+966 50 111 2233',
  email: 'boss@alpha.test',
  bankDetails: {
    bankName: 'Canary Bank',
    accountName: 'Alpha Trading',
    accountNumber: '608010167519',
    swift: 'CNRYSARI',
    iban: 'SA03 8000 0000 6080 1016 7519',
  },
};
const kuwait = {
  name: 'Beta',
  phone: '+96555512345',
  email: null,
  bankDetails: null,
};
const hide = new ContactHider([alpha, kuwait]);

describe('ContactHider', () => {
  it.each([
    ['call +966501112233 now', 'call ****** now'],
    ['0501112233', '******'],
    ['501112233', '******'],
    ['00966 50-111-2233', '******'],
    ['+966 (0) 50 111 2233', '******'],
    ['٠٥٠١١١٢٢٣٣', '******'],
    ['tel:0501112233, Riyadh', 'tel:******, Riyadh'],
    ['55512345', '******'],
    ['BOSS@Alpha.test', '******'],
    ['to SA0380000000608010167519.', 'to ******.'],
    ['sa03 8000 0000 6080 1016 7519', '******'],
    ['acc 608010167519', 'acc ******'],
    ['receipt_Canary_Bank.pdf', 'receipt_******.pdf'],
    ['0501112233 or 55512345', '****** or ******'],
  ])('hides %s', (typed, shown) => expect(hide.text(typed)).toBe(shown));

  it.each([
    'Order 12, 500 units, 2026-12-30',
    'code 1501112233',
    'tracking 99501112233444',
    'Alpha Trading sent 40 boxes',
    'canaries',
    '',
  ])('leaves %s alone', (typed) => expect(hide.text(typed)).toBe(typed));

  it('hides nothing for someone who may see contacts', () => {
    expect(new ContactHider([]).text('+966501112233')).toBe('+966501112233');
  });

  it('keeps the bank name in a supplier name, never a number', () => {
    expect(hide.name('Canary Bank 0501112233')).toBe('Canary Bank ******');
  });

  it('reaches every text of a history line', () => {
    expect(
      hide.deep({ changes: { note: [null, 'x 0501112233'], qty: 5 } }),
    ).toEqual({ changes: { note: [null, 'x ******'], qty: 5 } });
  });

  describe('restore', () => {
    const real = 'call 0501112233 or 55512345, 9 to 5';
    it('puts the real values back around an edited text', () => {
      expect(hide.restore(real, 'call ****** or ******, 9 to 6 only')).toBe(
        'call 0501112233 or 55512345, 9 to 6 only',
      );
    });
    it('lets him replace all of it', () => {
      expect(hide.restore(real, 'no calls')).toBe('no calls');
      expect(hide.restore(real, null)).toBeNull();
      expect(hide.restore(real, undefined)).toBeUndefined();
    });
    it('refuses when it cannot know which one stayed', () => {
      expect(() => hide.restore(real, 'call ******')).toThrow(AppException);
    });
    it('matches each code of a list to its own', () => {
      expect(
        hide.restoreAll(['K1', '0501112233', '55512345'], ['******', 'K2']),
      ).toEqual(['0501112233', 'K2']);
      expect(() => hide.restoreAll(['K1'], ['******'])).toThrow(AppException);
    });
  });
});

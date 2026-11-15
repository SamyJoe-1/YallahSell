import { AppException } from '../errors/app.exception';
import { INVALID_PHONE_MESSAGE, requireValidPhone, resolvePhoneForSave } from './phone.guard';

describe('requireValidPhone', () => {
  it('returns E.164 for a dirty valid number', () => {
    expect(requireValidPhone({ raw: '+2001007415987', dialCode: '20', country: 'EG' })).toBe(
      '+201007415987',
    );
  });
  it('throws the one user-facing message, reason in details', () => {
    try {
      requireValidPhone({ raw: '01307415987', dialCode: '20', country: 'EG' });
      fail('should throw');
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).message).toBe(INVALID_PHONE_MESSAGE);
    }
  });
});

describe('resolvePhoneForSave', () => {
  it('empty → null', () => {
    expect(resolvePhoneForSave({ raw: '  ', dialCode: '20' })).toBeNull();
  });
  it('valid → cleaned E.164', () => {
    expect(resolvePhoneForSave({ raw: '01007415987', dialCode: '20', country: 'EG' })).toBe(
      '+201007415987',
    );
  });
  it('invalid but untouched legacy value → kept', () => {
    expect(
      resolvePhoneForSave({ raw: '123', dialCode: '20', current: '+20123' }),
    ).toBe('+20123');
  });
  it('invalid and changed → throws', () => {
    expect(() =>
      resolvePhoneForSave({ raw: '124', dialCode: '20', current: '+20123' }),
    ).toThrow(INVALID_PHONE_MESSAGE);
  });
});

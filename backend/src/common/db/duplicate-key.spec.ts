import { duplicateKeyIndex } from './duplicate-key';

// The exact shape Prisma 7 + the MariaDB adapter throws.
const dup = (index: string, value: string) => ({
  code: 'P2002',
  meta: {
    modelName: 'User',
    driverAdapterError: {
      name: 'DriverAdapterError',
      cause: {
        originalCode: '1062',
        originalMessage: `Duplicate entry '${value}' for key 'users.${index}'`,
        kind: 'UniqueConstraintViolation',
        constraint: { index },
      },
    },
  },
});

describe('duplicateKeyIndex', () => {
  it('names the index that was broken, whatever value was typed', () => {
    expect(duplicateKeyIndex(dup('users_email_key', 'username@x.com'))).toBe('users_email_key');
    expect(duplicateKeyIndex(dup('users_username_key', 'email'))).toBe('users_username_key');
  });

  it('still reads the older meta.target', () => {
    expect(duplicateKeyIndex({ code: 'P2002', meta: { target: 'users_email_key' } })).toBe('users_email_key');
  });

  it('is null for anything that is not a duplicate key', () => {
    expect(duplicateKeyIndex({ code: 'P2025' })).toBeNull();
    expect(duplicateKeyIndex(new Error('x'))).toBeNull();
    expect(duplicateKeyIndex(null)).toBeNull();
  });
});

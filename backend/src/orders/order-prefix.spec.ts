import { OrdersService } from './orders.service';
import {
  displayOrderId,
  normalizePrefix,
  prefixProblem,
  splitPrefixedId,
} from './order-prefix';
import { extractReference, referenceKeys } from '../qs-integration/qs-webhook.service';
import { qsWireReference } from '../qs-integration/qs-payload';

describe('prefixProblem — the owner\'s rules', () => {
  it.each(['C', 'CS', 'CS-', '1C', 'ab-c', 'C-1X', 'C1D', '-C'])(
    '%s is valid',
    (p) => expect(prefixProblem(p)).toBeNull(),
  );
  it.each([
    ['1', 'digits only'],
    ['12', 'digits only'],
    ['C1', 'ends with a digit'],
    ['1-', 'no letter'],
    ['-', 'no letter'],
    ['CEOWIJ', 'longer than 5'],
    ['CEO2IJFWS', 'longer than 5'],
    ['C C', 'space'],
    ['C_', 'underscore'],
    ['C#', 'symbol'],
    ['', 'empty'],
    // would turn into a number in the exported sheet
    ['0X', 'hex literal once an id is appended'],
    ['1E', 'exponent once an id is appended'],
    ['0b', 'binary literal'],
  ])('%s is refused (%s)', (p) => expect(prefixProblem(p)).not.toBeNull());
});

describe('normalizePrefix', () => {
  it('blank → none', () => {
    expect(normalizePrefix('')).toBeNull();
    expect(normalizePrefix('   ')).toBeNull();
    expect(normalizePrefix(null)).toBeNull();
    expect(normalizePrefix(undefined)).toBeNull();
  });
  it('trims', () => expect(normalizePrefix(' C ')).toBe('C'));
});

describe('displayOrderId', () => {
  it('prefix in FRONT of the id', () => {
    expect(displayOrderId(8000003n, 'C')).toBe('C8000003');
    expect(displayOrderId('8000003', 'CS-')).toBe('CS-8000003');
  });
  it('no prefix → the bare id, untouched', () => {
    expect(displayOrderId(8000003n, null)).toBe('8000003');
    expect(displayOrderId(8000003n, undefined)).toBe('8000003');
  });
});

describe('splitPrefixedId — only real prefix+id tokens', () => {
  it('splits on the trailing digit run', () => {
    expect(splitPrefixedId('C8000003')).toEqual({ prefix: 'C', id: 8000003n });
    expect(splitPrefixedId('CS-8000003')).toEqual({ prefix: 'CS-', id: 8000003n });
    expect(splitPrefixedId('1C8000003')).toEqual({ prefix: '1C', id: 8000003n });
    expect(splitPrefixedId('c8000003')).toEqual({ prefix: 'c', id: 8000003n });
  });
  it.each([
    '8000003', // plain id
    '0501234567', // phone
    '+966501234567',
    'QT-BC1009-1154', // SKU code
    'CS-260901-ABCD1234',
    'SA-17-MR-1032',
    '42-2', // an order id with an epoch suffix, not a prefix
    'Ahmed',
    'C',
    '',
    'CEOWIJ8000003', // prefix longer than 5
    'C8000003x',
  ])('%s is NOT a prefixed id', (t) => expect(splitPrefixedId(t)).toBeNull());
});

describe('QS reference', () => {
  it('goes out as prefix + id; bare when no prefix', () => {
    expect(qsWireReference(8000003n, 'C')).toBe('C8000003');
    expect(qsWireReference(8000003n)).toBe('8000003');
    expect(qsWireReference(8000003n, null)).toBe('8000003');
  });
  it('the webhook echo is looked up as itself AND with the prefix dropped', () => {
    const body = (r: string): unknown => ({ referenceNumber: r });
    expect(extractReference(body('C8000003'))).toBe('C8000003'); // raw, unchanged
    expect(referenceKeys('C8000003')).toEqual(['C8000003', '8000003']);
    expect(referenceKeys('CS-8000003')).toEqual(['CS-8000003', '8000003']);
    expect(referenceKeys('8000003')).toEqual(['8000003', '8000003']);
    expect(referenceKeys('8000003-2')).toEqual(['8000003-2', '8000003-2']);
    expect(referenceKeys(null)).toEqual([null, null]);
    expect(extractReference({})).toBeNull();
  });
});

/**
 * The search arm for "C8000003" tokens. Profiles: 1 → "C", 2 → "CS-", 3 → "C"
 * (two profiles may share a prefix), 4 → no prefix.
 */
describe('OrdersService.prefixedIdClauses', () => {
  const prefixes = new Map<number, string>([
    [1, 'C'],
    [2, 'CS-'],
    [3, 'C'],
  ]);
  const run = (term: string | null | undefined, map = prefixes): Promise<any[]> =>
    (
      OrdersService.prototype as unknown as {
        prefixedIdClauses(this: unknown, t?: string | null): Promise<unknown[]>;
      }
    ).prefixedIdClauses.call({ prefixMap: async () => map }, term) as Promise<any[]>;

  it('one token → id AND a profile carrying that prefix', async () => {
    expect(await run('C8000003')).toEqual([
      {
        id: { in: [8000003n] },
        OR: [{ feeProfileId: { in: [1, 3] } }, { dropProfileId: { in: [1, 3] } }],
      },
    ]);
  });

  it('is case-insensitive on the prefix', async () => {
    expect(await run('c8000003')).toEqual(await run('C8000003'));
  });

  it('bulk: C8000001 C8000002 C8000003 C8000004 → ONE clause with all four ids', async () => {
    const out = await run('C8000001 C8000002 C8000003 C8000004');
    expect(out).toHaveLength(1);
    expect(out[0].id.in).toEqual([8000001n, 8000002n, 8000003n, 8000004n]);
  });

  it('bulk accepts commas and newlines, and de-dupes', async () => {
    const out = await run('C8000001,C8000002\nC8000001');
    expect(out[0].id.in).toEqual([8000001n, 8000002n]);
  });

  it('different prefixes in one paste → one clause per prefix', async () => {
    const out = await run('C8000001 CS-9000001 C8000002');
    expect(out).toHaveLength(2);
    expect(out[0].id.in).toEqual([8000001n, 8000002n]);
    expect(out[1].id.in).toEqual([9000001n]);
    expect(out[1].OR[0]).toEqual({ feeProfileId: { in: [2] } });
  });

  it('a prefix no profile owns matches nothing', async () => {
    expect(await run('ZZ8000003')).toEqual([]);
  });

  it('adds NOTHING for plain ids, phones, AWBs, SKU codes, names, references', async () => {
    for (const t of [
      '8000003',
      '8000001 8000002 8000003 8000004',
      '0501234567',
      '+966 50 123 4567',
      'QS12345678',
      'QT-BC1009-1154',
      'SA-17-MR-1032 SA-17-NP-1033',
      'Ahmed',
      'Samy Joe',
      '1011-2',
      '',
      '   ',
      null,
      undefined,
    ]) {
      expect(await run(t)).toEqual([]);
    }
  });

  it('no profile has a prefix → no arm at all', async () => {
    expect(await run('C8000003', new Map())).toEqual([]);
  });

  it('a mixed paste keeps the prefixed tokens and ignores the rest', async () => {
    const out = await run('C8000001 8000002 QS12345678 Ahmed');
    expect(out).toHaveLength(1);
    expect(out[0].id.in).toEqual([8000001n]);
  });
});

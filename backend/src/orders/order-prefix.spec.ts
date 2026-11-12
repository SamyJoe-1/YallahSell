import { OrdersService } from './orders.service';
import {
  displayOrderId,
  normalizePrefix,
  normalizeSuffix,
  prefixProblem,
  suffixProblem,
  splitPrefixedId,
  splitSuffixedId,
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

describe('suffixProblem — the owner\'s rules', () => {
  it.each(['-SA', 'SA', 'X', 'AB-', '-C', 'A1B'])(
    '%s is valid',
    (s) => expect(suffixProblem(s)).toBeNull(),
  );
  it.each([
    ['1', 'digits only'],
    ['12', 'digits only'],
    ['A1', 'ends with a digit'],
    ['1-', 'no letter'],
    ['-', 'no letter'],
    ['CEOWIJ', 'longer than 5'],
    ['', 'empty'],
    ['0X', 'hex literal once an id is appended'],
    ['1E', 'exponent once an id is appended'],
    ['0b', 'binary literal'],
  ])('%s is refused (%s)', (s) => expect(suffixProblem(s)).not.toBeNull());
});

describe('normalizeSuffix', () => {
  it('blank → none', () => {
    expect(normalizeSuffix('')).toBeNull();
    expect(normalizeSuffix('   ')).toBeNull();
    expect(normalizeSuffix(null)).toBeNull();
    expect(normalizeSuffix(undefined)).toBeNull();
  });
  it('trims', () => expect(normalizeSuffix(' -SA ')).toBe('-SA'));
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
  it('suffix AFTER the id', () => {
    expect(displayOrderId(8000003n, null, '-SA')).toBe('8000003-SA');
    expect(displayOrderId(8000003n, 'C', '-SA')).toBe('C8000003-SA');
  });
  it('no suffix → same as before', () => {
    expect(displayOrderId(8000003n, 'C', null)).toBe('C8000003');
    expect(displayOrderId(8000003n, 'C', undefined)).toBe('C8000003');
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

describe('splitSuffixedId — only real id+suffix tokens', () => {
  it('splits on the leading digit run', () => {
    expect(splitSuffixedId('8000003-SA')).toEqual({ id: 8000003n, suffix: '-SA' });
    expect(splitSuffixedId('8000003X')).toEqual({ id: 8000003n, suffix: 'X' });
    expect(splitSuffixedId('8000003SA')).toEqual({ id: 8000003n, suffix: 'SA' });
  });
  it.each([
    '8000003', // plain id — no suffix
    'C8000003', // has a prefix, no suffix
    '8000003A1', // suffix ends with a digit
    '8000003TOOLNG', // suffix longer than 5
    'Ahmed',
    '',
  ])('%s is NOT a suffixed id', (t) => expect(splitSuffixedId(t)).toBeNull());
});

describe('QS reference', () => {
  it('goes out as prefix + id + suffix; bare when neither', () => {
    expect(qsWireReference(8000003n, 'C')).toBe('C8000003');
    expect(qsWireReference(8000003n)).toBe('8000003');
    expect(qsWireReference(8000003n, null)).toBe('8000003');
    expect(qsWireReference(8000003n, null, '-SA')).toBe('8000003-SA');
    expect(qsWireReference(8000003n, 'C', '-SA')).toBe('C8000003-SA');
    expect(qsWireReference(8000003n, 'C', null)).toBe('C8000003');
  });
  it('the webhook echo is looked up as itself AND with prefix/suffix stripped', () => {
    const body = (r: string): unknown => ({ referenceNumber: r });
    expect(extractReference(body('C8000003'))).toBe('C8000003'); // raw, unchanged
    expect(referenceKeys('C8000003')).toEqual(['C8000003', '8000003']);
    expect(referenceKeys('CS-8000003')).toEqual(['CS-8000003', '8000003']);
    expect(referenceKeys('8000003')).toEqual(['8000003', '8000003']);
    expect(referenceKeys('8000003-2')).toEqual(['8000003-2', '8000003-2']);
    // suffix variants
    expect(referenceKeys('8000003-SA')).toEqual(['8000003-SA', '8000003']);
    expect(referenceKeys('C8000003-SA')).toEqual(['C8000003-SA', '8000003']);
    expect(referenceKeys(null)).toEqual([null, null]);
    expect(extractReference({})).toBeNull();
  });
});

/**
 * Search clauses for decorated order IDs. Profiles 1 and 3 share prefix C;
 * profile 2 has CS-; profile 4 has neither decoration.
 */
describe('OrdersService.decoratedIdClauses', () => {
  const prefixes = new Map<number, { prefix: string | null; suffix: string | null }>([
    [1, { prefix: 'C', suffix: null }],
    [2, { prefix: 'CS-', suffix: '-SA' }],
    [3, { prefix: 'C', suffix: null }],
  ]);
  const run = (term: string | null | undefined, map = prefixes): Promise<any[]> =>
    (
      OrdersService.prototype as unknown as {
        decoratedIdClauses(this: unknown, t?: string | null): Promise<unknown[]>;
      }
    ).decoratedIdClauses.call({ prefixMap: async () => map }, term) as Promise<any[]>;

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

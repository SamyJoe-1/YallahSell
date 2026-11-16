import { extraObject } from './api-access.data.service';

describe('extraObject', () => {
  it('reads a parsed object and a JSON string alike, stringifying values and dropping nulls', () => {
    const raw = { source: 'custom', 'National Address': 'ABCD1234', duplicate_of: 35298, gone: null };
    const want = { source: 'custom', 'National Address': 'ABCD1234', duplicate_of: '35298' };
    expect(extraObject(raw)).toEqual(want);
    expect(extraObject(JSON.stringify(raw))).toEqual(want);
  });

  it('returns {} for empty, malformed and non-object content', () => {
    for (const bad of [null, undefined, '', 'not json', '[1,2]', 5, []]) expect(extraObject(bad)).toEqual({});
  });
});

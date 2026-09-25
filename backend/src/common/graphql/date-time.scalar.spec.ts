import { Kind } from 'graphql';
import { logContext } from '../../logging/log-context';
import { DateTimeScalar } from './date-time.scalar';

const scalar = new DateTimeScalar();
const inZone = <T>(tz: string | undefined, fn: () => T): T =>
  logContext.run({ tz }, fn);

describe('DateTimeScalar input', () => {
  it('reads a naive picker string in the caller zone, whatever the server zone', () => {
    inZone('Africa/Cairo', () => {
      expect(scalar.parseValue('2026-09-25 15:00').toISOString()).toBe(
        '2026-09-25T12:00:00.000Z',
      );
      expect(
        scalar
          .parseLiteral({ kind: Kind.STRING, value: '2026-09-25 15:00' })
          ?.toISOString(),
      ).toBe('2026-09-25T12:00:00.000Z');
    });
  });

  it('leaves explicit-instant, date-only and epoch input untouched', () => {
    inZone('Africa/Cairo', () => {
      expect(scalar.parseValue('2026-09-25T13:00:00.000Z').toISOString()).toBe(
        '2026-09-25T13:00:00.000Z',
      );
      expect(scalar.parseValue('2026-09-25').toISOString()).toBe(
        '2026-09-25T00:00:00.000Z',
      );
      expect(scalar.parseValue(1_790_000_000_000).getTime()).toBe(1_790_000_000_000);
    });
  });

  it('falls back to the legacy parse with no header, outside a request, or with a bad zone', () => {
    const legacy = new Date('2026-09-25 15:00').toISOString();
    expect(inZone(undefined, () => scalar.parseValue('2026-09-25 15:00').toISOString())).toBe(legacy);
    expect(scalar.parseValue('2026-09-25 15:00').toISOString()).toBe(legacy);
    // A zone that slipped past validation must not break the request.
    expect(inZone('Mars/Base', () => scalar.parseValue('2026-09-25 15:00').toISOString())).toBe(legacy);
  });

  it('still serialises exactly as before', () => {
    expect(scalar.serialize(new Date('2026-09-25T12:00:00Z'))).toBe('2026-09-25T12:00:00.000Z');
    expect(scalar.serialize('2026-09-25T12:00:00Z')).toBe('2026-09-25T12:00:00.000Z');
    expect(scalar.serialize(null)).toBeNull();
  });
});

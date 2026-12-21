/**
 * City + area checkpoint on the way to `confirmed` and `wfd`. Drives the real
 * `transition` against a fake transaction, so what is proved is that the gate
 * sits ON the path, not just that the helper works.
 */
import { OrderMutationsService } from './order-mutations.service';

type Fake = {
  status: string;
  clientCityId: bigint | null;
  clientAreaId: bigint | null;
  cityHasAreas: boolean;
};

function build(f: Fake) {
  const moved: string[] = [];
  const order = {
    id: 1n,
    epoch: 0,
    type: 'full_operation',
    status: f.status,
    callCenterOn: true,
    logisticOn: true,
    clientPhone: '0500000000',
    clientAddress: 'Street 1',
    clientCity: 'Free text city',
    clientCityId: f.clientCityId,
    clientAreaId: f.clientAreaId,
    countryId: 1n,
    grandTotal: { lessThanOrEqualTo: () => false },
    finalTotal: null,
  };
  const tx = {
    order: {
      findFirst: async () => order,
      updateMany: async () => {
        moved.push('moved');
        throw new Error('STOP_AFTER_GATE'); // gate passed: abort the rest
      },
    },
    area: { findFirst: async () => (f.cityHasAreas ? { id: 9n } : null) },
  };
  const svc = Object.create(OrderMutationsService.prototype) as any;
  svc.gates = { active: async () => null };
  svc.actorLabels = { labelFor: async () => 'tester' };
  svc.db = { $transaction: (cb: (t: unknown) => unknown) => cb(tx) };
  return { svc: svc as OrderMutationsService, moved };
}

async function run(f: Fake, to: 'confirmed' | 'wfd') {
  const { svc, moved } = build(f);
  try {
    await svc.transition(1n, to, 1n);
    return { err: null as string | null, moved };
  } catch (e) {
    return { err: (e as Error).message, moved };
  }
}

describe('place gate (city + area) on confirm / WFD', () => {
  const none = { clientCityId: null, clientAreaId: null, cityHasAreas: true };

  it.each([
    ['processing', 'confirmed', 'Cannot confirm'],
    ['confirmed', 'wfd', 'Cannot move to WFD'],
  ] as const)('%s → %s refused without a city', async (status, to, msg) => {
    const r = await run({ ...none, status }, to);
    expect(r.err).toContain(msg);
    expect(r.err).toContain('city');
    expect(r.moved).toHaveLength(0);
  });

  it('refuses a city with areas but no area', async () => {
    const r = await run({ status: 'processing', clientCityId: 5n, clientAreaId: null, cityHasAreas: true }, 'confirmed');
    expect(r.err).toContain('set the area first');
    expect(r.moved).toHaveLength(0);
    const w = await run({ status: 'confirmed', clientCityId: 5n, clientAreaId: null, cityHasAreas: true }, 'wfd');
    expect(w.err).toContain('set the area first');
  });

  it('lets a city with NO areas through (nothing to pick)', async () => {
    const r = await run({ status: 'confirmed', clientCityId: 5n, clientAreaId: null, cityHasAreas: false }, 'wfd');
    expect(r.err).toBe('STOP_AFTER_GATE');
    expect(r.moved).toHaveLength(1);
  });

  it('lets city + area through to the status write', async () => {
    for (const [status, to] of [['processing', 'confirmed'], ['confirmed', 'wfd']] as const) {
      const r = await run({ status, clientCityId: 5n, clientAreaId: 7n, cityHasAreas: true }, to);
      expect(r.err).toBe('STOP_AFTER_GATE');
    }
  });
});

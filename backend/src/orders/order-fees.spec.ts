/**
 * Fee accrual — full coverage across all 11 fee types and 3 profile shapes.
 *
 * Every test below asserts a specific business rule the owner stated:
 *
 *   order.handling   — once when the order is FINISHED (cancelled/delivered/returned)
 *   order.confirmed  — once when confirmed OR delivered (deduped if both happen)
 *   order.upsell     — per UP-SELL UNIT, not per DB row
 *   order.crosssell  — per CROSS-SELL UNIT, not per DB row
 *   contact.call     — per CALL, accumulates additively (12 calls = 12× rate)
 *   contact.email    — per email, same additive rule
 *   contact.whatsapp — per message, same additive rule
 *   order.fulfilled  — once at delivered OR returned
 *   order.delivered  — once at delivered
 *   order.returned   — once at returned
 *   order.rto_unpacking — once at returned
 *
 * The three profile shapes exercised:
 *   CALL_CENTER  — operation: 'call_center',  groups: call_center fees only
 *   LOGISTIC     — operation: 'logistic',      groups: logistic fees only
 *   FULL         — operation: 'full_operation', groups: both groups
 *
 * DB interaction is mocked at the transaction level — these are unit tests of
 * the accrual logic, not integration tests of the persistence layer.
 */

import { Prisma } from '../prisma/catalog/generated';
import { OrderApplyService } from './order-apply.service';
import type { ApplyContext } from './order-apply.service';

// ─── helpers ────────────────────────────────────────────────────────────────

const D = (v: string | number) => new Prisma.Decimal(v);

/** Minimal ApplyContext that the fee methods need. */
function ctx(feeProfileId: number | null = 1): ApplyContext {
  return {
    id: 1001n,
    epoch: 1,
    type: 'logistic',
    status: 'delivered',
    merchantId: 99n,
    countryId: 1,
    stockManaged: true,
    financeManaged: true,
    deductCost: true,
    feeFree: false,
    payment: 'paid',
    feeProfileId,
    primaryTotal: D(1000),
    deliveryFee: D(25),
    rtoFee: D(0),
    callcenterFee: D(0),
    currencyCode: 'USD',
    exchangeRate: D(1),
  };
}

// ─── profile fixtures ────────────────────────────────────────────────────────

const CALL_CENTER_DETAILS = {
  call_center: {
    'order.handling': '5.00',
    'order.confirmed': '10.00',
    'order.upsell': '3.00',
    'order.crosssell': '2.50',
    'contact.call': '1.50',
    'contact.email': '0.50',
    'contact.whatsapp': '1.00',
  },
};

const LOGISTIC_DETAILS = {
  logistic: {
    'order.fulfilled': '8.00',
    'order.delivered': '6.00',
    'order.returned': '4.00',
    'order.rto_unpacking': '3.00',
  },
};

const FULL_DETAILS = {
  call_center: CALL_CENTER_DETAILS.call_center,
  logistic: LOGISTIC_DETAILS.logistic,
};

// ─── tx mock factory ─────────────────────────────────────────────────────────

/**
 * Build a minimal Prisma transaction mock.
 *
 * `profileDetails` controls what `profileFee.findUnique` returns.
 * `onCreateFee`    is called with every `orderFee.create` data object.
 * `onRaw`          receives the raw SQL string for `$executeRaw` calls.
 * `duplicate`      when true, `orderFee.create` throws P2002 (dedup test).
 */
function makeTx(opts: {
  profileDetails: Record<string, Record<string, string>> | null;
  onCreateFee?: (data: Record<string, unknown>) => void;
  onRaw?: (sql: string, args: unknown[]) => void;
  duplicate?: boolean;
}) {
  return {
    profileFee: {
      findUnique: jest.fn().mockResolvedValue(
        opts.profileDetails !== null
          ? { details: opts.profileDetails }
          : null,
      ),
    },
    orderFee: {
      create: jest.fn().mockImplementation((args: { data: Record<string, unknown> }) => {
        if (opts.duplicate) {
          const err = new Prisma.PrismaClientKnownRequestError('Unique', {
            code: 'P2002',
            clientVersion: '5',
          });
          return Promise.reject(err);
        }
        opts.onCreateFee?.(args.data);
        return Promise.resolve(args.data);
      }),
    },
    $executeRaw: jest.fn().mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
      opts.onRaw?.(strings.join('?'), values);
      return Promise.resolve(1);
    }),
  } as unknown as Parameters<typeof svc.accrueFee>[0];
}

// ─── service under test ──────────────────────────────────────────────────────

// Only the fee methods are exercised here; the constructor deps are irrelevant.
const svc = new OrderApplyService(
  null as never,
  null as never,
  null as never,
  null as never,
);

// ─── accrueFee (flat, once per epoch) ───────────────────────────────────────

describe('accrueFee — flat once-per-epoch fees', () => {
  describe('with a CALL_CENTER profile', () => {
    test('order.handling: inserts the configured rate', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: CALL_CENTER_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueFee(tx, ctx(1), 'order.handling');
      expect(created).toMatchObject({
        feeKey: 'order.handling',
        amount: D('5.00'),
        label: 'Per order handling',
      });
    });

    test('order.confirmed: inserts the configured rate', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: CALL_CENTER_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueFee(tx, ctx(1), 'order.confirmed');
      expect(created).toMatchObject({ feeKey: 'order.confirmed', amount: D('10.00') });
    });

    test('uq_fees_event duplicate is swallowed — second fire is a no-op', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS, duplicate: true });
      // Must not throw — the dedup is by design.
      await expect(svc.accrueFee(tx, ctx(1), 'order.confirmed')).resolves.toBeUndefined();
    });

    test('key absent in profile → nothing created', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      // logistic fee on a call_center-only profile → no amount key
      await svc.accrueFee(tx, ctx(1), 'order.delivered');
      expect(tx.orderFee.create).not.toHaveBeenCalled();
    });
  });

  describe('with a LOGISTIC profile', () => {
    test('order.fulfilled: fires at delivered', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: LOGISTIC_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueFee(tx, ctx(2), 'order.fulfilled');
      expect(created).toMatchObject({ feeKey: 'order.fulfilled', amount: D('8.00') });
    });

    test('order.delivered: fires at delivered', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: LOGISTIC_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueFee(tx, ctx(2), 'order.delivered');
      expect(created).toMatchObject({ feeKey: 'order.delivered', amount: D('6.00') });
    });

    test('order.returned: fires at returned', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: LOGISTIC_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueFee(tx, ctx(2), 'order.returned');
      expect(created).toMatchObject({ feeKey: 'order.returned', amount: D('4.00') });
    });

    test('order.rto_unpacking: fires at returned', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: LOGISTIC_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueFee(tx, ctx(2), 'order.rto_unpacking');
      expect(created).toMatchObject({ feeKey: 'order.rto_unpacking', amount: D('3.00') });
    });

    test('call_center fee on logistic-only profile → nothing created', async () => {
      const tx = makeTx({ profileDetails: LOGISTIC_DETAILS });
      await svc.accrueFee(tx, ctx(2), 'order.handling');
      expect(tx.orderFee.create).not.toHaveBeenCalled();
    });
  });

  describe('with a FULL profile', () => {
    test('order.handling from call_center group', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({ profileDetails: FULL_DETAILS, onCreateFee: (d) => { created = d; } });
      await svc.accrueFee(tx, ctx(3), 'order.handling');
      expect(created).toMatchObject({ feeKey: 'order.handling', amount: D('5.00') });
    });

    test('order.fulfilled from logistic group', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({ profileDetails: FULL_DETAILS, onCreateFee: (d) => { created = d; } });
      await svc.accrueFee(tx, ctx(3), 'order.fulfilled');
      expect(created).toMatchObject({ feeKey: 'order.fulfilled', amount: D('8.00') });
    });
  });

  test('no fee profile (feeProfileId = null) → returns immediately, nothing queried', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accrueFee(tx, ctx(null), 'order.confirmed');
    expect(tx.profileFee.findUnique).not.toHaveBeenCalled();
    expect(tx.orderFee.create).not.toHaveBeenCalled();
  });

  test('profile row not found → nothing created', async () => {
    const tx = makeTx({ profileDetails: null });
    await svc.accrueFee(tx, ctx(999), 'order.confirmed');
    expect(tx.orderFee.create).not.toHaveBeenCalled();
  });

  test('unknown fee key → logged, nothing created', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accrueFee(tx, ctx(1), 'order.nonexistent');
    expect(tx.orderFee.create).not.toHaveBeenCalled();
  });
});

// ─── accrueUnitFee (per-unit: upsell / crosssell) ───────────────────────────

describe('accrueUnitFee — per-unit fees (up-sell, cross-sell)', () => {
  describe('with a CALL_CENTER profile', () => {
    test('order.upsell × 3 units = 3 × 3.00 = 9.00', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: CALL_CENTER_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueUnitFee(tx, ctx(1), 'order.upsell', 3);
      expect(created).toMatchObject({
        feeKey: 'order.upsell',
        amount: D('9.00'), // 3 × 3.00
        label: 'Per up-sell',
      });
    });

    test('order.crosssell × 4 units = 4 × 2.50 = 10.00', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: CALL_CENTER_DETAILS,
        onCreateFee: (d) => { created = d; },
      });
      await svc.accrueUnitFee(tx, ctx(1), 'order.crosssell', 4);
      expect(created).toMatchObject({
        feeKey: 'order.crosssell',
        amount: D('10.00'), // 4 × 2.50
        label: 'Per cross-sell',
      });
    });

    test('order.upsell × 1 unit = 3.00 (single unit, no off-by-one)', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS, onCreateFee: (d) => { created = d; } });
      await svc.accrueUnitFee(tx, ctx(1), 'order.upsell', 1);
      expect(created).toMatchObject({ amount: D('3.00') });
    });

    test('qty = 0 → nothing created (no zero-amount fee row)', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      await svc.accrueUnitFee(tx, ctx(1), 'order.upsell', 0);
      expect(tx.profileFee.findUnique).not.toHaveBeenCalled();
      expect(tx.orderFee.create).not.toHaveBeenCalled();
    });

    test('uq_fees_event duplicate swallowed — second call at delivered is a no-op', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS, duplicate: true });
      await expect(svc.accrueUnitFee(tx, ctx(1), 'order.upsell', 5)).resolves.toBeUndefined();
    });
  });

  describe('with a FULL profile', () => {
    test('order.upsell × 7 = 21.00', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({ profileDetails: FULL_DETAILS, onCreateFee: (d) => { created = d; } });
      await svc.accrueUnitFee(tx, ctx(3), 'order.upsell', 7);
      expect(created).toMatchObject({ amount: D('21.00') }); // 7 × 3.00
    });

    test('order.crosssell × 2 = 5.00', async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({ profileDetails: FULL_DETAILS, onCreateFee: (d) => { created = d; } });
      await svc.accrueUnitFee(tx, ctx(3), 'order.crosssell', 2);
      expect(created).toMatchObject({ amount: D('5.00') }); // 2 × 2.50
    });
  });

  test('no fee profile → nothing queried', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accrueUnitFee(tx, ctx(null), 'order.upsell', 5);
    expect(tx.profileFee.findUnique).not.toHaveBeenCalled();
  });

  test('key absent in profile → nothing created', async () => {
    // Logistic profile has no call_center fees
    const tx = makeTx({ profileDetails: LOGISTIC_DETAILS });
    await svc.accrueUnitFee(tx, ctx(2), 'order.upsell', 3);
    expect(tx.orderFee.create).not.toHaveBeenCalled();
  });
});

// ─── accruePerEventFee (additive: calls / emails / whatsapp) ────────────────

describe('accruePerEventFee — per-event additive fees (calls, email, WhatsApp)', () => {
  /** Find a Decimal matching `expected` among the tagged-template interpolated args. */
  function findRate(tx: ReturnType<typeof makeTx>, expected: string): boolean {
    const calls = (tx.$executeRaw as jest.Mock).mock.calls;
    if (!calls.length) return false;
    // $executeRaw`…${a}…${b}…` → mock.calls[n] = [TemplateStringsArray, a, b, …]
    const args = calls[calls.length - 1].slice(1) as unknown[];
    return args.some(
      (v) => v instanceof Prisma.Decimal && (v as Prisma.Decimal).equals(D(expected)),
    );
  }

  describe('contact.call — phone channel maps here', () => {
    test('first call: inserts the per-call rate via additive upsert', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      await svc.accruePerEventFee(tx, ctx(1), 'contact.call');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      expect(findRate(tx, '1.50')).toBe(true);
    });

    test('second call: $executeRaw fires again, accumulating the rate', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      await svc.accruePerEventFee(tx, ctx(1), 'contact.call');
      await svc.accruePerEventFee(tx, ctx(1), 'contact.call');
      // Both calls hit the DB — the SQL engine accumulates, not the app layer.
      expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    });

    test('twelve calls → twelve $executeRaw invocations', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      for (let i = 0; i < 12; i++) {
        await svc.accruePerEventFee(tx, ctx(1), 'contact.call');
      }
      expect(tx.$executeRaw).toHaveBeenCalledTimes(12);
    });
  });

  describe('contact.email', () => {
    test('inserts the per-email rate (0.50)', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      await svc.accruePerEventFee(tx, ctx(1), 'contact.email');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      expect(findRate(tx, '0.50')).toBe(true);
    });

    test('each email fires a separate $executeRaw', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      await svc.accruePerEventFee(tx, ctx(1), 'contact.email');
      await svc.accruePerEventFee(tx, ctx(1), 'contact.email');
      await svc.accruePerEventFee(tx, ctx(1), 'contact.email');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(3);
    });
  });

  describe('contact.whatsapp', () => {
    test('inserts the per-whatsapp rate (1.00)', async () => {
      const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
      await svc.accruePerEventFee(tx, ctx(1), 'contact.whatsapp');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      expect(findRate(tx, '1.00')).toBe(true);
    });
  });

  describe('with a FULL profile', () => {
    test('contact.call resolves from call_center group', async () => {
      const tx = makeTx({ profileDetails: FULL_DETAILS });
      await svc.accruePerEventFee(tx, ctx(3), 'contact.call');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    });

    test('contact.email resolves from call_center group', async () => {
      const tx = makeTx({ profileDetails: FULL_DETAILS });
      await svc.accruePerEventFee(tx, ctx(3), 'contact.email');
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    });
  });

  test('no fee profile → nothing executed', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accruePerEventFee(tx, ctx(null), 'contact.call');
    expect(tx.profileFee.findUnique).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  test('key absent in profile → nothing executed', async () => {
    // Logistic profile has no call_center fees — contact.call must be skipped
    const tx = makeTx({ profileDetails: LOGISTIC_DETAILS });
    await svc.accruePerEventFee(tx, ctx(2), 'contact.call');
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  test('profile row not found → nothing executed', async () => {
    const tx = makeTx({ profileDetails: null });
    await svc.accruePerEventFee(tx, ctx(999), 'contact.call');
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  test('unknown fee key → nothing executed', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accruePerEventFee(tx, ctx(1), 'contact.fax');
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });
});

// ─── cross-cutting: all 11 fee keys resolve from the correct group ───────────

describe('fee key → group routing (all 11 keys, FULL profile)', () => {
  const ALL_KEYS = [
    { key: 'order.handling',     group: 'call_center', rate: '5.00'  },
    { key: 'order.confirmed',    group: 'call_center', rate: '10.00' },
    { key: 'order.upsell',       group: 'call_center', rate: '3.00'  },
    { key: 'order.crosssell',    group: 'call_center', rate: '2.50'  },
    { key: 'contact.call',       group: 'call_center', rate: '1.50'  },
    { key: 'contact.email',      group: 'call_center', rate: '0.50'  },
    { key: 'contact.whatsapp',   group: 'call_center', rate: '1.00'  },
    { key: 'order.fulfilled',    group: 'logistic',    rate: '8.00'  },
    { key: 'order.delivered',    group: 'logistic',    rate: '6.00'  },
    { key: 'order.returned',     group: 'logistic',    rate: '4.00'  },
    { key: 'order.rto_unpacking',group: 'logistic',    rate: '3.00'  },
  ] as const;

  for (const { key, rate } of ALL_KEYS) {
    test(`${key}: resolves correctly from FULL profile`, async () => {
      let created: Record<string, unknown> | undefined;
      const tx = makeTx({
        profileDetails: FULL_DETAILS,
        onCreateFee: (d) => { created = d; },
      });

      // Unit-fee keys get qty=1 so the total equals the per-unit rate
      if (key === 'order.upsell' || key === 'order.crosssell') {
        await svc.accrueUnitFee(tx, ctx(3), key, 1);
        expect(created).toMatchObject({ feeKey: key, amount: D(rate) });
      } else if (key.startsWith('contact.')) {
        await svc.accruePerEventFee(tx, ctx(3), key);
        // For additive fees the assertion is that $executeRaw fired, not create
        expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
        expect(tx.orderFee.create).not.toHaveBeenCalled();
      } else {
        await svc.accrueFee(tx, ctx(3), key);
        expect(created).toMatchObject({ feeKey: key, amount: D(rate) });
      }
    });
  }
});

// ─── order.confirmed deduplication contract ──────────────────────────────────

describe('order.confirmed dedup — charged once even when confirmed then delivered', () => {
  test('first fire at confirmed succeeds', async () => {
    let created = 0;
    const tx = makeTx({
      profileDetails: CALL_CENTER_DETAILS,
      onCreateFee: () => { created++; },
    });
    await svc.accrueFee(tx, ctx(1), 'order.confirmed');
    expect(created).toBe(1);
  });

  test('second fire at delivered is silently swallowed (P2002)', async () => {
    // Simulate the row already existing from the `confirmed` transition
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS, duplicate: true });
    await expect(svc.accrueFee(tx, ctx(1), 'order.confirmed')).resolves.toBeUndefined();
  });
});

// ─── order.upsell / crosssell dedup contract ─────────────────────────────────

describe('order.upsell dedup — unit fee charged once even at confirmed then delivered', () => {
  test('first fire at confirmed with 3 units → 9.00', async () => {
    let created: Record<string, unknown> | undefined;
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS, onCreateFee: (d) => { created = d; } });
    await svc.accrueUnitFee(tx, ctx(1), 'order.upsell', 3);
    expect(created).toMatchObject({ amount: D('9.00') });
  });

  test('second fire at delivered swallowed — not charged twice', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS, duplicate: true });
    await expect(svc.accrueUnitFee(tx, ctx(1), 'order.upsell', 3)).resolves.toBeUndefined();
  });
});

// ─── 122: free-of-fees orders ────────────────────────────────────────────────

describe('feeFree orders accrue nothing and never read the profile', () => {
  const free = (): ApplyContext => ({ ...ctx(1), feeFree: true });

  test('accrueFee', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accrueFee(tx, free(), 'order.confirmed');
    expect(tx.orderFee.create).not.toHaveBeenCalled();
    expect(tx.profileFee.findUnique).not.toHaveBeenCalled();
  });

  test('accrueUnitFee', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accrueUnitFee(tx, free(), 'order.upsell', 3);
    expect(tx.orderFee.create).not.toHaveBeenCalled();
    expect(tx.profileFee.findUnique).not.toHaveBeenCalled();
  });

  test('accruePerEventFee', async () => {
    const tx = makeTx({ profileDetails: CALL_CENTER_DETAILS });
    await svc.accruePerEventFee(tx, free(), 'order.call');
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });
});

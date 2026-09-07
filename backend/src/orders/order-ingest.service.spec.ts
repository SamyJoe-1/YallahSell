/**
 * `OrderIngestService.run` is one long method with a lot of exits. The ones
 * pinned here are the branches that decide an order's FATE before a single row
 * is written — the order type it is born as, and whether a failure is worth
 * retrying or is dead on arrival. Getting these wrong is silent: a Shopify
 * order filed as the wrong type bills the wrong party; a retryable fault sent
 * to `dead` loses a real sale.
 */
import {
  OrderIngestService,
  IntakeTerminal,
  IntakeRetryable,
  type IntakeJob,
} from './order-ingest.service';

const SHOPIFY_BODY = JSON.stringify({
  id: 1,
  order_number: 10,
  total_price: '100.00',
  phone: '+201007415006',
  shipping_address: { first_name: 'A', last_name: 'B', city: 'Cairo' },
  line_items: [{ sku: 'X1', quantity: 1, price: '100.00' }],
});

function harness(overrides: {
  integration?: unknown;
  resolveContext?: () => unknown;
}) {
  const db = {
    integration: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          overrides.integration === undefined ? null : overrides.integration,
        ),
    },
  };
  const creates = {
    resolveContext:
      overrides.resolveContext ??
      jest.fn().mockRejectedValue(new Error('unused')),
  };
  const geo = { knownDialCodes: jest.fn().mockResolvedValue(['20']) };
  const svc = new OrderIngestService(
    db as never,
    creates as never,
    geo as never,
    { bumpVersion: jest.fn() } as never,
    { record: jest.fn() } as never,
    { recordIfExternal: jest.fn() } as never,
  );
  const job: IntakeJob = {
    id: 1n,
    integrationId: 'ABC1234',
    source: 'shopify',
    rawPayload: SHOPIFY_BODY,
    headersJson: null,
  };
  return { svc, job };
}

const verifiedGoogleSheetPaused = {
  id: 'ABC1234',
  userId: 5n,
  countryId: 1,
  feeProfileId: null,
  market: 'dropshipping',
  status: false,
  verifiedAt: new Date(),
  feeProfile: null,
  shopify: { storefrontUrl: null },
  easyOrder: null,
  custom: null,
  googleSheet: null,
};

describe('OrderIngestService.run — early exits', () => {
  it('non-JSON payload is terminal', async () => {
    const { svc, job } = harness({ integration: null });
    await expect(
      svc.run({ ...job, rawPayload: 'not json' }),
    ).rejects.toBeInstanceOf(IntakeTerminal);
  });

  it('a missing integration is terminal', async () => {
    const { svc, job } = harness({ integration: undefined });
    await expect(svc.run(job)).rejects.toThrow(/no longer exists/);
  });

  it('a paused connection is terminal', async () => {
    const { svc, job } = harness({ integration: verifiedGoogleSheetPaused });
    await expect(svc.run(job)).rejects.toBeInstanceOf(IntakeTerminal);
  });

  it('a market that cannot produce the derived type is terminal', async () => {
    // feeProfile.operation = logistic ⇒ type logistic ⇒ needs a wholesale
    // connection, but this one is dropshipping.
    const { svc, job } = harness({
      integration: {
        ...verifiedGoogleSheetPaused,
        status: true,
        feeProfileId: 9,
        feeProfile: { operation: 'logistic' },
        market: 'dropshipping',
      },
    });
    await expect(svc.run(job)).rejects.toThrow(/cannot produce a logistic/);
  });

  it('a resolveContext failure is retryable, not terminal', async () => {
    const { svc, job } = harness({
      integration: {
        ...verifiedGoogleSheetPaused,
        status: true,
        feeProfileId: null,
        feeProfile: null,
        market: 'dropshipping',
      },
      resolveContext: jest
        .fn()
        .mockRejectedValue(new Error('That country is not available.')),
    });
    await expect(svc.run(job)).rejects.toBeInstanceOf(IntakeRetryable);
  });
});

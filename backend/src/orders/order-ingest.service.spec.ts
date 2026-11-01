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
    { touch: jest.fn() } as never,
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

  /* ── 3b required-field gate (mapping-driven sources) ─────────────────── */

  const sheetMapping = {
    Name: 'Customer',
    Phone: 'Mobile',
    City: 'City',
    Address: 'Address',
    'COD Amount': 'Total',
    Products: { SKU: 'Item', Pieces: 'Qty' },
  };
  const sheetInteg = {
    ...verifiedGoogleSheetPaused,
    status: true,
    googleSheet: {
      columnMapping: sheetMapping,
      spreadsheetId: 'SID',
      sheetName: null,
    },
  };
  const sheetJob = (rec: Record<string, unknown>): IntakeJob => ({
    id: 1n,
    integrationId: 'ABC1234',
    source: 'google_sheet',
    rawPayload: JSON.stringify(rec),
    headersJson: null,
  });
  const goodRec = {
    Customer: 'Sara',
    Mobile: '01000000000',
    City: 'Giza',
    Address: 'Dokki',
    Total: '300',
    Products: [{ Item: 'X1', Qty: '2' }],
  };

  it('a sheet row missing a required top-level field is retryable and names it', async () => {
    const { svc } = harness({ integration: sheetInteg });
    const { Address: _drop, ...noAddress } = goodRec;
    await expect(svc.run(sheetJob(noAddress))).rejects.toBeInstanceOf(
      IntakeRetryable,
    );
    await expect(svc.run(sheetJob(noAddress))).rejects.toThrow(
      /required field.*Address/i,
    );
  });

  it('a sheet line with a blank Pieces cell fails the whole order to intake', async () => {
    const { svc } = harness({ integration: sheetInteg });
    const rec = { ...goodRec, Products: [{ Item: 'X1', Qty: '' }] };
    await expect(svc.run(sheetJob(rec))).rejects.toThrow(/Pieces/);
  });

  it('a fully-filled sheet row passes 3b and fails later instead', async () => {
    const { svc } = harness({
      integration: sheetInteg,
      resolveContext: jest
        .fn()
        .mockRejectedValue(new Error('country disabled')),
    });
    await expect(svc.run(sheetJob(goodRec))).rejects.toThrow(/country disabled/);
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

  /* ── 098: which pinned profile reaches the order ──────────────────────── */

  const pinned = (feeProfile: { operation: string; public: boolean }) => ({
    ...verifiedGoogleSheetPaused,
    status: true,
    feeProfileId: 90014,
    feeProfile,
    market: 'dropshipping',
  });

  it('a connection pinned to the PUBLIC dropshipping profile passes NO drop profile (unchanged)', async () => {
    const resolveContext = jest.fn().mockRejectedValue(new Error('stop'));
    const { svc, job } = harness({
      integration: pinned({ operation: 'dropshipping', public: true }),
      resolveContext,
    });
    await expect(svc.run(job)).rejects.toThrow('stop');
    // (type, merchant, country, feeProfileId, dropProfileId)
    expect(resolveContext.mock.calls[0][3]).toBeNull();
    expect(resolveContext.mock.calls[0][4]).toBeNull();
  });

  it('a connection pinned to a PRIVATE dropshipping profile carries it onto the order', async () => {
    const resolveContext = jest.fn().mockRejectedValue(new Error('stop'));
    const { svc, job } = harness({
      integration: pinned({ operation: 'dropshipping', public: false }),
      resolveContext,
    });
    await expect(svc.run(job)).rejects.toThrow('stop');
    expect(resolveContext.mock.calls[0][3]).toBeNull(); // fee_profile_id stays empty
    expect(resolveContext.mock.calls[0][4]).toBe(90014);
  });
});

import { GoogleSheetPollerService } from './google-sheet-poller.service';
import { SheetsHttpError } from './google-sheets-writer.service';

function build() {
  const db = {
    integration: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({
        id: '1234567',
        googleSheet: {
          id: 1,
          oauthAccountId: 1n,
          spreadsheetId: 'sheet',
          sheetName: null,
          columnMapping: {},
          lastRowImported: 13,
          syncStateJson: null,
        },
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    integrationGoogleSheet: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const oauth = {
    configured: true,
    extractSpreadsheetId: () => null,
    accessTokenFor: jest.fn().mockResolvedValue('token'),
  };
  const writer = {
    resolveWriter: jest.fn().mockResolvedValue({ writer: { mode: 'account' } }),
    getMeta: jest.fn().mockRejectedValue(new SheetsHttpError(429, 'slow down')),
  };
  const poller = new GoogleSheetPollerService(
    db as never,
    { bumpVersion: jest.fn() } as never,
    oauth as never,
    writer as never,
    {} as never,
  );
  return { db, poller };
}

describe('GoogleSheetPollerService', () => {
  afterEach(() => jest.useRealTimers());

  it('sweeps at startup and then every 30 minutes', async () => {
    jest.useFakeTimers();
    const { db, poller } = build();
    poller.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    expect(db.integration.findMany).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(30 * 60_000);
    expect(db.integration.findMany).toHaveBeenCalledTimes(2);
    poller.onModuleDestroy();
  });

  it('keeps a rate-limited sheet on and schedules its retry', async () => {
    const { db, poller } = build();
    const summary = await poller.pollIntegration('1234567', 'test');
    expect(summary.reason).toBe('rate-limited');
    expect(db.integration.update).not.toHaveBeenCalled();
    const { data } = db.integrationGoogleSheet.updateMany.mock.calls[0][0];
    expect(data.nextPollAt).toBeInstanceOf(Date);
    expect(data.lastRowImported).toBe(13);
  });
});

/**
 * The retry state machine, pinned. Every transition here is invisible when
 * wrong: a job that should die keeps retrying forever, or one that should
 * retry is buried in `dead` after a single blip.
 */
import { IntakeQueueService, type ClaimedJob } from './intake-queue.service';

function make(current: {
  attempts: number;
  maxAttempts: number;
  errorLog?: unknown;
}) {
  const updates: Array<Record<string, unknown>> = [];
  const db = {
    integrationIntakeJob: {
      findUnique: jest.fn().mockResolvedValue(current),
      update: jest.fn((args: { data: Record<string, unknown> }) => {
        updates.push(args.data);
        return Promise.resolve({});
      }),
    },
  };
  const cache = { bumpVersion: jest.fn() };
  const svc = new IntakeQueueService(db as never, cache as never, {} as never, { checkFailures: jest.fn() } as never);
  const job: ClaimedJob = {
    id: 1n,
    integrationId: 'ABC1234',
    source: 'shopify' as never,
    rawPayload: '{}',
    headersJson: null,
    attempts: current.attempts,
    maxAttempts: current.maxAttempts,
    lastError: null,
  };
  return { svc, job, updates };
}

describe('IntakeQueueService.markFailed', () => {
  it('a non-terminal failure below the cap goes to retrying, ~1h out', async () => {
    const { svc, job, updates } = make({ attempts: 0, maxAttempts: 5 });
    const before = Date.now();
    await svc.markFailed(job, { terminal: false, error: 'boom' });

    expect(updates).toHaveLength(1);
    const d = updates[0];
    expect(d.status).toBe('retrying');
    expect(d.attempts).toBe(1);
    expect(d.lastError).toBe('boom');
    const next = (d.nextAttemptAt as Date).getTime();
    expect(next - before).toBeGreaterThan(59 * 60_000);
    expect(next - before).toBeLessThan(61 * 60_000);
  });

  it('the 5th failure of 5 goes to dead, due now', async () => {
    const { svc, job, updates } = make({ attempts: 4, maxAttempts: 5 });
    const before = Date.now();
    await svc.markFailed(job, { terminal: false, error: 'still broken' });

    expect(updates[0].status).toBe('dead');
    expect(updates[0].attempts).toBe(5);
    expect((updates[0].nextAttemptAt as Date).getTime() - before).toBeLessThan(
      1_000,
    );
  });

  it('a terminal failure skips straight to dead on the first attempt', async () => {
    const { svc, job, updates } = make({ attempts: 0, maxAttempts: 5 });
    await svc.markFailed(job, { terminal: true, error: 'bad phone' });
    expect(updates[0].status).toBe('dead');
    expect(updates[0].attempts).toBe(1);
  });

  it('appends to the attempt log and keeps the last 20', async () => {
    const long = Array.from({ length: 25 }, (_, i) => ({
      attempt: i + 1,
      at: 'x',
      error: `e${i}`,
    }));
    const { svc, job, updates } = make({
      attempts: 25,
      maxAttempts: 99,
      errorLog: long,
    });
    await svc.markFailed(job, { terminal: false, error: 'newest' });
    const log = updates[0].errorLog as Array<{ error: string }>;
    expect(log).toHaveLength(20);
    expect(log[log.length - 1].error).toBe('newest');
  });
});

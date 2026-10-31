import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BridgeClient } from './bridge.client';

export interface LogEntry {
  keyId: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  ip: string;
  query: string | null;
}

const MAX_BUFFER = 5_000;
const BATCH = 200;
const FLUSH_MS = 2_000;

/**
 * Ships per-call logs to the backend in batches. Bounded on purpose: if the
 * backend is down the buffer drops the OLDEST entries rather than growing the
 * heap — losing an audit line is acceptable, taking the gateway down is not.
 * Only AUTHENTICATED, within-quota calls are logged (see ApiKeyGuard), so an
 * attacker can never make us write rows.
 */
@Injectable()
export class AccessLogService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AccessLogService.name);
  private buf: LogEntry[] = [];
  private timer?: NodeJS.Timeout;
  private flushing = false;

  constructor(private readonly bridge: BridgeClient) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }

  push(e: LogEntry): void {
    this.buf.push(e);
    if (this.buf.length > MAX_BUFFER) this.buf.splice(0, this.buf.length - MAX_BUFFER);
  }

  private async flush(): Promise<void> {
    if (this.flushing || this.buf.length === 0) return;
    this.flushing = true;
    try {
      while (this.buf.length) {
        const batch = this.buf.slice(0, BATCH);
        await this.bridge.post('logs', { entries: batch });
        this.buf.splice(0, batch.length);
      }
    } catch (e) {
      this.log.warn(`log flush deferred (${this.buf.length} buffered): ${(e as Error).message}`);
    } finally {
      this.flushing = false;
    }
  }
}

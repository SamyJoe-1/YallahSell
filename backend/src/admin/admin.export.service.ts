import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  writeFile,
  readFile,
  unlink,
  readdir,
  stat,
} from 'node:fs/promises';
import { join } from 'node:path';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ExportJobModel } from './admin.models';
import { AdminListArgs } from './admin.args';
import { describeWindow, resolveDateWindow } from './admin.util';

/**
 * One page of rows plus the grand total, as every list service returns it.
 *
 * `rows` is `object[]`, not `Record<string, unknown>[]`: a class instance (which
 * is what every row model is) has no string index signature, so the stricter
 * type would force a cast at every call site — noise that hides the one place a
 * cast would actually be meaningful. The encoder reads only the keys named in
 * `columns`, so the row's exact shape is not this contract's business.
 */
export interface ExportChunk {
  rows: object[];
  total: number;
  /**
   * Source records this chunk consumed, when it is not one-row-per-record (the
   * orders export emits one row per order LINE). `total` and the paging then
   * count records, not rows. Omitted => rows.length, the old behaviour.
   */
  consumed?: number;
  /** Rows for the optional second sheet (see `ExportSheet`), for this chunk. */
  extraRows?: object[];
}

/** A second worksheet written after the main one, fed by `ExportChunk.extraRows`. */
export interface ExportSheet {
  name: string;
  columns: ExportColumn[];
}

/** Fetch one page of a list, for export. Supplied by the resolver per kind. */
export type ExportFetcher = (
  page: number,
  perPage: number,
) => Promise<ExportChunk>;

export interface ExportColumn {
  key: string;
  label: string;
  /**
   * text | number | date | bool — drives the cell format in the sheet.
   * `int` — a plain integer (id / count): no thousands separator, no decimals.
   * `image` — the row value is an http(s) URL; the exporter writes it into the
   * cell as `=IMAGE("<url>", 1)`, which the spreadsheet app renders as a live
   * thumbnail. No download here, so it costs the same as a text column at any
   * row count.
   */
  type?: 'text' | 'int' | 'number' | 'plain' | 'date' | 'bool' | 'image';
  width?: number;
  /** Totals row counts only rows whose `key` column equals `value` (cells still shown). */
  sumIf?: { key: string; value: string };
  /** Keeps this column's filter dropdown; when no column sets it, none does. */
  filter?: boolean;
}

export type ExportExt = 'xlsx' | 'xls' | 'pdf' | 'csv' | 'xml' | 'json';

const CONTENT_TYPES: Record<ExportExt, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  csv: 'text/csv; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  xls: 'application/vnd.ms-excel',
  json: 'application/json; charset=utf-8',
};

interface JobState {
  id: string;
  ownerId: string;
  status: 'queued' | 'running' | 'ready' | 'failed';
  percent: number;
  rowsDone: number;
  rowsTotal: number;
  filename: string;
  windowLabel: string;
  error?: string;
  /** File type on disk. Absent on xlsx jobs (the original kind). */
  ext?: ExportExt;
}

/**
 * A job that builds its own file (e.g. the wallet statement PDF) instead of a
 * sheet from paged rows. It reports progress through `progress`, returns the
 * finished bytes, and gets the same Redis state, polling, owner check and
 * one-shot download as every export.
 */
export type CustomJobWork = (
  progress: (done: number, total: number) => Promise<void>,
) => Promise<Buffer>;

/**
 * Export jobs.
 *
 * WHY A JOB AND NOT A REQUEST
 * An export of 10k+ rows cannot be a synchronous GraphQL call: it exceeds every
 * timeout in the chain (client 20s, proxy, load balancer) and holds a worker for
 * the duration. So the mutation REGISTERS a job and returns immediately; the
 * client polls `exportJob(id)` and the progress bar is driven by real counters,
 * not by an animation pretending to know how long this will take.
 *
 * WHY STATE LIVES IN REDIS
 * §6: each request must be self-contained and the process must stay horizontally
 * scalable. A `Map` on the instance means the poll that lands on pod B cannot
 * see the job started on pod A — it works on one box and breaks the first time
 * the service is scaled, which is the worst failure timing available.
 *
 * WHY THE SHEET IS BUILT ELSEWHERE
 * The xlsx encoder is a separate service (excel-exporter/) that takes JSON and
 * returns a workbook. It knows nothing about this database, which is what keeps
 * it reusable and keeps ExcelJS's memory profile off the API process.
 */
@Injectable()
export class AdminExportService {
  private readonly logger = new Logger(AdminExportService.name);

  private static readonly NS = 'export';
  /** A finished file is downloaded within seconds, or it is abandoned. */
  private static readonly JOB_TTL_SEC = 1800;
  /** How long a shared file link works. */
  private static readonly LINK_TTL_SEC = 86_400;
  /** Rows per fetch. Big enough to be few round trips, small enough that a
   *  chunk fits comfortably in memory and progress moves visibly. */
  private static readonly CHUNK = 500;
  /**
   * Ceiling on a single export. Without it, "export all" on a 10M-row table is
   * an OOM with extra steps — the rows must all exist in memory at once to be
   * encoded. 100k is roughly 40MB of JSON, which is survivable; beyond that the
   * honest answer is "narrow the filter", not a heap crash.
   */
  private static readonly MAX_ROWS = 100_000;

  private readonly dir = join(process.cwd(), 'storage', 'exports');
  private readonly serviceUrl =
    process.env.EXPORT_SERVICE_URL ?? 'http://localhost:4010';

  constructor(private readonly cache: CacheService) {}

  private key(id: string): string {
    return `${AdminExportService.NS}:job:${id}`;
  }

  private async put(state: JobState): Promise<void> {
    await this.cache.set(
      this.key(state.id),
      state,
      AdminExportService.JOB_TTL_SEC,
    );
  }

  /**
   * Register a job and start it. Returns before any row is read — the caller
   * gets a job id and polls.
   */
  async start(
    opts: {
      kind: string;
      columns: ExportColumn[];
      /** Optional second worksheet; the fetcher fills it via `extraRows`. */
      extraSheet?: ExportSheet;
      args: AdminListArgs;
      ownerId: bigint;
      /** File name before `_<date>.xlsx`. Default: `<kind>-<date>.xlsx`. */
      fileBase?: string;
    },
    fetch: ExportFetcher,
  ): Promise<ExportJobModel> {
    const id = randomUUID();
    const stamp = new Date().toISOString().slice(0, 10);
    const state: JobState = {
      id,
      ownerId: String(opts.ownerId),
      status: 'queued',
      percent: 0,
      rowsDone: 0,
      rowsTotal: 0,
      filename: opts.fileBase
        ? `${opts.fileBase}_${stamp}.xlsx`
        : `${opts.kind}-${stamp}.xlsx`,
      windowLabel: describeWindow(
        resolveDateWindow(
          opts.args.datePreset,
          opts.args.dateFrom,
          opts.args.dateTo,
        ),
      ),
    };
    await this.put(state);

    // Fire and forget. The catch is not optional: an unhandled rejection here
    // would take down the process, and a failed export must fail the JOB, not
    // the API.
    void this.run(state, opts.columns, fetch, opts.extraSheet).catch(
      (e: unknown) => {
        this.logger.error(
          `export ${id} crashed: ${e instanceof Error ? e.message : String(e)}`,
        );
      },
    );

    return this.toModel(state);
  }

  private async run(
    state: JobState,
    columns: ExportColumn[],
    fetch: ExportFetcher,
    extraSheet?: ExportSheet,
  ): Promise<void> {
    try {
      state.status = 'running';
      await this.put(state);

      const all: object[] = [];
      const extra: object[] = [];
      let page = 1;
      let done = 0;

      for (;;) {
        const chunk = await fetch(page, AdminExportService.CHUNK);
        if (page === 1) {
          state.rowsTotal = Math.min(chunk.total, AdminExportService.MAX_ROWS);
          if (chunk.total > AdminExportService.MAX_ROWS) {
            this.logger.warn(
              `export ${state.id}: ${chunk.total} rows capped to ${AdminExportService.MAX_ROWS}`,
            );
          }
        }
        all.push(...chunk.rows);
        if (chunk.extraRows) extra.push(...chunk.extraRows);
        const consumed = chunk.consumed ?? chunk.rows.length;
        done += consumed;
        state.rowsDone = done;
        // Progress is the real ratio of rows fetched. It is reported at 99%
        // maximum until the file exists, because encoding and transfer are
        // still ahead — a bar that sits at 100% while nothing has downloaded
        // is the thing users read as "it's broken".
        state.percent =
          state.rowsTotal === 0
            ? 99
            : Math.min(99, Math.floor((done / state.rowsTotal) * 95));
        await this.put(state);

        if (
          consumed < AdminExportService.CHUNK ||
          done >= state.rowsTotal ||
          all.length >= AdminExportService.MAX_ROWS
        ) {
          break;
        }
        page += 1;
      }

      const buf = await this.encode(
        state.filename,
        columns,
        all,
        extraSheet ? { ...extraSheet, rows: extra } : undefined,
      );
      await mkdir(this.dir, { recursive: true });
      await writeFile(join(this.dir, `${state.id}.xlsx`), buf);

      state.status = 'ready';
      state.percent = 100;
      await this.put(state);
    } catch (e: unknown) {
      state.status = 'failed';
      // The user gets a sentence; the developer gets the detail in the log.
      // §7: never expose internals to the client.
      state.error = 'The export could not be generated. Please try again.';
      await this.put(state);
      this.logger.error(
        `export ${state.id} failed: ${e instanceof Error ? e.stack : String(e)}`,
      );
    }
  }

  /**
   * Hand the rows to the standalone encoder.
   *
   * Timeout and a typed failure, per §6: a downstream that accepts the
   * connection and then stalls must not hold this job open forever.
   */
  async encode(
    filename: string,
    columns: ExportColumn[],
    rows: object[],
    extraSheet?: ExportSheet & { rows: object[] },
  ): Promise<Buffer> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const res = await fetch(`${this.serviceUrl}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename,
          columns,
          rows,
          ...(extraSheet ? { extraSheets: [extraSheet] } : {}),
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`exporter responded ${res.status}`);
      }
      return Buffer.from(await res.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  }

  /** Several tables, one worksheet each, in the shared look of every export. */
  async encodeTables(
    tables: Array<ExportSheet & { rows: object[] }>,
  ): Promise<Buffer> {
    const [first, ...extraSheets] = tables;
    const res = await fetch(`${this.serviceUrl}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheetName: first.name,
        columns: first.columns,
        rows: first.rows,
        extraSheets,
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`exporter responded ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  /** Header on row 1 and nothing else: a file another platform can import. */
  async encodePlain(
    columns: readonly string[],
    rows: object[],
  ): Promise<Buffer> {
    const res = await fetch(`${this.serviceUrl}/export-plain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sheetName: 'Products', columns, rows }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`exporter responded ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  /**
   * Put a file behind a public address anyone holding it can open for 24h.
   * The token is the only credential, so it is random and expires with the key.
   */
  async publishLink(
    buf: Buffer,
    filename: string,
    ext: ExportExt,
  ): Promise<string> {
    const token = randomUUID();
    await mkdir(this.dir, { recursive: true });
    await this.sweepLinks();
    await writeFile(join(this.dir, `link-${token}`), buf);
    await this.cache.set(
      `${AdminExportService.NS}:link:${token}`,
      { filename, ext },
      AdminExportService.LINK_TTL_SEC,
    );
    const base =
      process.env.PUBLIC_API_URL ??
      `http://localhost:${process.env.PORT ?? '4000'}`;
    return `${base.replace(/\/+$/, '')}/exports/link/${token}`;
  }

  async openLink(
    token: string,
  ): Promise<{ buf: Buffer; filename: string; contentType: string }> {
    const link = await this.cache.get<{ filename: string; ext: ExportExt }>(
      `${AdminExportService.NS}:link:${token}`,
    );
    // The key is checked first: only a token we issued ever reaches the disk.
    if (!link) throw AppException.notFound('This link has expired.');
    return {
      buf: await readFile(join(this.dir, `link-${token}`)),
      filename: link.filename,
      contentType: CONTENT_TYPES[link.ext],
    };
  }

  /** Delete shared files whose link has already expired. */
  private async sweepLinks(): Promise<void> {
    const cutoff = Date.now() - AdminExportService.LINK_TTL_SEC * 1000;
    for (const name of await readdir(this.dir)) {
      if (!name.startsWith('link-')) continue;
      const path = join(this.dir, name);
      try {
        if ((await stat(path)).mtimeMs < cutoff) await unlink(path);
      } catch (e) {
        this.logger.warn(
          `sweep ${name}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
  }

  async get(id: string, viewerId: bigint): Promise<ExportJobModel> {
    const state = await this.cache.get<JobState>(this.key(id));
    if (!state) throw AppException.notFound('Export job not found or expired.');
    // A job id is a UUID, but an unguessable id is not an authorisation check.
    if (state.ownerId !== String(viewerId)) throw AppException.forbidden();
    return this.toModel(state);
  }

  /**
   * Register a job that produces its own file (see {@link CustomJobWork}).
   * Returns before any work is done — the caller polls `adminExportJob`.
   */
  async startCustom(
    opts: {
      ownerId: bigint;
      filename: string;
      windowLabel: string;
      ext: ExportExt;
    },
    work: CustomJobWork,
  ): Promise<ExportJobModel> {
    const state: JobState = {
      id: randomUUID(),
      ownerId: String(opts.ownerId),
      status: 'queued',
      percent: 0,
      rowsDone: 0,
      rowsTotal: 0,
      filename: opts.filename,
      windowLabel: opts.windowLabel,
      ext: opts.ext,
    };
    await this.put(state);

    const run = async (): Promise<void> => {
      try {
        state.status = 'running';
        await this.put(state);
        const buf = await work(async (done, total) => {
          state.rowsDone = done;
          state.rowsTotal = total;
          state.percent =
            total === 0 ? 50 : Math.min(95, Math.floor((done / total) * 95));
          await this.put(state);
        });
        await mkdir(this.dir, { recursive: true });
        await writeFile(join(this.dir, `${state.id}.${opts.ext}`), buf);
        state.status = 'ready';
        state.percent = 100;
        await this.put(state);
      } catch (e: unknown) {
        state.status = 'failed';
        state.error =
          e instanceof AppException
            ? e.message
            : 'The file could not be generated. Please try again.';
        await this.put(state);
        this.logger.error(
          `job ${state.id} failed: ${e instanceof Error ? e.stack : String(e)}`,
        );
      }
    };
    // Fire and forget; `run` never rejects (it fails the JOB, not the API).
    void run();
    return this.toModel(state);
  }

  /** Read the finished file once, then delete it. */
  async take(
    id: string,
    viewerId: bigint,
  ): Promise<{ buf: Buffer; filename: string; contentType: string }> {
    const state = await this.cache.get<JobState>(this.key(id));
    if (!state) throw AppException.notFound('Export job not found or expired.');
    if (state.ownerId !== String(viewerId)) throw AppException.forbidden();
    if (state.status !== 'ready') {
      throw AppException.validation('Export is not ready yet.');
    }
    const ext = state.ext ?? 'xlsx';
    const path = join(this.dir, `${id}.${ext}`);
    const buf = await readFile(path);
    // Best-effort cleanup — a failed unlink must not fail the download the
    // user is already receiving. The TTL sweeps the rest.
    void unlink(path).catch(() => undefined);
    return {
      buf,
      filename: state.filename,
      contentType: CONTENT_TYPES[ext],
    };
  }

  private toModel(s: JobState): ExportJobModel {
    return {
      id: s.id,
      status: s.status,
      percent: s.percent,
      rowsDone: s.rowsDone,
      rowsTotal: s.rowsTotal,
      filename: s.filename,
      downloadUrl: s.status === 'ready' ? `/admin/exports/${s.id}` : undefined,
      error: s.error,
      windowLabel: s.windowLabel,
    };
  }
}

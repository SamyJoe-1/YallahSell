import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import type { DispatchSource } from '../orders/dispatch-gate';
import { OrdersService } from '../orders/orders.service';

export interface QsAttemptRow {
  id: bigint;
  orderId: bigint;
  epoch: number;
  source: DispatchSource;
  actorId: bigint | null;
  ok: boolean;
  awb: string | null;
  message: string | null;
  createdAt: Date;
  /** Current shipment state for that order/epoch, so the row can offer Retry. */
  shipmentState: string | null;
  /** Current ORDER status — Retry only makes sense while it is still WFD. */
  orderStatus: string | null;
}

export interface QsAttemptFilter {
  page: number;
  perPage: number;
  search?: string;
  /** Inclusive start / exclusive end of the one day being looked at. */
  from?: Date;
  to?: Date;
  onlyFailed?: boolean;
}

/**
 * The WFD → DIP attempt log.
 *
 * Cache policy: this log is not cached — a staff diagnostic that must show the
 * truth now (each write drops the order's `qs:fail` entry). Writes
 * are best-effort and OUTSIDE any order transaction. Reads hit
 * `idx_qs_att_created` (date) or `idx_qs_att_order` / `idx_qs_att_awb` (search).
 */
@Injectable()
export class QsAttemptService {
  private readonly logger = new Logger(QsAttemptService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly orders: OrdersService,
  ) {}

  async record(
    orderId: bigint,
    actorId: bigint | null,
    source: DispatchSource,
    ok: boolean,
    message: string | null,
    awbHint?: string | null,
  ): Promise<void> {
    try {
      const [ship] = await this.db.$queryRaw<
        { epoch: number; awb: string | null }[]
      >`SELECT epoch, awb FROM qs_shipments WHERE order_id = ${orderId}
         ORDER BY epoch DESC LIMIT 1`;
      await this.db.$executeRaw`
        INSERT INTO qs_move_attempts (order_id, epoch, source, actor_id, ok, awb, message)
        VALUES (${orderId}, ${ship ? Number(ship.epoch) : 1}, ${source}, ${actorId},
                ${ok ? 1 : 0}, ${awbHint ?? ship?.awb ?? null},
                ${message ? message.slice(0, 500) : null})`;
      await this.orders.invalidateShipFail(orderId);
    } catch (e) {
      this.logger.warn(
        `qs_move_attempts write failed: ${(e as Error).message}`,
      );
    }
  }

  async list(f: QsAttemptFilter): Promise<{
    items: QsAttemptRow[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const conds: Prisma.Sql[] = [];
    const q = f.search?.trim();
    if (q) {
      conds.push(
        Prisma.sql`(a.awb = ${q} OR a.order_id = ${/^\d+$/.test(q) ? BigInt(q) : 0n})`,
      );
    }
    if (f.from) conds.push(Prisma.sql`a.created_at >= ${f.from}`);
    if (f.to) conds.push(Prisma.sql`a.created_at < ${f.to}`);
    if (f.onlyFailed) conds.push(Prisma.sql`a.ok = 0`);
    const where = conds.length
      ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}`
      : Prisma.empty;

    const [{ n }] = await this.db.$queryRaw<{ n: bigint }[]>(
      Prisma.sql`SELECT COUNT(*) AS n FROM qs_move_attempts a ${where}`,
    );
    const total = Number(n);
    const totalPages = Math.max(1, Math.ceil(total / f.perPage));
    const page = Math.min(f.page, totalPages);
    const rows = await this.db.$queryRaw<
      Array<{
        id: bigint;
        order_id: bigint;
        epoch: number;
        source: DispatchSource;
        actor_id: bigint | null;
        ok: number | bigint;
        awb: string | null;
        message: string | null;
        created_at: Date;
        ship_state: string | null;
        order_status: string | null;
      }>
    >(Prisma.sql`
      SELECT a.id, a.order_id, a.epoch, a.source, a.actor_id, a.ok, a.awb,
             a.message, a.created_at,
             s.state AS ship_state, o.status AS order_status
        FROM qs_move_attempts a
        LEFT JOIN qs_shipments s ON s.order_id = a.order_id AND s.epoch = a.epoch
        LEFT JOIN orders o ON o.id = a.order_id
        ${where}
       ORDER BY a.id DESC
       LIMIT ${f.perPage} OFFSET ${(page - 1) * f.perPage}`);
    return {
      items: rows.map((r) => ({
        id: r.id,
        orderId: r.order_id,
        epoch: Number(r.epoch),
        source: r.source,
        actorId: r.actor_id,
        ok: Number(r.ok) === 1,
        awb: r.awb,
        message: r.message,
        createdAt: r.created_at,
        shipmentState: r.ship_state,
        orderStatus: r.order_status,
      })),
      total,
      page,
      totalPages,
    };
  }

  async prune(days = 90): Promise<void> {
    await this.db.$executeRaw`
      DELETE FROM qs_move_attempts
       WHERE created_at < NOW() - INTERVAL ${days} DAY LIMIT 5000`;
  }
}

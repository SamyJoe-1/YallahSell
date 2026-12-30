import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { UNLOCK_KEY } from './purchase-order-core';
import { PurchaseOrdersWriteService } from './purchase-orders-write.service';
import { PurchasePaymentsService } from './purchase-payments.service';
import { PurchaseReceivingService } from './purchase-receiving.service';
import { PurchaseStockService } from './purchase-stock.service';
import { PurchaseAccess } from './purchases.access';
import { orderRef } from './purchases.calc';
import type { BulkPurchaseOrdersInput } from './purchases.inputs';
import type { PurchaseBulkResultModel } from './purchases.models';

/**
 * One action over many orders. Each order is its own transaction and goes
 * through the same code as a single click: one refusal never undoes the others,
 * and the answer names every order that was skipped and why.
 */
@Injectable()
export class PurchaseBulkService {
  private readonly logger = new Logger(PurchaseBulkService.name);

  constructor(
    private readonly access: PurchaseAccess,
    private readonly orders: PurchaseOrdersWriteService,
    private readonly payments: PurchasePaymentsService,
    private readonly receiving: PurchaseReceivingService,
    private readonly stock: PurchaseStockService,
  ) {}

  /** The permission a status move needs, single or bulk. */
  static statusKey(to: string): string {
    return to === 'processing'
      ? 'purchases.orders.approve'
      : 'purchases.orders.edit';
  }

  async run(
    input: BulkPurchaseOrdersInput,
    actorId: bigint,
  ): Promise<PurchaseBulkResultModel> {
    const missing = (what: string): never => {
      throw AppException.validation(`Pick a ${what}.`);
    };
    if (input.action === 'status' && !input.status) missing('status');
    if (input.action === 'supplier' && !input.supplierId) missing('supplier');
    if (input.action === 'reset' && !input.resetType) missing('reset type');

    const key: Record<BulkPurchaseOrdersInput['action'], string> = {
      status: PurchaseBulkService.statusKey(input.status ?? ''),
      credit: 'purchases.payments.manage',
      pay_rest: 'purchases.payments.manage',
      receive_all: 'purchases.orders.receive',
      deadline: 'purchases.orders.edit',
      supplier: 'purchases.orders.edit',
      reset: 'purchases.orders.reset',
      delete: 'purchases.orders.delete',
    };
    if (!(await this.access.has(actorId, key[input.action])))
      throw AppException.forbidden();

    const unlock = await this.access.has(actorId, UNLOCK_KEY);
    const out: PurchaseBulkResultModel = { done: [], skipped: [] };
    for (const raw of new Set(input.ids)) {
      const id = BigInt(raw);
      try {
        await this.one(id, input, actorId, unlock);
        out.done.push(raw);
      } catch (e) {
        // A refusal is an answer; anything else is a bug worth a log line.
        const known = e instanceof AppException;
        if (!known)
          this.logger.error(
            `bulk ${input.action} ${raw}: ${(e as Error).stack}`,
          );
        out.skipped.push({
          id: raw,
          ref: orderRef(id),
          reason: known
            ? e.message
            : 'Something went wrong. Try this one alone.',
        });
      }
    }
    return out;
  }

  private one(
    id: bigint,
    input: BulkPurchaseOrdersInput,
    actorId: bigint,
    unlock: boolean,
  ): Promise<unknown> {
    const idemKey = `${input.idemKey}:${id}`;
    switch (input.action) {
      case 'status':
        return this.orders.setStatus(id, input.status!, actorId);
      case 'credit':
        return this.payments.setCredit(id, actorId);
      case 'pay_rest':
        return this.payments.payRest(id, idemKey, actorId);
      case 'receive_all':
        return this.receiving.receive(
          { orderId: String(id), idemKey },
          actorId,
        );
      case 'deadline':
        return this.orders.update(
          { id: String(id), deadline: input.deadline ?? null },
          actorId,
        );
      case 'supplier':
        return this.orders.update(
          {
            id: String(id),
            supplierId: input.supplierId,
            totals: input.totals === 'update' ? 'update' : null,
          },
          actorId,
          unlock,
        );
      case 'reset':
        return this.stock.reset(id, input.resetType!, actorId);
      case 'delete':
        return this.orders.remove(id, actorId, input.totals);
    }
  }
}

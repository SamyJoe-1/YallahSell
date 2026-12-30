import { Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { lockOrder, log, recalc } from './purchase-order-core';
import { PurchaseOrdersWriteService } from './purchase-orders-write.service';
import { cairoDay } from './purchases.time';
import type { ReceivePurchaseGoodsInput } from './purchases.inputs';

@Injectable()
export class PurchaseReceivingService {
  constructor(private readonly orders: PurchaseOrdersWriteService) {}

  /** One arrival. Stays open after Finished, until everything has arrived. */
  async receive(
    input: ReceivePurchaseGoodsInput,
    actorId: bigint,
  ): Promise<void> {
    const orderId = BigInt(input.orderId);
    if (input.receivedAt && input.receivedAt.getTime() > Date.now() + 60_000) {
      throw AppException.validation("The date can't be in the future.");
    }
    await this.orders.write('goods received', orderId, actorId, async (tx) => {
      const order = await lockOrder(tx, orderId);
      const dup = await tx.purchaseDelivery.findUnique({
        where: { idemKey: input.idemKey },
      });
      if (dup) {
        if (dup.orderId !== orderId)
          throw AppException.conflict('This request was already used.');
        return;
      }
      if (order.status !== 'processing' && order.status !== 'finished') {
        throw AppException.conflict(
          'Goods can be received once the order is in processing.',
          {
            rule: 'not_processing',
          },
        );
      }
      if (
        input.receivedAt &&
        cairoDay(input.receivedAt) < cairoDay(order.createdAt)
      ) {
        throw AppException.validation(
          `The goods can't arrive before the order was made (${cairoDay(order.createdAt)}).`,
        );
      }
      const items = await tx.purchaseOrderItem.findMany({
        where: { orderId },
        orderBy: { id: 'asc' },
      });
      const wanted = new Map<bigint, number>();
      for (const l of input.lines ??
        items.map((i) => ({
          itemId: String(i.id),
          qty: i.qty - i.receivedQty,
        }))) {
        const id = BigInt(l.itemId);
        wanted.set(id, (wanted.get(id) ?? 0) + l.qty);
      }
      const lines = items.flatMap((i) => {
        const qty = wanted.get(i.id) ?? 0;
        wanted.delete(i.id);
        if (qty > i.qty - i.receivedQty) {
          throw AppException.validation(
            `${i.skuCode}: only ${i.qty - i.receivedQty} units are still missing.`,
            { rule: 'over_ordered' },
          );
        }
        return qty > 0 ? [{ item: i, qty }] : [];
      });
      if (wanted.size > 0)
        throw AppException.conflict(
          'The products of this order changed. Reload.',
        );
      if (lines.length === 0)
        throw AppException.validation('Enter at least one received unit.');

      await tx.purchaseDelivery.create({
        data: {
          orderId,
          receivedAt: input.receivedAt ?? new Date(),
          note: input.note ?? null,
          idemKey: input.idemKey,
          createdBy: actorId,
          lines: {
            create: lines.map(({ item, qty }) => ({
              itemId: item.id,
              productName: item.productName,
              skuCode: item.skuCode,
              qty,
            })),
          },
        },
      });
      for (const { item, qty } of lines) {
        await tx.purchaseOrderItem.update({
          where: { id: item.id },
          data: { receivedQty: { increment: qty } },
        });
      }
      const after = await recalc(tx, orderId);
      await log(
        tx,
        orderId,
        'received',
        {
          lines: lines.map(({ item, qty }) => ({ sku: item.skuCode, qty })),
          received: after.receivedQty,
          ordered: after.orderedQty,
        },
        actorId,
      );
    });
  }
}

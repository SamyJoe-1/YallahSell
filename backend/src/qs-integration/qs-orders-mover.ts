import { Injectable } from '@nestjs/common';
import { OrderMutationsService } from '../orders/order-mutations.service';
import type { DispatchSource } from '../orders/dispatch-gate';
import type { MoveTarget, QsOrderMover } from './qs-order-mover';

/**
 * The live binding of the `QS_ORDER_MOVER` port.
 *
 * Every move goes through `OrderMutationsService.transition` — the SAME path a
 * human's button uses — so legality, the stock gate, fees, activity log,
 * notifications and cache invalidation stay single-sourced. Each move is one
 * database transaction there: status, stock and fees all land or none do.
 */
@Injectable()
export class QsOrdersMover implements QsOrderMover {
  readonly wired = true;

  constructor(private readonly mutations: OrderMutationsService) {}

  async move(
    orderId: bigint,
    to: MoveTarget,
    actorId: bigint,
    source: DispatchSource = 'auto',
  ): Promise<void> {
    await this.mutations.transition(orderId, to, actorId, null, null, source);
  }
}

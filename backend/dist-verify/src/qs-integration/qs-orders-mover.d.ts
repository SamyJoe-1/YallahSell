import { OrderMutationsService } from '../orders/order-mutations.service';
import type { DispatchSource } from '../orders/dispatch-gate';
import type { MoveTarget, QsOrderMover } from './qs-order-mover';
export declare class QsOrdersMover implements QsOrderMover {
    private readonly mutations;
    readonly wired = true;
    constructor(mutations: OrderMutationsService);
    move(orderId: bigint, to: MoveTarget, actorId: bigint, source?: DispatchSource): Promise<void>;
}

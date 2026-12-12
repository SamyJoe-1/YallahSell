export declare const QS_ORDER_MOVER: unique symbol;
import type { DispatchSource } from '../orders/dispatch-gate';
export type MoveTarget = 'dip' | 'delivered' | 'returned';
export interface QsOrderMover {
    readonly wired: boolean;
    move(orderId: bigint, to: MoveTarget, actorId: bigint, source?: DispatchSource): Promise<void>;
}
export declare class NotWiredOrderMover implements QsOrderMover {
    readonly wired = false;
    move(): Promise<void>;
}

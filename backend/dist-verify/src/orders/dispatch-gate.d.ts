export type DispatchSource = 'manual' | 'bulk' | 'auto';
export interface DispatchGate {
    isActive(): Promise<boolean>;
    prepare(orderIds: bigint[], actorId: bigint, source: DispatchSource): Promise<Map<string, string>>;
    before(orderId: bigint, actorId: bigint, source: DispatchSource): Promise<{
        involved: boolean;
    }>;
    record(orderId: bigint, actorId: bigint, source: DispatchSource, ok: boolean, message: string | null): Promise<void>;
}
export declare class DispatchGateRegistry {
    private gate;
    register(gate: DispatchGate): void;
    active(): Promise<DispatchGate | null>;
}

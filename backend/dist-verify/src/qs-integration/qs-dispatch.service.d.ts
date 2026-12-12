import { OnModuleInit } from '@nestjs/common';
import { DispatchGateRegistry, type DispatchGate, type DispatchSource } from '../orders/dispatch-gate';
import { QsAttemptService } from './qs-attempt.service';
import type { QsOrderMover } from './qs-order-mover';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';
export declare class QsDispatchService implements DispatchGate, OnModuleInit {
    private readonly registry;
    private readonly settings;
    private readonly shipments;
    private readonly attempts;
    private readonly mover;
    private memo;
    constructor(registry: DispatchGateRegistry, settings: QsSettingsService, shipments: QsShipmentService, attempts: QsAttemptService, mover: QsOrderMover);
    onModuleInit(): void;
    isActive(): Promise<boolean>;
    prepare(orderIds: bigint[], actorId: bigint, source: DispatchSource): Promise<Map<string, string>>;
    before(orderId: bigint, actorId: bigint, source: DispatchSource): Promise<{
        involved: boolean;
    }>;
    record(orderId: bigint, actorId: bigint, source: DispatchSource, ok: boolean, message: string | null): Promise<void>;
}

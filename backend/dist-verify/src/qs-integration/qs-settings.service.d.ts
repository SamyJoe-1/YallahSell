import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { QsOrderMover } from './qs-order-mover';
import type { StatusMapOverride } from './qs.types';
export interface QsSettings {
    enabled: boolean;
    cronEnabled: boolean;
    cronIntervalMin: number;
    maxPushAttempts: number;
    systemActorId: bigint | null;
    statusMap: StatusMapOverride | null;
    lastCronAt: Date | null;
    lastCronSummary: string | null;
}
export interface QsSettingsPatch {
    cronEnabled?: boolean;
    cronIntervalMin?: number;
    maxPushAttempts?: number;
    systemActorId?: bigint | null;
    statusMap?: StatusMapOverride | null;
}
export declare class QsSettingsService {
    private readonly db;
    private readonly mover;
    private readonly logger;
    constructor(db: CatalogPrismaService, mover: QsOrderMover);
    private row;
    get(): Promise<QsSettings>;
    update(patch: QsSettingsPatch, actorId: bigint): Promise<QsSettings>;
    setEnabled(on: boolean, actorId: bigint): Promise<QsSettings>;
    recordCron(summary: string): Promise<void>;
}

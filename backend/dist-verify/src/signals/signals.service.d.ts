import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AuthzService } from '../authz/authz.service';
import { type SectionBadge, type SignalInput, type SignalSection } from './signals.types';
type Tx = Pick<CatalogPrismaService, '$queryRaw' | '$queryRawUnsafe' | '$executeRaw' | '$executeRawUnsafe'>;
export declare class SignalsService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly authz;
    private static readonly logger;
    private static readonly SWEEP_MS;
    private timer?;
    constructor(db: CatalogPrismaService, authz: AuthzService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    record(section: SignalSection, input: SignalInput, tx?: Tx): Promise<void>;
    recordIfExternal(section: SignalSection, actorId: bigint | null | undefined, input: Omit<SignalInput, 'actorId'>): Promise<boolean>;
    badges(userId: bigint): Promise<SectionBadge[]>;
    dismiss(userId: bigint, section: SignalSection): Promise<boolean>;
    sweep(chunk?: number): Promise<number>;
}
export {};

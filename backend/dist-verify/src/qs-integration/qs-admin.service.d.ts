import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsGateway } from './qs-gateway.service';
import { QsSettingsService } from './qs-settings.service';
import { QsAttemptService } from './qs-attempt.service';
import type { QsAttemptModel, QsCallLogModel, QsQuantityModel, QsSandboxOrderInput, QsSandboxResultModel, QsShipmentModel, QsTrackRowModel } from './qs-integration.models';
import type { PageInfoModel } from '../admin/admin.models';
export declare class QsAdminService {
    private readonly db;
    private readonly gateway;
    private readonly settings;
    private readonly attemptLog;
    constructor(db: CatalogPrismaService, gateway: QsGateway, settings: QsSettingsService, attemptLog: QsAttemptService);
    attempts(args: {
        page: number;
        perPage: number;
        search?: string;
        from?: Date;
        to?: Date;
        onlyFailed?: boolean;
    }): Promise<{
        items: QsAttemptModel[];
        pageInfo: PageInfoModel;
    }>;
    shipments(args: {
        page: number;
        perPage: number;
        state?: string;
        search?: string;
        from?: Date;
        to?: Date;
    }): Promise<{
        items: QsShipmentModel[];
        pageInfo: PageInfoModel;
    }>;
    callLog(args: {
        page: number;
        perPage: number;
    }): Promise<{
        items: QsCallLogModel[];
        pageInfo: PageInfoModel;
    }>;
    quantities(accountId: number, skus: string[]): Promise<QsQuantityModel[]>;
    track(accountId: number, awbs: string[]): Promise<QsTrackRowModel[]>;
    renameProduct(accountId: number, sku: string, name: string): Promise<{
        sku: string;
        name: string;
    }>;
    sandboxOrder(input: QsSandboxOrderInput): Promise<QsSandboxResultModel>;
}

import type { AuthContextUser } from '../auth/auth.types';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ProductStatusService } from '../catalog/product-status.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { AuthzService } from '../authz/authz.service';
export declare class ProductIdsInput {
    ids: number[];
}
export declare class BulkMoveProductsInput extends ProductIdsInput {
    to: string;
}
export declare class BulkSkippedProductModel {
    id: number;
    title: string;
    reason: string;
}
export declare class BulkProductsResultModel {
    done: number;
    skipped: BulkSkippedProductModel[];
}
export declare class ProductDuplicateModel {
    id: number;
    title: string;
    status: string;
    thumbnail?: string | null;
}
export declare class ProductDuplicatesInput {
    title: string;
    excludeId?: number;
}
export declare class ProductBulkResolver {
    private readonly db;
    private readonly status;
    private readonly archive;
    private readonly authz;
    constructor(db: CatalogPrismaService, status: ProductStatusService, archive: SoftDeleteService, authz: AuthzService);
    adminBulkDeleteProducts(input: ProductIdsInput, me: AuthContextUser): Promise<BulkProductsResultModel>;
    adminBulkMoveProducts(input: BulkMoveProductsInput, me: AuthContextUser): Promise<BulkProductsResultModel>;
    adminProductDuplicates(input: ProductDuplicatesInput, me: AuthContextUser): Promise<ProductDuplicateModel[]>;
}

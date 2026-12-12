import type { AuthContextUser } from '../auth/auth.types';
import { AdminProductService } from '../admin/admin.product.service';
import { SkuListAllocateInput, SkuListEntryModel, SkuListSetTotalInput, SkuRowCodeInput, SkuRowStockInput } from './sku-list.models';
export declare class SkuListResolver {
    private readonly products;
    constructor(products: AdminProductService);
    skuLists(me: AuthContextUser, productId?: number, ids?: string[], onlyUnallocated?: boolean): Promise<SkuListEntryModel[]>;
    skuListSetTotal(me: AuthContextUser, input: SkuListSetTotalInput): Promise<SkuListEntryModel>;
    skuListAllocate(me: AuthContextUser, input: SkuListAllocateInput): Promise<SkuListEntryModel[]>;
    skuListsToAllocateCount(): Promise<number>;
    skuRowSetStock(me: AuthContextUser, input: SkuRowStockInput): Promise<SkuListEntryModel>;
    skuRowSetCode(me: AuthContextUser, input: SkuRowCodeInput): Promise<SkuListEntryModel>;
}

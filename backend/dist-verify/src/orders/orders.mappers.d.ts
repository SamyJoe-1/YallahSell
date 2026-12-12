import { type DispatchStage, type OrderStatus, type OrderType } from './order-status';
import type { Settlement, Totals } from './order-money';
import type { OrderActivityChangeModel, OrderCapabilitiesModel, OrderDetailModel, OrderPageModel, OrderPickerResultModel, ProductOptionModel } from './orders.models';
import type { PickerResult } from './order-picker.service';
export declare class OrdersMapper {
    toPage(page: {
        rows: Array<Record<string, unknown>>;
        pageInfo: OrderPageModel['pageInfo'];
    }): OrderPageModel;
    private static variety;
    private toItem;
    private static withPrimaryUnitPrice;
    toDetail(d: {
        order: Record<string, any>;
        type: OrderType;
        status: OrderStatus;
        totals: Totals;
        projected: Settlement;
        nextStatuses: readonly OrderStatus[];
        dispatchStage: DispatchStage | null;
        dispatchStageLabelKey: string | null;
        nextDispatchStages: readonly DispatchStage[];
        itemsEditable: boolean;
        canBackToPending: boolean;
        settled: boolean;
        payment: 'unpaid' | 'paid' | 'refunded';
        awaitingPayment: boolean;
        can: OrderCapabilitiesModel;
        merchantLabel: string | null;
        qsAwb?: string | null;
        qsSubstatus?: string | null;
        shipFail?: {
            m: string;
            at: string;
            s: string;
        } | null;
    }): OrderDetailModel;
    private static place;
    private static store;
    private static extra;
    private static percent;
    toPicker(r: PickerResult): OrderPickerResultModel;
    toActivityChanges(json: string | null): OrderActivityChangeModel[];
    toProductOptions(rows: Array<{
        targetProductId: number;
        target: {
            id: number;
            titleEn: string;
            slug: string;
        };
    }>): ProductOptionModel[];
}

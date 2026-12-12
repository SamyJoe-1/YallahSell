import type { AuthContextUser } from '../auth/auth.types';
import { OrderCreateService } from './order-create.service';
import { OrderImportService } from './order-import.service';
import { OrderMarketerOptionModel, OrderTypeGql } from './orders.models';
import { OrdersService } from './orders.service';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { CreateOrderInputGql, CreatedOrderModel, ImportOrdersInput, OrderFeeProfileOptionModel, OrderFeeProfileScopeModel, OrderImportColumnModel, OrderImportResultModel, OrderPlanModel, PlanOrderImportInput } from './order-intake.models';
export declare class OrderIntakeResolver {
    private readonly creates;
    private readonly imports;
    private readonly orders;
    private readonly inHouse;
    constructor(creates: OrderCreateService, imports: OrderImportService, orders: OrdersService, inHouse: InHouseMerchantsService);
    coldOrderMerchant(): Promise<OrderMarketerOptionModel | null>;
    orderFeeProfiles(type: OrderTypeGql, countryId: number): Promise<OrderFeeProfileOptionModel[]>;
    coldOrderFeeProfile(): Promise<OrderFeeProfileScopeModel | null>;
    orderFeeProfileScope(id: number): Promise<OrderFeeProfileScopeModel | null>;
    orderImportColumns(): OrderImportColumnModel[];
    createOrder(input: CreateOrderInputGql, me: AuthContextUser): Promise<CreatedOrderModel>;
    planOrderImport(input: PlanOrderImportInput): Promise<OrderPlanModel>;
    importOrders(input: ImportOrdersInput, me: AuthContextUser): Promise<OrderImportResultModel>;
    private static scope;
}

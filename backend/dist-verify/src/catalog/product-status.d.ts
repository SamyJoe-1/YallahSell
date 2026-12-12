import { Prisma } from '../prisma/catalog/generated';
export declare const PRODUCT_STATUSES: readonly ["moderator_approval", "rejected_moderator", "callcenter_approval", "rejected_callcenter", "admin_approval", "rejected_admin", "accepted_admin"];
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export declare const STAGES: readonly ["moderator", "callcenter", "admin"];
export type Stage = (typeof STAGES)[number];
export declare const STATUS_STAGE: Record<ProductStatus, Stage>;
export declare const STAGE_PERMISSION: Record<Stage, string>;
export interface Transition {
    to: ProductStatus;
    label: string;
    kind: 'approve' | 'reject' | 'undo';
}
export declare function allowedTransitions(from: ProductStatus, held: Set<string>): Transition[];
export declare const LABELS: Record<ProductStatus, string>;
export declare const PUBLIC_STATUS: ProductStatus;
export declare function isProductStatus(v: string): v is ProductStatus;
export declare function publicProductSql(alias?: string): Prisma.Sql;

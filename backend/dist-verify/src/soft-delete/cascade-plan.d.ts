export type DbTarget = 'catalog' | 'auth';
export interface CascadeStep {
    table: string;
    label: string;
    db: DbTarget;
    where: string;
    requiresBatch?: boolean;
}
export interface CascadePlan {
    table: string;
    db: DbTarget;
    label: string;
    labelColumn: string;
    blockWhen?: string;
    blockReason?: string;
    steps: CascadeStep[];
}
export declare const CASCADE_PLANS: {
    readonly order: CascadePlan;
    readonly country: CascadePlan;
    readonly city: CascadePlan;
    readonly area: CascadePlan;
    readonly category: CascadePlan;
    readonly product: CascadePlan;
    readonly offer: CascadePlan;
    readonly sku: CascadePlan;
    readonly lane: CascadePlan;
    readonly collection: CascadePlan;
    readonly banner: CascadePlan;
    readonly serviceRequest: CascadePlan;
    readonly integration: CascadePlan;
    readonly landingPage: CascadePlan;
    readonly role: CascadePlan;
    readonly permission: CascadePlan;
    readonly user: CascadePlan;
};
export type EntityKey = keyof typeof CASCADE_PLANS;
export declare const ENTITY_KEYS: EntityKey[];
export declare function isEntityKey(v: string): v is EntityKey;

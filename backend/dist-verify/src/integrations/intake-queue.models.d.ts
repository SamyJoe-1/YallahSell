import { PageInfoModel } from '../admin/admin.models';
export declare enum IntakeJobStatusGql {
    pending = "pending",
    retrying = "retrying",
    dead = "dead",
    done = "done"
}
export declare enum IntakeJobSourceGql {
    shopify = "shopify",
    easy_order = "easy_order",
    custom = "custom",
    google_sheet = "google_sheet",
    excel = "excel",
    salla = "salla",
    lightfunnels = "lightfunnels"
}
export declare class IntakeJobAttemptModel {
    attempt: number;
    at: string;
    error: string;
}
export declare class IntakeJobModel {
    id: string;
    integrationId: string;
    integrationLabel: string | null;
    userId: string | null;
    userName: string | null;
    sourceUrl: string | null;
    source: IntakeJobSourceGql;
    status: IntakeJobStatusGql;
    eventId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: string;
    lastError: string | null;
    orderId: string | null;
    createdAt: string;
    updatedAt: string;
}
export declare class IntakeJobDetailModel {
    job: IntakeJobModel;
    rawPayload: string;
    attemptLog: IntakeJobAttemptModel[];
    headers: IntakeJobHeaderModel[];
}
export declare class IntakeJobHeaderModel {
    name: string;
    value: string;
}
export declare class IntakeJobPageModel {
    rows: IntakeJobModel[];
    pageInfo: PageInfoModel;
    pendingCount: number;
    retryingCount: number;
    deadCount: number;
}
export declare class IntakeJobActionResultModel {
    affected: number;
}
export declare class IntakeJobListArgs {
    page: number;
    perPage: number;
    status?: IntakeJobStatusGql;
    source?: IntakeJobSourceGql;
    integrationId?: string;
    userId?: string;
    search?: string;
}
export declare class IntakeJobIdsArgs {
    ids: string[];
}

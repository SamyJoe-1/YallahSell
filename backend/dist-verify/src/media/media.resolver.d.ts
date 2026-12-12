import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
export declare class UploadMediaInput {
    filename: string;
    contentType: string;
    data: string;
    folder: string;
}
export declare class UploadAvatarInput {
    filename: string;
    contentType: string;
    data: string;
}
export declare class UploadBannerInput {
    filename: string;
    contentType: string;
    data: string;
}
export declare class UploadAgencyLogoInput {
    filename: string;
    contentType: string;
    data: string;
}
export declare class UploadInvoiceProofInput {
    filename: string;
    contentType: string;
    data: string;
}
export declare class UploadedMediaModel {
    url: string;
    bytes: number;
}
export declare class MediaResolver {
    private readonly activity;
    private readonly authz;
    private readonly cache;
    private readonly db;
    private static readonly logger;
    private static readonly UPLOADS_PER_HOUR;
    constructor(activity: ActivityService, authz: AuthzService, cache: CacheService, db: CatalogPrismaService);
    private static mb;
    private reserve;
    uploadMedia(input: UploadMediaInput, me: AuthContextUser): Promise<UploadedMediaModel>;
    uploadAvatar(input: UploadAvatarInput, me: AuthContextUser): Promise<UploadedMediaModel>;
    uploadBanner(input: UploadBannerInput, me: AuthContextUser): Promise<UploadedMediaModel>;
    uploadAgencyLogo(input: UploadAgencyLogoInput, me: AuthContextUser): Promise<UploadedMediaModel>;
    uploadInvoiceProof(input: UploadInvoiceProofInput, me: AuthContextUser): Promise<UploadedMediaModel>;
    private store;
}

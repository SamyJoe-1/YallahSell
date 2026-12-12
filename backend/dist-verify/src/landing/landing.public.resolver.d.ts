import { requestMeta } from '../auth/decorators/current-user.decorator';
import { LandingPublicService } from './landing.public.service';
import { LandingFunnelService } from './landing.funnel.service';
import { LandingStoreService } from './landing.store.service';
import { LandingStoreDomainService } from './landing.store-domain.service';
import { StoreHostModel, StoreOrderInput, StoreOrderResultModel, StorePublicModel, StoreSitemapEntryModel, StorefrontAccessModel } from './landing.store.models';
import { LandingStoreCheckoutService } from './landing.store-checkout.service';
import { LandingSafetyService } from './landing.safety.service';
import { LandingLeadInput, LandingOrderInput, LandingOrderResultModel, LandingPublicModel } from './landing.models';
export declare class LandingPublicResolver {
    private readonly service;
    private readonly funnel;
    private readonly stores;
    private readonly checkout;
    private readonly domains;
    private readonly safety;
    constructor(service: LandingPublicService, funnel: LandingFunnelService, stores: LandingStoreService, checkout: LandingStoreCheckoutService, domains: LandingStoreDomainService, safety: LandingSafetyService);
    storeHost(host: string): Promise<StoreHostModel | null>;
    submitStoreOrder(input: StoreOrderInput, ctx: {
        req: Parameters<typeof requestMeta>[0];
    }): Promise<StoreOrderResultModel>;
    store(slug: string): Promise<StorePublicModel | null>;
    storefrontAccess(store?: string, landing?: string): Promise<StorefrontAccessModel>;
    storeSitemap(): Promise<StoreSitemapEntryModel[]>;
    trackLandingView(landingPageId: string, ctx: {
        req: Parameters<typeof requestMeta>[0];
    }): Promise<boolean>;
    captureLandingLead(input: LandingLeadInput, ctx: {
        req: Parameters<typeof requestMeta>[0];
    }): Promise<boolean>;
    landingPage(slug: string): Promise<LandingPublicModel | null>;
    submitLandingOrder(input: LandingOrderInput, ctx: {
        req: Parameters<typeof requestMeta>[0];
    }): Promise<LandingOrderResultModel>;
}

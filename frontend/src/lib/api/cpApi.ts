import * as admin from "./customPlatform";
import * as mine from "./apiManager";

const staffOnly = async (): Promise<never> => {
  throw new Error("Only staff can do this.");
};

/**
 * ONE set of Custom Platform calls for the shared Products Feed / Order Status panels:
 * staff use the admin module, a merchant uses the ownership-checked API Manager twin
 * with identical shapes. Enable/disable and push-all do not exist for a merchant.
 */
export const cpApi = (staff: boolean) =>
  staff
    ? {
        fetchProductsFeed: admin.fetchProductsFeed,
        fetchProductsPreview: admin.fetchProductsPreview,
        fetchFilterOptions: admin.fetchFilterOptions,
        fetchProductsPushing: admin.fetchProductsPushing,
        fetchProductsRuns: admin.fetchProductsRuns,
        pushProductsNow: admin.pushProductsNow,
        saveProductsFeed: admin.saveProductsFeed,
        setProductsEnabled: admin.setProductsEnabled,
        testProducts: admin.testProducts,
        fetchHook: admin.fetchHook,
        fetchHookDeliveries: admin.fetchHookDeliveries,
        saveHook: admin.saveHook,
        testHook: admin.testHook,
        setHookEnabled: admin.setHookEnabled,
      }
    : {
        fetchProductsFeed: mine.fetchMyProductsFeed,
        fetchProductsPreview: mine.fetchMyProductsPreview,
        fetchFilterOptions: mine.fetchMyFilterOptions,
        fetchProductsPushing: async (_id: number): Promise<boolean> => false,
        fetchProductsRuns: mine.fetchMyProductsRuns,
        pushProductsNow: (_id: number): Promise<never> => staffOnly(),
        saveProductsFeed: mine.saveMyProductsFeed,
        setProductsEnabled: (_id: number, _on: boolean): Promise<never> => staffOnly(),
        testProducts: mine.testMyProducts,
        fetchHook: mine.fetchMyHook,
        fetchHookDeliveries: mine.fetchMyHookDeliveries,
        saveHook: mine.saveMyHook,
        testHook: mine.testMyHook,
        setHookEnabled: (_id: number, _on: boolean): Promise<never> => staffOnly(),
      };

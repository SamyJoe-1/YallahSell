import { gql } from "../graphql";

export interface AppSetting {
  id: string;
  key: string;
  value: string; // JSON-encoded (booleans today)
  description?: string | null;
  updatedAt: string;
}

const SETTING_FIELDS = `id key value description updatedAt`;

export async function fetchAppSettings(): Promise<AppSetting[]> {
  const { appSettings } = await gql<{ appSettings: AppSetting[] }>(
    `query AppSettings { appSettings { ${SETTING_FIELDS} } }`,
    {},
    { auth: true },
  );
  return appSettings;
}

export async function updateAppSetting(key: string, value: boolean): Promise<AppSetting> {
  const { updateAppSetting } = await gql<{ updateAppSetting: AppSetting }>(
    `mutation UpdateAppSetting($input: UpdateAppSettingInput!) {
      updateAppSetting(input: $input) { ${SETTING_FIELDS} }
    }`,
    { input: { key, value } },
    { auth: true },
  );
  return updateAppSetting;
}

/** The company's own merchant accounts ("YallahSell Merchants"). */
export async function fetchInHouseMerchants(): Promise<string[]> {
  const { inHouseMerchants } = await gql<{ inHouseMerchants: { ids: string[] } }>(
    `query InHouseMerchants { inHouseMerchants { ids } }`,
    {},
    { auth: true },
  );
  return inHouseMerchants.ids;
}

/** Replace the list from text like "5212,5921,5485"; the server validates it. */
export async function setInHouseMerchants(ids: string): Promise<string[]> {
  const { setInHouseMerchants } = await gql<{ setInHouseMerchants: { ids: string[] } }>(
    `mutation SetInHouseMerchants($input: SetInHouseMerchantsInput!) {
      setInHouseMerchants(input: $input) { ids }
    }`,
    { input: { ids } },
    { auth: true },
  );
  return setInHouseMerchants.ids;
}

export interface CatalogShuffleStatus {
  lastShuffledAt: string | null;
  trigger: "manual" | "monthly" | null;
  nextAutoAt: string | null;
  topCount: number;
  intervalDays: number;
}

const SHUFFLE_FIELDS = `lastShuffledAt trigger nextAutoAt topCount intervalDays`;

/** When the storefront product order was last re-dealt, and when it next will be. */
export async function fetchCatalogShuffleStatus(): Promise<CatalogShuffleStatus> {
  const { catalogShuffleStatus } = await gql<{ catalogShuffleStatus: CatalogShuffleStatus }>(
    `query CatalogShuffleStatus { catalogShuffleStatus { ${SHUFFLE_FIELDS} } }`,
    {},
    { auth: true },
  );
  return catalogShuffleStatus;
}

/** Re-deal the storefront product order right now (home rails + All Products). */
export async function shuffleCatalogOrder(): Promise<CatalogShuffleStatus> {
  const { shuffleCatalogOrder } = await gql<{ shuffleCatalogOrder: CatalogShuffleStatus }>(
    `mutation ShuffleCatalogOrder { shuffleCatalogOrder { ${SHUFFLE_FIELDS} } }`,
    {},
    { auth: true },
  );
  return shuffleCatalogOrder;
}

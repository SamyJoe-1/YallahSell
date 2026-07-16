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

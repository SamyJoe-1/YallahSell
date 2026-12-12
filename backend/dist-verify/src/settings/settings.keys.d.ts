export declare const SETTING_KEYS: readonly ["debug_mode", "diagnostics_mode", "perf_log_mode"];
export type SettingKey = (typeof SETTING_KEYS)[number];
export declare const SETTING_DEFAULTS: Record<SettingKey, {
    value: boolean;
    description: string;
}>;

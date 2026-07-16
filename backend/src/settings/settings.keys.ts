/**
 * Whitelist of settings the API will accept. A key not listed here cannot be
 * written through GraphQL — new flags are added in code review, never ad-hoc.
 */
export const SETTING_KEYS = [
  'debug_mode',
  'diagnostics_mode',
  'perf_log_mode',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const SETTING_DEFAULTS: Record<
  SettingKey,
  { value: boolean; description: string }
> = {
  debug_mode: {
    value: false,
    description:
      'When ON, API errors include full developer detail (original message, stack, path) and the frontend renders the detailed error view.',
  },
  diagnostics_mode: {
    value: false,
    description:
      'When ON, the frontend console prints performance & status telemetry (per-query timings, token lifetimes, JS failures) and the API attaches per-request timing extensions.',
  },
  perf_log_mode: {
    value: false,
    description:
      'When ON, every GraphQL operation (with its SQL queries and timings) and every page load/navigation is persisted to hourly JSONL files for the performance logs page. Query parameter values are never stored.',
  },
};

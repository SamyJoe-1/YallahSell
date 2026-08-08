"use client";

import * as React from "react";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Switch } from "@/components/ui/Switch";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/shell/Skeleton";
import { fetchAppSettings, updateAppSetting, type AppSetting } from "@/lib/api/settings";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { setRuntimeConfig, getRuntimeConfig } from "@/lib/runtime-config";

const FLAG_LABELS: Record<string, { title: string; hint: string }> = {
  debug_mode: {
    title: "Debug Mode",
    hint: "Errors return full developer detail (message, stack, path) and the app shows the detailed error view instead of the friendly one.",
  },
  diagnostics_mode: {
    title: "Diagnostics Mode",
    hint: "Browser console prints performance & status telemetry: per-query timings, token lifetimes, JS failures. OFF keeps the console clean.",
  },
  perf_log_mode: {
    title: "Performance Logging",
    hint: "Every GraphQL operation (with its SQL queries and timings) and every page load is persisted to hourly log files, browsable on the Performance logs page. Query parameter values are never stored.",
  },
};

/**
 * Super-admin platform settings (rendered only for users holding
 * `settings.manage`). Toggles write through the guarded GraphQL mutation and
 * apply to this tab immediately.
 */
export function PlatformSettingsCard() {
  const [settings, setSettings] = React.useState<AppSetting[] | null>(null);
  const [saving, setSaving] = React.useState<string | null>(null);
  /**
   * LOAD failures only.
   *
   * A panel that could not load owes the reader an inline explanation where the
   * content should have been — the same split `useResource` makes. A failed
   * TOGGLE is different: the switch is still on screen and still says what it
   * says, so the failure is announced as a toast (below) rather than as a
   * banner the user has to connect back to the switch they just clicked.
   */
  const [loadError, setLoadError] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetchAppSettings()
      .then(setSettings)
      .catch((e) => setLoadError(friendlyMessage(e).message));
  }, []);

  const onToggle = async (setting: AppSetting, next: boolean) => {
    // The human name, not the column key: a toast reading "Could not change
    // perf_log_mode" names a database identifier at somebody reading a screen.
    const title = FLAG_LABELS[setting.key]?.title ?? setting.key;
    setSaving(setting.key);
    try {
      const updated = await updateAppSetting(setting.key, next);
      setSettings((prev) =>
        prev ? prev.map((s) => (s.key === updated.key ? updated : s)) : prev,
      );
      // Apply locally right away — no need to wait for the next config poll.
      const cfg = { ...getRuntimeConfig() };
      if (setting.key === "debug_mode") cfg.debugMode = next;
      if (setting.key === "diagnostics_mode") cfg.diagnosticsMode = next;
      if (setting.key === "perf_log_mode") cfg.perfLogMode = next;
      setRuntimeConfig(cfg);
      notify.success(`${title} ${next ? "enabled" : "disabled"}`);
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, {
        title: `Could not change ${title}`,
        reference: reference ?? undefined,
      });
    } finally {
      setSaving(null);
    }
  };

  return (
    <Card>
      <CardBody className="space-y-5">
        <div>
          <CardTitle>Platform settings</CardTitle>
          <CardDescription>
            Super-admin only. Changes apply platform-wide within a minute.
          </CardDescription>
        </div>

        {loadError && <Alert tone="error">{loadError}</Alert>}

        {!settings && !loadError && (
          <div
            role="status"
            aria-busy="true"
            aria-live="polite"
            className="flex flex-col gap-4"
          >
            <span className="sr-only">Loading settings…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="mt-2 h-2.5 w-64 max-w-full" />
                </div>
                <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        )}

        {settings?.map((s) => {
          const label = FLAG_LABELS[s.key] ?? { title: s.key, hint: s.description ?? "" };
          const checked = s.value === "true";
          return (
            <div key={s.key} className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">{label.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  {label.hint}
                </p>
              </div>
              <Switch
                checked={checked}
                disabled={saving === s.key}
                aria-label={label.title}
                onCheckedChange={(next) => void onToggle(s, next)}
              />
            </div>
          );
        })}
      </CardBody>
    </Card>
  );
}

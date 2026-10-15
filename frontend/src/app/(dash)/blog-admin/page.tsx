"use client";

import * as React from "react";
import { LineChart } from "@/components/charts/LineChart";
import { DonutChart } from "@/components/charts/DonutChart";
import { ChartCard } from "@/components/analytics/ChartCard";
import { fetchBlogAnalytics, blogPublicUrl, type BlogAnalytics, type BlogDimRow, type BlogTotals } from "@/lib/api/blog";
import { useResource } from "@/lib/useResource";
import { BlogGate, useBlogStrings } from "./_components/Gate";
import { SLOT_INFO } from "./_components/strings";

/**
 * Blog → Analytics. The numbers every serious publisher's dashboard runs on —
 * audience (views, uniques, sessions, bounce, pages/session), engagement
 * (read rate, read time, scroll depth), acquisition (channels incl. search
 * engines and AI assistants, referrers), audience mix (country, device,
 * browser, language), content (top posts) and monetisation (viewable ad
 * impressions, CTR, ad-block share). All first-party; definitions live in
 * backend/src/blog/blog.analytics.service.ts.
 */
const RANGES = [7, 30, 90, 365] as const;

const day = (d: Date) => d.toISOString().slice(0, 10);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const num = (n: number) => n.toLocaleString("en-US");
const secs = (n: number) => (n >= 60 ? `${Math.floor(n / 60)}m ${Math.round(n % 60)}s` : `${Math.round(n)}s`);
const flag = (cc: string) =>
  /^[A-Z]{2}$/.test(cc) && cc !== "XX" ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🌐";

function Delta({ cur, prev, invert = false }: { cur: number; prev: number; invert?: boolean }) {
  if (!prev) return <span className="text-xs text-[var(--text-muted)]">—</span>;
  const d = (cur - prev) / prev;
  const good = invert ? d < 0 : d > 0;
  return (
    <span className={`text-xs font-semibold ${d === 0 ? "text-[var(--text-muted)]" : good ? "text-success" : "text-danger"}`}>
      {d > 0 ? "▲" : d < 0 ? "▼" : "•"} {Math.abs(d * 100).toFixed(1)}%
    </span>
  );
}

function Kpi({ label, value, cur, prev, invert }: { label: string; value: string; cur: number; prev: number; invert?: boolean }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
      <Delta cur={cur} prev={prev} invert={invert} />
    </div>
  );
}

function Bars({ rows, total, render = (v) => v }: { rows: BlogDimRow[]; total: number; render?: (v: string) => React.ReactNode }) {
  const s = useBlogStrings();
  if (!rows.length) return <p className="py-6 text-center text-sm text-[var(--text-muted)]">{s.noData}</p>;
  const max = Math.max(...rows.map((r) => r.views));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.value} className="relative overflow-hidden rounded-md px-2 py-1.5 text-sm">
          <span className="absolute inset-y-0 start-0 rounded-md bg-primary-500/12" style={{ width: `${(r.views / max) * 100}%` }} />
          <span className="relative flex justify-between gap-3">
            <span className="truncate">{render(r.value)}</span>
            <span className="tabular-nums text-[var(--text-muted)]">
              {num(r.views)} · {total ? pct(r.views / total) : "—"}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  direct: "Direct",
  search: "Organic search",
  ai: "AI assistants",
  social: "Social",
  referral: "Referral",
  internal: "Internal",
};

export default function BlogAnalyticsPage() {
  return (
    <BlogGate permission="blog.analytics.view">
      <Analytics />
    </BlogGate>
  );
}

function Analytics() {
  const s = useBlogStrings();
  const [range, setRange] = React.useState<(typeof RANGES)[number]>(30);
  const { data, error } = useResource<BlogAnalytics>(
    () => fetchBlogAnalytics(day(new Date(Date.now() - (range - 1) * 86400_000)), day(new Date())),
    [range],
  );

  const t: BlogTotals | undefined = data?.totals;
  const p: BlogTotals | undefined = data?.previous;
  const sourceTotal = data?.sources.reduce((a, r) => a + r.views, 0) ?? 0;
  const dimTotal = (rows?: BlogDimRow[]) => rows?.reduce((a, r) => a + r.views, 0) ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{s.analytics}</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{s.analyticsSub}</p>
        </div>
        <div className="flex items-center gap-3">
          {data && (
            <span className="flex items-center gap-2 rounded-full border border-[var(--border)] px-3 py-1.5 text-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
              </span>
              {s.live}: <b className="tabular-nums">{num(data.liveViews30m)}</b>
            </span>
          )}
          <div role="tablist" className="flex rounded-full border border-[var(--border)] p-0.5">
            {RANGES.map((r) => (
              <button
                key={r}
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className={`rounded-full px-3 py-1 text-sm ${range === r ? "bg-primary-600 text-white" : "text-[var(--text-muted)]"}`}
              >
                {{ 7: s.range7, 30: s.range30, 90: s.range90, 365: s.range365 }[r]}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && <p className="rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
      {!data && !error && <div className="h-96 animate-pulse rounded-xl bg-[var(--surface)]" />}

      {data && t && p && (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label={s.views} value={num(t.views)} cur={t.views} prev={p.views} />
            <Kpi label={s.uniques} value={num(t.uniques)} cur={t.uniques} prev={p.uniques} />
            <Kpi label={s.sessions} value={num(t.sessions)} cur={t.sessions} prev={p.sessions} />
            <Kpi label={s.pagesPerSession} value={t.pagesPerSession.toFixed(2)} cur={t.pagesPerSession} prev={p.pagesPerSession} />
            <Kpi label={s.bounce} value={pct(t.bounceRate)} cur={t.bounceRate} prev={p.bounceRate} invert />
            <Kpi label={s.readRate} value={pct(t.readRate)} cur={t.readRate} prev={p.readRate} />
            <Kpi label={s.avgRead} value={secs(t.avgReadSeconds)} cur={t.avgReadSeconds} prev={p.avgReadSeconds} />
            <Kpi label={s.adblock} value={pct(t.adblockRate)} cur={t.adblockRate} prev={p.adblockRate} invert />
          </section>
          <p className="text-xs text-[var(--text-muted)]">
            {s.vsPrev} · {s.published}: <b>{num(data.publishedPosts)}</b>
          </p>

          <ChartCard title={s.trend}>
            <LineChart
              labels={data.series.map((x) => x.day.slice(5))}
              series={[
                { key: "views", label: s.views, values: data.series.map((x) => x.views), area: true },
                { key: "uniques", label: s.uniques, values: data.series.map((x) => x.uniques) },
              ]}
              ariaLabel={s.trend}
            />
          </ChartCard>

          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard title={s.topPosts} className="lg:col-span-2">
              {data.topPosts.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">{s.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="py-2 text-start">{s.title}</th>
                        <th className="py-2 text-end">{s.views}</th>
                        <th className="py-2 text-end">{s.uniques}</th>
                        <th className="py-2 text-end">{s.readRate}</th>
                        <th className="py-2 text-end">{s.avgRead}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topPosts.map((r) => (
                        <tr key={`${r.postId}-${r.locale}`} className="border-t border-[var(--border)]">
                          <td className="max-w-[320px] py-2">
                            <a href={blogPublicUrl(r.locale, r.slug)} target="_blank" rel="noopener" className="line-clamp-1 hover:text-primary-600">
                              <span className="me-1 rounded bg-[var(--border)] px-1 text-[10px] uppercase">{r.locale}</span>
                              {r.title}
                            </a>
                          </td>
                          <td className="py-2 text-end tabular-nums">{num(r.views)}</td>
                          <td className="py-2 text-end tabular-nums">{num(r.uniques)}</td>
                          <td className="py-2 text-end tabular-nums">{pct(r.readRate)}</td>
                          <td className="py-2 text-end tabular-nums">{secs(r.avgReadSeconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ChartCard>
            <ChartCard title={s.sources}>
              {data.sources.length ? (
                <DonutChart
                  data={data.sources.map((r) => ({ label: SOURCE_LABEL[r.value] ?? r.value, value: r.views }))}
                  centerValue={num(sourceTotal)}
                  centerLabel={s.sessions}
                />
              ) : (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">{s.noData}</p>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            <ChartCard title={s.search}><Bars rows={data.searchEngines} total={dimTotal(data.searchEngines)} /></ChartCard>
            <ChartCard title={s.ai}><Bars rows={data.aiAssistants} total={dimTotal(data.aiAssistants)} /></ChartCard>
            <ChartCard title={s.referrers}><Bars rows={data.referrers} total={dimTotal(data.referrers)} /></ChartCard>
            <ChartCard title={s.countries}>
              <Bars rows={data.countries} total={dimTotal(data.countries)} render={(v) => `${flag(v)} ${v === "XX" ? "Unknown" : v}`} />
            </ChartCard>
            <ChartCard title={s.devices}><Bars rows={data.devices} total={dimTotal(data.devices)} /></ChartCard>
            <ChartCard title={s.browsers}><Bars rows={data.browsers} total={dimTotal(data.browsers)} /></ChartCard>
            <ChartCard title={s.languages}><Bars rows={data.locales} total={dimTotal(data.locales)} render={(v) => (v === "ar" ? "العربية" : "English")} /></ChartCard>
            <ChartCard title={s.depth}>
              <Bars
                rows={[
                  { value: "25%", views: data.depth.d25 },
                  { value: "50%", views: data.depth.d50 },
                  { value: "75%", views: data.depth.d75 },
                  { value: "100%", views: data.depth.d100 },
                ].filter((r) => r.views > 0)}
                total={data.depth.d25}
              />
            </ChartCard>
          </div>

          <ChartCard title={s.adPerf}>
            {data.ads.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--text-muted)]">{s.noData}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2 text-start">Placement</th>
                      <th className="py-2 text-start">Creative</th>
                      <th className="py-2 text-end">{s.impressions}</th>
                      <th className="py-2 text-end">{s.clicks}</th>
                      <th className="py-2 text-end">{s.ctr}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ads.map((a, i) => (
                      <tr key={i} className="border-t border-[var(--border)]">
                        <td className="py-2">{SLOT_INFO[a.slotKey]?.label ?? a.slotKey}</td>
                        <td className="py-2">{a.label}</td>
                        <td className="py-2 text-end tabular-nums">{num(a.impressions)}</td>
                        <td className="py-2 text-end tabular-nums">{num(a.clicks)}</td>
                        <td className="py-2 text-end tabular-nums">{pct(a.ctr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ChartCard>
        </>
      )}
    </div>
  );
}

import type { Locale } from "@/lib/i18n";
import type { ServiceSlug } from "@/lib/marketing/content";
import { SERVICE_GUIDES } from "@/lib/marketing/service-guides";

/**
 * Long-form part of a service page. A SERVER component passed to
 * `ServiceDetail` as children, so its copy never enters a client bundle.
 */
export function ServiceGuide({ slug, locale }: { slug: ServiceSlug; locale: Locale }) {
  const guide = SERVICE_GUIDES[slug]?.[locale];
  if (!guide) return null;

  return (
    <div className="mk-container max-w-4xl space-y-12 pb-14">
      {guide.sections.map((s) => (
        <section key={s.title}>
          <h2 className="font-display text-xl font-extrabold text-[var(--text-heading)] sm:text-2xl">
            {s.title}
          </h2>
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-[var(--text-body)]">
            {s.body?.map((text) => <p key={text}>{text}</p>)}

            {s.steps && (
              <ol className="list-decimal space-y-3 ps-5 marker:font-bold marker:text-[var(--brand)]">
                {s.steps.map((step) => (
                  <li key={step.title}>
                    <strong className="text-[var(--text-heading)]">{step.title}.</strong> {step.body}
                  </li>
                ))}
              </ol>
            )}

            {s.items && (
              <ul className="list-disc space-y-2 ps-5 marker:text-[var(--brand)]">
                {s.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}

            {s.table && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      {s.table.head.map((h) => (
                        <th
                          key={h}
                          scope="col"
                          className="border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-start font-semibold text-[var(--text-heading)]"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.table.rows.map((row) => (
                      <tr key={row[0]}>
                        {row.map((cell, i) => (
                          <td key={i} className="border border-[var(--border)] px-3 py-2 align-top">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {s.faq?.map((f) => (
              <div key={f.q}>
                <h3 className="font-bold text-[var(--text-heading)]">{f.q}</h3>
                <p className="mt-1">{f.a}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

import type { Block, DocPage, Locale } from "@/content/types";
import { tr } from "@/lib/locale";

const ORIGIN = "https://doc.yallahsell.com";

/**
 * Inline markup → plain Markdown. `**` and `` ` `` already are Markdown; the
 * four highlight tones have no Markdown equivalent, so they degrade to bold.
 * Relative links are made absolute so the file still works when saved.
 */
function inline(text: string, locale: Locale): string {
  void locale;
  return text
    .replace(/==(.+?)==|!!(.+?)!!|\+\+(.+?)\+\+|~~(.+?)~~/g, (_m, a, b, c, d) => `**${a ?? b ?? c ?? d}**`)
    .replace(/\]\((\/[^)]*)\)/g, (_m, p) => `](${ORIGIN}${p})`);
}

const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

function block(b: Block, locale: Locale): string {
  const t = (v: { en: string; ar: string }): string => inline(tr(v, locale), locale);
  switch (b.kind) {
    case "h":
      return `${"#".repeat(b.level + 1)} ${t(b.text)}`;
    case "p":
      return t(b.text);
    case "list":
      return b.items.map((it, i) => `${b.ordered ? `${i + 1}.` : "-"} ${t(it)}`).join("\n");
    case "shot":
      return `![${tr(b.shot.alt, locale)}](${ORIGIN}/shots/${b.shot.src})`;
    case "split":
      return [block({ kind: "shot", shot: b.shot }, locale), ...b.body.map((x) => block(x, locale))].join("\n\n");
    case "fields":
      return [
        b.title ? `**${t(b.title)}**\n` : "",
        b.rows
          .map((r) => `- \`${tr(r.name, locale)}\`${r.required ? " *(required)*" : ""}${r.type ? ` (${tr(r.type, locale)})` : ""} — ${t(r.desc)}`)
          .join("\n"),
      ].join("");
    case "steps":
      return b.items.map((it, i) => `${i + 1}. **${t(it.title)}** — ${t(it.body)}`).join("\n");
    case "note":
      return `> ${b.title ? `**${t(b.title)}** — ` : ""}${t(b.text).replace(/\n/g, "\n> ")}`;
    case "table":
      return [
        `| ${b.head.map((h) => cell(t(h))).join(" | ")} |`,
        `| ${b.head.map(() => "---").join(" | ")} |`,
        ...b.rows.map((r) => `| ${r.map((c) => cell(t(c))).join(" | ")} |`),
      ].join("\n");
    case "flow":
      return b.items.map((it, i) => `${i + 1}. **${t(it.label)}** — ${t(it.desc)}`).join("\n");
    case "code":
      return `\`\`\`${b.lang ?? ""}\n${b.code}\n\`\`\``;
  }
}

export function pageToMarkdown(page: DocPage, locale: Locale): string {
  return [
    `# ${tr(page.title, locale)}`,
    inline(tr(page.summary, locale), locale),
    ...page.blocks.map((b) => block(b, locale)),
    `---\nSource: ${ORIGIN}/${locale}/${page.slug}`,
  ].join("\n\n") + "\n";
}

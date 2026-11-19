"use client";

import * as React from "react";

/** Saves the page's Markdown (built on the server) as a `.md` file. */
export function DownloadMdButton({
  markdown,
  filename,
  label,
}: {
  markdown: string;
  filename: string;
  label: string;
}) {
  const download = (): void => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button
      type="button"
      onClick={download}
      className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-card)] px-2.5 py-1 text-[12px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
    >
      {label}
    </button>
  );
}

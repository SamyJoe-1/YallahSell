import * as React from "react";

/**
 * Cap a table's scroll box at EXACTLY `rows` data rows (plus its header).
 *
 * Row heights are measured, not guessed: rows with wrapped text, inputs (edit
 * mode) or a narrow window are taller than a constant would say, and a fixed
 * pixel height then shows 7 rows where 10 were asked for. A ResizeObserver on
 * the table re-measures whenever the rows change size. With `rows` or fewer
 * rows nothing is capped, so a short table never scrolls.
 */
export function useRowsViewport(rows: number, watch?: unknown): {
  boxRef: (el: HTMLDivElement | null) => void;
  style: React.CSSProperties | undefined;
} {
  // A callback ref (state), not a ref object: the scroll box is only read in the
  // effect, never during render.
  const [el, setEl] = React.useState<HTMLDivElement | null>(null);
  const [maxHeight, setMaxHeight] = React.useState<number | undefined>(undefined);

  React.useLayoutEffect(() => {
    if (!el) return;
    const table = el.querySelector("table");
    const measure = (): void => {
      const body = [...el.querySelectorAll("tbody tr")];
      if (body.length <= rows) {
        setMaxHeight(undefined);
        return;
      }
      const head = el.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      const sum = body.slice(0, rows).reduce((a, r) => a + r.getBoundingClientRect().height, 0);
      // A pinned <tfoot> sits INSIDE the scroll box, so its height is part of
      // the viewport — otherwise it would eat into the rows being shown.
      const foot = el.querySelector("tfoot")?.getBoundingClientRect().height ?? 0;
      setMaxHeight(Math.ceil(head + sum + foot) + 1);
    };
    measure();
    if (!table || typeof ResizeObserver === "undefined") return;
    // Observe the rows that decide the height (and the header) — not just the
    // table: a row that wraps or loads its font later changes THEIR size, and
    // that is what must re-measure.
    const ro = new ResizeObserver(measure);
    ro.observe(table);
    const head = el.querySelector("thead");
    if (head) ro.observe(head);
    const foot = el.querySelector("tfoot");
    if (foot) ro.observe(foot);
    for (const r of [...el.querySelectorAll("tbody tr")].slice(0, rows)) ro.observe(r);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [el, rows, watch]);

  return { boxRef: setEl, style: maxHeight ? { maxHeight } : undefined };
}

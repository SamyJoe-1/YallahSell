export const input =
  "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60";
export const card = "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4";
export const label = "mb-1 block text-xs font-medium text-[var(--text-body)]";

export const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString() : "—");
export const bytes = (n: number): string =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;

/** The API requires a base URL; a store added with only merchant + name gets this until a real one is set (test-gated feeds can never run against it). */
export const NO_URL = "https://not-set.invalid";
export const realUrl = (u: string): string => (u === NO_URL ? "" : u);

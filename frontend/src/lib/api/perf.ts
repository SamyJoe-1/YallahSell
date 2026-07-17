import { gql } from "../graphql";

export interface PerfQueryRecord {
  sql: string;
  ms: number;
}

export interface PerfLogEntry {
  t: string;
  type: "operation" | "pageview";
  navId?: string | null;
  page?: string | null;
  userId?: string | null;
  // operation
  op?: string | null;
  serverMs?: number | null;
  queryMs?: number | null;
  queries?: PerfQueryRecord[] | null;
  errorCode?: string | null;
  traceId?: string | null;
  // pageview
  navType?: "full" | "spa" | null;
  durationMs?: number | null;
  ttfbMs?: number | null;
  fcpMs?: number | null;
  lcpMs?: number | null;
  domReadyMs?: number | null;
}

export interface PerfLogFilter {
  day: string;
  hour?: number;
  type?: "operation" | "pageview";
  route?: string;
  navId?: string;
  minMs?: number;
  offset?: number;
  limit?: number;
}

const ENTRY_FIELDS = `t type navId page userId op serverMs queryMs
  queries { sql ms } errorCode traceId
  navType durationMs ttfbMs fcpMs lcpMs domReadyMs`;

export async function fetchPerfLogDays(): Promise<string[]> {
  const { perfLogDays } = await gql<{ perfLogDays: string[] }>(
    `query PerfLogDays { perfLogDays }`,
    {},
    { auth: true },
  );
  return perfLogDays;
}

export async function fetchPerfLogHours(day: string): Promise<string[]> {
  const { perfLogHours } = await gql<{ perfLogHours: string[] }>(
    `query PerfLogHours($day: String!) { perfLogHours(day: $day) }`,
    { day },
    { auth: true },
  );
  return perfLogHours;
}

/** Wipe all perf logs on the server. Returns day folders removed. */
export async function clearPerfLogs(): Promise<number> {
  const { clearPerfLogs } = await gql<{ clearPerfLogs: number }>(
    `mutation ClearPerfLogs { clearPerfLogs }`,
    {},
    { auth: true },
  );
  return clearPerfLogs;
}

export async function fetchPerfLogEntries(
  filter: PerfLogFilter,
): Promise<{ entries: PerfLogEntry[]; total: number }> {
  const { perfLogEntries } = await gql<{
    perfLogEntries: { entries: PerfLogEntry[]; total: number };
  }>(
    `query PerfLogEntries($input: PerfLogFilterInput!) {
      perfLogEntries(input: $input) { total entries { ${ENTRY_FIELDS} } }
    }`,
    { input: filter },
    { auth: true },
  );
  return perfLogEntries;
}

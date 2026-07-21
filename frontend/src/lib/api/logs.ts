import { gql } from "../graphql";

/** Mirrors backend/src/logging/log-sections.ts + app-log.ts. */
export type LogLevel = "error" | "warn" | "info";

export interface LogSectionInfo {
  id: string;
  label: string;
  description: string;
  bytes: number;
  files: number;
}

export interface AppLogEntry {
  t: string;
  level: LogLevel;
  section: string;
  code: string;
  message: string;
  origin: "server" | "client";
  traceId?: string | null;
  op?: string | null;
  route?: string | null;
  userId?: string | null;
  ms?: number | null;
  contextJson?: string | null;
  stack?: string[] | null;
}

export interface LogStatRow {
  key: string;
  ok: number;
  err: number;
  errorRate: number;
}

export interface LogStats {
  available: boolean;
  day: string;
  total: LogStatRow;
  sections: LogStatRow[];
  operations: LogStatRow[];
  routes: LogStatRow[];
  errors: number;
  warnings: number;
  infos: number;
}

export interface AppLogFilter {
  day: string;
  hour?: number;
  sections?: string[];
  levels?: LogLevel[];
  search?: string;
  traceId?: string;
  code?: string;
  offset?: number;
  limit?: number;
}

const ENTRY_FIELDS = `
  t level section code message origin
  traceId op route userId ms contextJson stack
`;

export async function fetchLogSections(): Promise<LogSectionInfo[]> {
  const data = await gql<{ appLogSections: LogSectionInfo[] }>(
    `query AppLogSections { appLogSections { id label description bytes files } }`,
    {},
    { auth: true },
  );
  return data.appLogSections;
}

export async function fetchLogDays(section?: string): Promise<string[]> {
  const data = await gql<{ appLogDays: string[] }>(
    `query AppLogDays($section: String) { appLogDays(section: $section) }`,
    { section },
    { auth: true },
  );
  return data.appLogDays;
}

export async function fetchLogHours(
  day: string,
  section?: string,
): Promise<string[]> {
  const data = await gql<{ appLogHours: string[] }>(
    `query AppLogHours($day: String!, $section: String) {
       appLogHours(day: $day, section: $section)
     }`,
    { day, section },
    { auth: true },
  );
  return data.appLogHours;
}

export async function fetchLogEntries(
  filter: AppLogFilter,
): Promise<{ entries: AppLogEntry[]; total: number }> {
  const data = await gql<{
    appLogEntries: { entries: AppLogEntry[]; total: number };
  }>(
    `query AppLogEntries($input: AppLogFilterInput!) {
       appLogEntries(input: $input) { total entries { ${ENTRY_FIELDS} } }
     }`,
    { input: filter },
    { auth: true },
  );
  return data.appLogEntries;
}

export async function fetchLogStats(day: string): Promise<LogStats> {
  const data = await gql<{ appLogStats: LogStats }>(
    `query AppLogStats($day: String!) {
       appLogStats(day: $day) {
         available day errors warnings infos
         total { key ok err errorRate }
         sections { key ok err errorRate }
         operations { key ok err errorRate }
         routes { key ok err errorRate }
       }
     }`,
    { day },
    { auth: true },
  );
  return data.appLogStats;
}

export async function clearLogs(input: {
  section?: string;
  day?: string;
  resetStats?: boolean;
}): Promise<number> {
  const data = await gql<{ clearAppLogs: number }>(
    `mutation ClearAppLogs($input: ClearAppLogsInput!) { clearAppLogs(input: $input) }`,
    { input },
    { auth: true },
  );
  return data.clearAppLogs;
}

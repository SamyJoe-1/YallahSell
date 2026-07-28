import { gql } from "../graphql";
import type { TableState } from "@/components/table/types";

/** Mirrors backend/src/admin/admin.models.ts ExportJobModel. */
export interface ExportJob {
  id: string;
  status: "queued" | "running" | "ready" | "failed";
  percent: number;
  rowsDone: number;
  rowsTotal: number;
  filename?: string | null;
  downloadUrl?: string | null;
  error?: string | null;
  windowLabel?: string | null;
}

const FIELDS = `id status percent rowsDone rowsTotal filename downloadUrl error windowLabel`;

/**
 * Start an export of the CURRENT view.
 *
 * The filters go up, the columns do not: the server owns the column set per
 * kind, so the sheet is the same projection the screen is and no client can ask
 * for a field it is not allowed to read.
 */
export async function startExport(
  kind: string,
  state: TableState,
): Promise<ExportJob> {
  const res = await gql<{ adminStartExport: ExportJob }>(
    `mutation StartExport($kind: String!, $page: Int, $perPage: Int, $search: String,
                          $sort: String, $dir: SortDir, $datePreset: DatePreset,
                          $dateFrom: String, $dateTo: String) {
       adminStartExport(kind: $kind, page: $page, perPage: $perPage, search: $search,
                        sort: $sort, dir: $dir, datePreset: $datePreset,
                        dateFrom: $dateFrom, dateTo: $dateTo) { ${FIELDS} }
     }`,
    {
      kind,
      // Page/perPage are ignored by the job (it drains every page) but are sent
      // so the mutation takes the identical argument block as the list query —
      // one shape, no per-call special casing.
      page: 1,
      perPage: state.perPage,
      search: (state.values.search as string) || undefined,
      sort: state.sort,
      dir: state.dir,
      datePreset: state.datePreset,
      dateFrom: state.dateFrom,
      dateTo: state.dateTo,
    },
    { auth: true },
  );
  return res.adminStartExport;
}

export async function pollExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ adminExportJob: ExportJob }>(
    `query ExportJob($id: ID!) { adminExportJob(id: $id) { ${FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.adminExportJob;
}

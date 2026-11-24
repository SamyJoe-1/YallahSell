import fs from 'node:fs';
const edit = (F, pairs) => {
  let s = fs.readFileSync(F, 'utf8');
  for (const [a, b] of pairs) {
    if (!s.includes(a)) throw new Error(F + ' MISSING: ' + a.slice(0, 90));
    s = s.replace(a, () => b);
  }
  fs.writeFileSync(F, s);
};

// ── i18n ────────────────────────────────────────────────────────────────────
const pairs = [
  ['nav.clientsGroups', 'Groups', 'المجموعات'],
  ['clients.col.group', 'Group', 'المجموعة'],
  ['clients.groupsTitle', 'Groups · {name}', 'المجموعات · {name}'],
  ['clients.noGroup', 'No group', 'بلا مجموعة'],
  ['clients.setGroup', 'Set Group', 'تعيين مجموعة'],
  ['clients.removeGroup', 'Remove Group', 'إزالة مجموعة'],
  ['clients.pickGroups', 'Choose the groups', 'اختر المجموعات'],
  ['clients.noGroupsYet', 'No groups yet. Create one on the Groups page.', 'لا توجد مجموعات بعد. أنشئ واحدة من صفحة المجموعات.'],
  ['clients.groupSet', 'Groups set on {n} client(s)', 'تم تعيين المجموعات لـ {n} عميل'],
  ['clients.groupRemoved', 'Groups removed from {n} client(s)', 'تمت إزالة المجموعات من {n} عميل'],
  ['groups.title', 'Groups', 'المجموعات'],
  ['groups.col.name', 'Name', 'الاسم'],
  ['groups.col.clients', 'Clients', 'العملاء'],
  ['groups.col.agents', 'Agents', 'الوكلاء'],
  ['groups.create', 'Create group', 'إنشاء مجموعة'],
  ['groups.edit', 'Edit', 'تعديل'],
  ['groups.delete', 'Delete', 'حذف'],
  ['groups.assign', 'Agents', 'الوكلاء'],
  ['groups.nameLabel', 'Group name', 'اسم المجموعة'],
  ['groups.created', 'Group created', 'تم إنشاء المجموعة'],
  ['groups.renamed', 'Group renamed', 'تمت إعادة تسمية المجموعة'],
  ['groups.deleted', 'Group deleted', 'تم حذف المجموعة'],
  ['groups.deleteTitle', 'Delete this group?', 'حذف هذه المجموعة؟'],
  ['groups.deleteBody', '{name} will be unset from every client it is linked to. The clients themselves are not deleted.', 'ستتم إزالة {name} من كل عميل مرتبط بها. لن يتم حذف العملاء أنفسهم.'],
  ['groups.agentsTitle', 'Agents · {name}', 'الوكلاء · {name}'],
  ['groups.agentsHint', 'An agent sees only the clients of the groups assigned to him.', 'يرى الوكيل فقط عملاء المجموعات المسندة إليه.'],
  ['groups.agentsSaved', 'Agents saved', 'تم حفظ الوكلاء'],
  ['groups.noAgents', 'No agents available', 'لا يوجد وكلاء'],
  ['groups.save', 'Save', 'حفظ'],
];
let i18n = fs.readFileSync('src/lib/i18n.tsx', 'utf8');
const q = (x) => JSON.stringify(x);
const block = (i) => pairs.map((p) => `  ${q(p[0])}: ${q(p[i])},`).join('\n') + '\n';
const enAnchor = '  "clients.col.creation": "Creation",\n';
const arAnchor = '  "clients.col.creation": "تاريخ الإنشاء",\n';
if (!i18n.includes(enAnchor) || !i18n.includes(arAnchor)) throw new Error('i18n anchor');
i18n = i18n.replace(enAnchor, () => enAnchor + block(1)).replace(arAnchor, () => arAnchor + block(2));
fs.writeFileSync('src/lib/i18n.tsx', i18n);

// ── ExportDialog + DataTable: let a section bring its own export mutation ───
edit('src/components/table/ExportDialog.tsx', [
  [
    `  buildArgs?: (state: TableState) => Record<string, unknown>;`,
    `  buildArgs?: (state: TableState) => Record<string, unknown>;
  /**
   * With \`buildArgs\`: the section's OWN start/poll pair, in place of the Orders one.
   * (Clients ride this: same job engine, its own mutation and its own grant.)
   */
  exportApi?: {
    start: (args: Record<string, unknown>) => Promise<ExportJob>;
    poll: (id: string) => Promise<ExportJob>;
  };`,
  ],
  [`t, buildArgs, columnOptions }: Props) {`, `t, buildArgs, exportApi, columnOptions }: Props) {`],
  [`        ? await startOrdersExport({`, `        ? await (exportApi?.start ?? startOrdersExport)({`],
  [`(buildArgs ? pollOrdersExportJob : pollExportJob)(`, `(buildArgs ? (exportApi?.poll ?? pollOrdersExportJob) : pollExportJob)(`],
]);
edit('src/components/table/DataTable.tsx', [
  [
    `  exportArgs?: (state: TableState) => Record<string, unknown>;`,
    `  exportArgs?: (state: TableState) => Record<string, unknown>;
  /** With \`exportArgs\`: the section's own start/poll pair (default: Orders'). */
  exportApi?: {
    start: (args: Record<string, unknown>) => Promise<ExportJob>;
    poll: (id: string) => Promise<ExportJob>;
  };`,
  ],
  [`  exportArgs,\n`, `  exportArgs,\n  exportApi,\n`],
  [`        buildArgs={exportArgs}\n`, `        buildArgs={exportArgs}\n        exportApi={exportApi}\n`],
  [`import { NewArrivalsBadge }`, `import type { ExportJob } from "@/lib/api/exports";\nimport { NewArrivalsBadge }`],
]);

// ── API layer ───────────────────────────────────────────────────────────────
edit('src/lib/api/clients.ts', [
  [`  /** Fresh Leads only: archived (soft-deleted) orders. */\n  allOrders: number | null;\n}`, `  /** Fresh Leads only: archived (soft-deleted) orders. */\n  allOrders: number | null;\n  /** The groups this client is in (an agent: only his own; a merchant: none). */\n  groups: Array<{ id: number; name: string }>;\n}`],
  [`  allOrders\`;`, `  allOrders\n  groups { id name }\`;`],
]);
fs.appendFileSync(
  'src/lib/api/clients.ts',
  `
// ── Groups ───────────────────────────────────────────────────────────────────

export interface ClientGroupRow {
  id: number;
  name: string;
  createdAt: string;
  clients: number;
  total: number;
  confirmed: number;
  cancelled: number;
  delivered: number;
  returned: number;
  active: number;
  /** One currency across the group → that currency; several → USD. */
  cod: string;
  sales: string;
  currencySymbol: string;
  agents: Array<{ id: string; name: string }>;
}

export function fetchClientGroups(q: URLSearchParams): Promise<TablePage<ClientGroupRow>> {
  return gql<{ clientGroups: { rows: ClientGroupRow[]; pageInfo: PageInfo } }>(
    \`query ClientGroups($page: Int, $perPage: Int, $search: String) {
       clientGroups(page: $page, perPage: $perPage, search: $search) {
         rows { id name createdAt clients total confirmed cancelled delivered returned active cod sales currencySymbol agents { id name } }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }\`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
    },
    { auth: true },
  ).then((r) => r.clientGroups);
}

export function fetchClientGroupOptions(): Promise<Array<{ id: number; name: string }>> {
  return gql<{ clientGroupOptions: Array<{ id: number; name: string }> }>(
    \`query ClientGroupOptions { clientGroupOptions { id name } }\`,
    {},
    { auth: true },
  ).then((r) => r.clientGroupOptions);
}

export function createClientGroup(name: string): Promise<{ id: number; name: string }> {
  return gql<{ createClientGroup: { id: number; name: string } }>(
    \`mutation CreateClientGroup($input: SaveClientGroupInput!) { createClientGroup(input: $input) { id name } }\`,
    { input: { name } },
    { auth: true },
  ).then((r) => r.createClientGroup);
}

export function renameClientGroup(id: number, name: string): Promise<{ id: number; name: string }> {
  return gql<{ renameClientGroup: { id: number; name: string } }>(
    \`mutation RenameClientGroup($id: Int!, $input: SaveClientGroupInput!) { renameClientGroup(id: $id, input: $input) { id name } }\`,
    { id, input: { name } },
    { auth: true },
  ).then((r) => r.renameClientGroup);
}

export function deleteClientGroup(id: number): Promise<boolean> {
  return gql<{ deleteClientGroup: boolean }>(
    \`mutation DeleteClientGroup($id: Int!) { deleteClientGroup(id: $id) }\`,
    { id },
    { auth: true },
  ).then((r) => r.deleteClientGroup);
}

export function setClientGroups(input: {
  clientIds: string[];
  groupIds: number[];
  mode: "add" | "remove";
}): Promise<number> {
  return gql<{ setClientGroups: number }>(
    \`mutation SetClientGroups($input: SetClientGroupsInput!) { setClientGroups(input: $input) }\`,
    { input },
    { auth: true },
  ).then((r) => r.setClientGroups);
}

export function setClientGroupAgents(groupId: number, agentIds: string[]): Promise<boolean> {
  return gql<{ setClientGroupAgents: boolean }>(
    \`mutation SetClientGroupAgents($groupId: Int!, $agentIds: [ID!]!) { setClientGroupAgents(groupId: $groupId, agentIds: $agentIds) }\`,
    { groupId, agentIds },
    { auth: true },
  ).then((r) => r.setClientGroupAgents);
}

// ── Export (the Clients sheet: its own mutation, its own \`clients.export\` grant) ──

const EXPORT_FIELDS = "id status percent rowsDone rowsTotal filename downloadUrl error windowLabel";

export async function startClientsExport(args: Record<string, unknown>): Promise<ExportJob> {
  const res = await gql<{ clientsStartExport: ExportJob }>(
    \`mutation StartClientsExport($tab: ClientTab, $search: String, $ids: [ID!], $columns: [String!], $perPage: Int) {
       clientsStartExport(tab: $tab, search: $search, ids: $ids, columns: $columns, perPage: $perPage) { \${EXPORT_FIELDS} }
     }\`,
    args,
    { auth: true },
  );
  return res.clientsStartExport;
}

export async function pollClientsExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ clientsExportJob: ExportJob }>(
    \`query ClientsExportJob($id: ID!) { clientsExportJob(id: $id) { \${EXPORT_FIELDS} } }\`,
    { id },
    { auth: true },
  );
  return res.clientsExportJob;
}
`,
);
edit('src/lib/api/clients.ts', [[`import type { PageInfo, TablePage } from "@/components/table/types";`, `import type { PageInfo, TablePage } from "@/components/table/types";\nimport type { ExportJob } from "./exports";`]]);

// ── Nav ─────────────────────────────────────────────────────────────────────
edit('src/lib/nav.ts', [
  [
    `          { key: "clients-hidden", labelKey: "nav.clientsHidden", href: "/clients?view=hidden" },
        ],
      },`,
    `          { key: "clients-hidden", labelKey: "nav.clientsHidden", href: "/clients?view=hidden" },
          // Last row: group management (create / rename / delete / assign to agents).
          { key: "clients-groups", labelKey: "nav.clientsGroups", href: "/clients/groups", permission: "clients.groups" },
        ],
      },
      {
        // An AGENT's Clients: only the clients of the groups assigned to him. Staff
        // already have the full group above, so \`visibleSections\` drops this one for
        // anyone holding \`clients.view\`.
        key: "clients-agent",
        labelKey: "nav.clients",
        icon: "users",
        permission: "clients.viewGroups",
        children: [
          { key: "clients-all", labelKey: "nav.clientsAll", href: "/clients" },
          { key: "clients-active", labelKey: "nav.clientsActive", href: "/clients?view=active" },
          { key: "clients-junk", labelKey: "nav.clientsJunk", href: "/clients?view=junk" },
          { key: "clients-fresh", labelKey: "nav.clientsFresh", href: "/clients?view=fresh" },
        ],
      },`,
  ],
  [
    `      .filter((e) => e.key !== "agents" || !permissions.includes("users.view"))`,
    `      .filter((e) => e.key !== "agents" || !permissions.includes("users.view"))
      // The agent's Clients group is for people WITHOUT the staff one.
      .filter((e) => e.key !== "clients-agent" || !permissions.includes("clients.view"))`,
  ],
]);
console.log('ok');

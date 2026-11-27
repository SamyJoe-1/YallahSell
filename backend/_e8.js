const fs=require('fs');const ed=require('./_ed.js');
function prepend(p,line){let s=fs.readFileSync(p,'utf8');const c=s.includes('\r\n');if(s.includes(line))return;fs.writeFileSync(p,line+(c?'\r\n':'\n')+s);}
const IMP=`import type { AgencyScopeArg } from '../scope/merchant-scope';`;
prepend('src/reports/reports.models.ts',IMP);
// stock models
ed('src/stock-report/stock-report.models.ts',[[`@InputType()
export class StockReportFilterInput {`,`@InputType()
export class StockReportFilterInput {
  /** Server-set by the resolver (127). NOT a GraphQL field — clients cannot send it. */
  agencyScope?: AgencyScopeArg;
`]]);
prepend('src/stock-report/stock-report.models.ts',IMP);
// reports.sql
ed('src/reports/reports.sql.ts',[
[`  merchantId?: bigint;`,`  merchantId?: bigint;
  /** 127 — an agency's merchant set; ANDed with \`merchantId\`. */
  agencyScope?: { ids: bigint[]; token: string };`],
[`  if (scope.merchantId != null) {
    parts.push(Prisma.sql\`o.merchant_id = \${scope.merchantId}\`);
  }`,`  if (scope.merchantId != null) {
    parts.push(Prisma.sql\`o.merchant_id = \${scope.merchantId}\`);
  }
  if (scope.agencyScope) {
    parts.push(
      scope.agencyScope.ids.length
        ? Prisma.sql\`o.merchant_id IN (\${Prisma.join(scope.agencyScope.ids)})\`
        : Prisma.sql\`1 = 0\`,
    );
  }`]]);
// reports/insights/op-perf: scope build + sig
const buildOld=`      merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
      agentId:`;
const buildNew=`      merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
      agencyScope: input.agencyScope,
      agentId:`;
const sigOld=`m: scope.merchantId?.toString() ?? null,`;
const sigNew=`m: scope.merchantId?.toString() ?? null,
          ag: scope.agencyScope?.token ?? null,`;
ed('src/reports/reports.service.ts',[[buildOld,buildNew],[sigOld,sigNew]]);
ed('src/operation-performance/operation-performance.service.ts',[[buildOld,buildNew],[sigOld,sigNew]]);
let s=fs.readFileSync('src/insights/insights.service.ts','utf8');
s=s.replace(buildOld.replace(/\n/g,s.includes('\r\n')?'\r\n':'\n'),buildNew.replace(/\n/g,s.includes('\r\n')?'\r\n':'\n'));
fs.writeFileSync('src/insights/insights.service.ts',s);

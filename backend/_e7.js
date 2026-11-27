const ed=require('./_ed.js');
const imp=`import type { AgencyScopeArg } from '../scope/merchant-scope';\n`;
// models
ed('src/reports/reports.models.ts',[[`@InputType()
export class ReportFilterInput {`,`@InputType()
export class ReportFilterInput {
  /** Server-set by the resolver (127). NOT a GraphQL field — clients cannot send it. */
  agencyScope?: AgencyScopeArg;
`],[`@InputType()
export class ReportFilterInput`.slice(0,0)+`import `,imp+`import `]].slice(0,1));

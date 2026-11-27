const fs=require('fs');
for(const f of ['reports/reports','insights/insights','operation-performance/operation-performance','stock-report/stock-report']){
 const p=`src/${f}.resolver.ts`;let s=fs.readFileSync(p,'utf8');const c=s.includes('\r\n');s=s.replace(/\r\n/g,'\n');
 // constructor
 s=s.replace(/(    private readonly authz: AuthzService,\n(?:.*\n)?)  \) \{\}/,(m,a)=>a+'    private readonly scope: MerchantScopeService,\n  ) {}');
 s=s.replace("    if (perms.has('reports.view')) return filter;","    if (perms.has('reports.view')) return filter;\n    // 127 — an active agency is AND-scoped to its merchant set.\n    if (perms.has('reports.viewAgency')) return this.scope.scopeReportFilter(me, filter);");
 s="import { MerchantScopeService } from '../scope/merchant-scope.service';\n"+s;
 fs.writeFileSync(p,c?s.replace(/\n/g,'\r\n'):s);
}

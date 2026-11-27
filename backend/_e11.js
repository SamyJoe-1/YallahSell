const ed=require('./_ed.js');
ed('src/stock-report/stock-report.service.ts',[[`    const merchantGuard = Prisma.join(
      [
        ...(scope.merchantId != null ? [guardFor([scope.merchantId])] : []),
        ...(scope.agencyScope ? [guardFor(scope.agencyScope.ids)] : []),
      ],
      ' ',
    );`,`    const merchantGuard = Prisma.sql\`\${scope.merchantId != null ? guardFor([scope.merchantId]) : Prisma.empty} \${scope.agencyScope ? guardFor(scope.agencyScope.ids) : Prisma.empty}\`;`]]);

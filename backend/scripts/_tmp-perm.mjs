import fs from 'node:fs';
const edit = (F, pairs) => { let s = fs.readFileSync(F, 'utf8'); for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(F + ' MISSING ' + a.slice(0, 60)); s = s.replace(a, () => b); } fs.writeFileSync(F, s); };
edit('prisma/permissions.mjs', [
  ["  ['clients.delete', 'clients'],", `  ['clients.delete', 'clients'],
  //   clients.viewGroups  an AGENT's view: only the clients of the groups assigned to him
  //                       (Clients ▸ Groups ▸ Assign agents). View + Create order, nothing else.
  //   clients.groups      Set / Remove group in bulk, and the Groups page (create, rename,
  //                       delete, assign agents). Staff.
  //   clients.export      export the Clients table (scoped exactly like the screen).
  ['clients.viewGroups', 'clients'],
  ['clients.groups', 'clients'],
  ['clients.export', 'clients'],`],
  ["  'clients.viewOwn',\n  'wallet.view',", "  'clients.viewOwn',\n  'clients.export',\n  'wallet.view',"],
]);
edit('prisma/roles.mjs', [
  ["  'orders.create',\n  'orders.export',\n  'reports.viewOwnAgent',\n  // Sees only HIS OWN numbers on the new Agent-analytics page (agent_id = me).\n];\n\n/**\n * Marketing", "  'orders.create',\n  'orders.export',\n  'reports.viewOwnAgent',\n  // Sees only HIS OWN numbers on the new Agent-analytics page (agent_id = me).\n  // Clients of the groups assigned to him only (View + Create order), and export of those.\n  'clients.viewGroups',\n  'clients.export',\n];\n\n/**\n * Marketing"],
  ["  'orders.create',\n  'orders.import',\n  'orders.export',\n  'reports.viewOwnAgent',", "  'orders.create',\n  'orders.import',\n  'orders.export',\n  'reports.viewOwnAgent',\n  'clients.viewGroups',\n  'clients.export',"],
]);
console.log('ok');

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FK_QUERY = void 0;
exports.foldForeignKeys = foldForeignKeys;
exports.purgeOrder = purgeOrder;
exports.classifyEdges = classifyEdges;
exports.FK_QUERY = `
  SELECT rc.constraint_name             AS constraint_name,
         rc.table_name                  AS child,
         kcu.column_name                AS child_column,
         rc.referenced_table_name       AS parent,
         kcu.referenced_column_name     AS parent_column,
         rc.delete_rule                 AS delete_rule
    FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_schema = rc.constraint_schema
     AND kcu.constraint_name   = rc.constraint_name
   WHERE rc.constraint_schema = DATABASE()
   ORDER BY kcu.ordinal_position
`;
function foldForeignKeys(rows) {
    const byName = new Map();
    for (const r of rows) {
        const key = `${r.child}.${r.constraint_name}`;
        const existing = byName.get(key);
        if (existing) {
            existing.childColumns.push(r.child_column);
            existing.parentColumns.push(r.parent_column);
            continue;
        }
        byName.set(key, {
            constraint: r.constraint_name,
            child: r.child,
            childColumns: [r.child_column],
            parent: r.parent,
            parentColumns: [r.parent_column],
            onDelete: r.delete_rule.toUpperCase(),
        });
    }
    return [...byName.values()];
}
function purgeOrder(tables, fks) {
    const set = new Set(tables);
    const childrenOf = new Map();
    for (const t of tables)
        childrenOf.set(t, new Set());
    for (const fk of fks) {
        if (!set.has(fk.child) || !set.has(fk.parent))
            continue;
        if (fk.child === fk.parent)
            continue;
        childrenOf.get(fk.parent)?.add(fk.child);
    }
    const out = [];
    const state = new Map();
    const visit = (table) => {
        const s = state.get(table);
        if (s !== undefined)
            return;
        state.set(table, 'visiting');
        for (const child of childrenOf.get(table) ?? [])
            visit(child);
        state.set(table, 'done');
        out.push(table);
    };
    for (const t of tables)
        visit(t);
    return out;
}
function classifyEdges(tables, fks) {
    const set = new Set(tables);
    const blocking = [];
    const collateral = [];
    const nulling = [];
    for (const fk of fks) {
        if (!set.has(fk.parent))
            continue;
        switch (fk.onDelete) {
            case 'CASCADE':
                collateral.push(fk);
                break;
            case 'SET NULL':
                nulling.push(fk);
                break;
            default:
                blocking.push(fk);
        }
    }
    return { blocking, collateral, nulling };
}
//# sourceMappingURL=fk-graph.js.map
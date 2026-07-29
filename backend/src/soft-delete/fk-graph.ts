/**
 * The database's OWN foreign-key graph, read at runtime from
 * `information_schema` — not a second copy of the relations maintained by hand.
 *
 * WHY THIS EXISTS
 * A soft delete can be reasoned about with a written plan (see cascade-plan.ts)
 * because nothing is actually removed: a wrong predicate archives too much or
 * too little, and either is reversible. A HARD delete has no such slack. It
 * meets real constraints in a real order, and getting either wrong produces one
 * of exactly two failures:
 *
 *   • wrong ORDER  → MySQL refuses the parent while a child still points at it,
 *                    and the whole purge rolls back mid-way,
 *   • missed EDGE  → a RESTRICT constraint the plan never mentioned aborts the
 *                    transaction, or a CASCADE the plan never mentioned quietly
 *                    destroys rows nobody agreed to delete.
 *
 * A hand-written list of relations is guaranteed to drift from the schema — the
 * next migration adds a table and nobody remembers this file. So the order and
 * the blockers are DERIVED from the constraints that are actually installed. If
 * a future migration adds an FK, this code sees it on the next boot.
 *
 * Cost: two information_schema queries per database, memoised for the process
 * lifetime. Purging is a rare, deliberate, admin-initiated act — this is a cold
 * path by definition, and its correctness matters far more than its latency.
 */

export interface ForeignKey {
  constraint: string;
  /** Table holding the FK column — the CHILD. */
  child: string;
  childColumns: string[];
  /** Table being pointed at — the PARENT. */
  parent: string;
  parentColumns: string[];
  /** CASCADE | SET NULL | RESTRICT | NO ACTION */
  onDelete: string;
}

/** Row shape returned by the introspection query. */
interface RawFk {
  constraint_name: string;
  child: string;
  child_column: string;
  parent: string;
  parent_column: string;
  delete_rule: string;
}

export const FK_QUERY = `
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

/** Fold the per-column rows into one entry per constraint (composite FKs). */
export function foldForeignKeys(rows: RawFk[]): ForeignKey[] {
  const byName = new Map<string, ForeignKey>();
  for (const r of rows) {
    // The constraint NAME alone is not unique across tables in MySQL, so the
    // child table is part of the identity. `fk_sku_offer` and `fk_sku_lane` are
    // both two-column constraints on the same child — folding on name only
    // would merge columns from different constraints and produce an order that
    // is subtly wrong in exactly the case that is hardest to notice.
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

/**
 * Order the purge: every CHILD before its PARENT.
 *
 * A depth-first topological sort over "child depends on parent", emitting
 * children first. Self-references (a table pointing at itself) and cycles are
 * tolerated rather than thrown on — MySQL permits both, and a purge must not be
 * blocked by a graph shape the schema is allowed to have. A cycle simply keeps
 * whatever relative order it was found in; the transaction is the safety net.
 *
 * Only tables in `tables` are ordered; edges to anything outside that set are
 * ignored here and handled as blockers/collateral by `classifyEdges`.
 */
export function purgeOrder(tables: string[], fks: ForeignKey[]): string[] {
  const set = new Set(tables);

  // Parent → its children. The traversal runs in this direction and emits in
  // POST-ORDER, which is the only shape that guarantees the property that
  // matters: a table is emitted after EVERY table that points at it.
  //
  // The tempting alternative — walk child → parent and emit on entry — looks
  // equivalent and is not. Descending from `product_skus` it emits `products`
  // immediately, before `product_country_offers` and `service_requests` have
  // been visited at all, so the parent is deleted first and MySQL's own CASCADE
  // takes the remaining children out from under their statements. Nothing
  // breaks and nothing is left behind; the DELETEs simply report 0 rows, and
  // the receipt under-counts what was destroyed. That is a lie in an audit
  // record, which is the one thing a purge log cannot be.
  const childrenOf = new Map<string, Set<string>>();
  for (const t of tables) childrenOf.set(t, new Set());
  for (const fk of fks) {
    if (!set.has(fk.child) || !set.has(fk.parent)) continue;
    if (fk.child === fk.parent) continue;
    childrenOf.get(fk.parent)?.add(fk.child);
  }

  const out: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();

  const visit = (table: string): void => {
    const s = state.get(table);
    // 'visiting' means we re-entered a table already on the stack — a cycle.
    // Return rather than recurse forever; the transaction is the safety net.
    if (s !== undefined) return;
    state.set(table, 'visiting');
    for (const child of childrenOf.get(table) ?? []) visit(child);
    state.set(table, 'done');
    out.push(table);
  };

  for (const t of tables) visit(t);
  return out;
}

export interface EdgeClassification {
  /**
   * FKs that will REFUSE the delete if anything outside the batch still points
   * at a row inside it. These must be checked before the transaction opens —
   * hitting one mid-purge rolls back work already done and reports a driver
   * error instead of a sentence a human can act on.
   */
  blocking: ForeignKey[];
  /**
   * FKs the database will follow on its own, destroying rows the batch never
   * mentioned (a product's collection memberships, a user's sessions). Not an
   * error — it is the correct behaviour — but it must be COUNTED and shown,
   * because "delete 8 rows" that actually deletes 40 is not informed consent.
   */
  collateral: ForeignKey[];
  /** SET NULL edges: the referencing row survives with a nulled column. */
  nulling: ForeignKey[];
}

/** Split the edges pointing INTO the purge set by what MySQL will do with them. */
export function classifyEdges(tables: string[], fks: ForeignKey[]): EdgeClassification {
  const set = new Set(tables);
  const blocking: ForeignKey[] = [];
  const collateral: ForeignKey[] = [];
  const nulling: ForeignKey[] = [];

  for (const fk of fks) {
    if (!set.has(fk.parent)) continue; // points at something we are not deleting
    switch (fk.onDelete) {
      case 'CASCADE':
        collateral.push(fk);
        break;
      case 'SET NULL':
        nulling.push(fk);
        break;
      default: // RESTRICT / NO ACTION
        blocking.push(fk);
    }
  }
  return { blocking, collateral, nulling };
}

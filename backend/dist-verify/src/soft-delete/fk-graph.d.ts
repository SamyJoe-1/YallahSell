export interface ForeignKey {
    constraint: string;
    child: string;
    childColumns: string[];
    parent: string;
    parentColumns: string[];
    onDelete: string;
}
interface RawFk {
    constraint_name: string;
    child: string;
    child_column: string;
    parent: string;
    parent_column: string;
    delete_rule: string;
}
export declare const FK_QUERY = "\n  SELECT rc.constraint_name             AS constraint_name,\n         rc.table_name                  AS child,\n         kcu.column_name                AS child_column,\n         rc.referenced_table_name       AS parent,\n         kcu.referenced_column_name     AS parent_column,\n         rc.delete_rule                 AS delete_rule\n    FROM information_schema.referential_constraints rc\n    JOIN information_schema.key_column_usage kcu\n      ON kcu.constraint_schema = rc.constraint_schema\n     AND kcu.constraint_name   = rc.constraint_name\n   WHERE rc.constraint_schema = DATABASE()\n   ORDER BY kcu.ordinal_position\n";
export declare function foldForeignKeys(rows: RawFk[]): ForeignKey[];
export declare function purgeOrder(tables: string[], fks: ForeignKey[]): string[];
export interface EdgeClassification {
    blocking: ForeignKey[];
    collateral: ForeignKey[];
    nulling: ForeignKey[];
}
export declare function classifyEdges(tables: string[], fks: ForeignKey[]): EdgeClassification;
export {};

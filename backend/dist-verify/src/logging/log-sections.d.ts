export declare const GENERAL_SECTION = "general";
export interface LogSection {
    id: string;
    label: string;
    description: string;
    ops?: string[];
    routes?: string[];
}
export declare const LOG_SECTIONS: readonly LogSection[];
export declare const LOG_SECTION_IDS: readonly string[];
export declare function isKnownSection(id: string): boolean;
export declare function getSection(id: string): LogSection | undefined;
export declare function resolveSection(input: {
    section?: string;
    op?: string;
    route?: string;
}): string;
export declare function normalizeRoute(route: string): string;

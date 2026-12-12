import { AdminListArgs, DatePreset } from './admin.args';
import type { PageInfoModel } from './admin.models';
export interface DateWindow {
    gte?: Date;
    lt?: Date;
}
export declare function numericIds(ids?: readonly string[]): number[] | undefined;
export declare function resolveDateWindow(preset: DatePreset, from?: string, to?: string, now?: Date): DateWindow;
export declare function describeWindow(w: DateWindow): string;
export declare function paginate(args: Pick<AdminListArgs, 'page' | 'perPage'>, total: number): {
    skip: number;
    take: number;
    info: Omit<PageInfoModel, never>;
};
export declare function orderBy<T extends Record<string, unknown>>(map: Record<string, (dir: 'asc' | 'desc') => T>, key: string | undefined, dir: 'asc' | 'desc', fallback: string): T;

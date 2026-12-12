import type { QsTargetStatus, StatusMapOverride } from './qs.types';
export interface MappedStatus {
    status: QsTargetStatus;
    hold: boolean;
    recognised: boolean;
}
export declare function mapQsStatus(code: string, override?: StatusMapOverride | null): MappedStatus;
export declare function isFinal(m: MappedStatus): boolean;

import { type SignalSection } from './signals.types';
export declare const SignalSectionEnum: Record<SignalSection, SignalSection>;
export declare class SectionBadgeModel {
    section: SignalSection;
    count: number;
    capped: boolean;
}

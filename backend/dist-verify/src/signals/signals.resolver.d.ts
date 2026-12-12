import type { AuthContextUser } from '../auth/auth.types';
import { SignalsService } from './signals.service';
import { SectionBadgeModel } from './signals.models';
import type { SignalSection } from './signals.types';
export declare class SignalsResolver {
    private readonly signals;
    constructor(signals: SignalsService);
    sectionBadges(me: AuthContextUser): Promise<SectionBadgeModel[]>;
    dismissSectionBadge(section: SignalSection, me: AuthContextUser): Promise<boolean>;
}

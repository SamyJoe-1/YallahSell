import { requestMeta } from '../auth/decorators/current-user.decorator';
import { BlogAnalyticsService } from './blog.analytics.service';
import { BlogThrottleService } from './blog.throttle';
export declare class BlogBeaconController {
    private readonly analytics;
    private readonly throttle;
    constructor(analytics: BlogAnalyticsService, throttle: BlogThrottleService);
    event(body: unknown, req: Parameters<typeof requestMeta>[0]): Promise<void>;
}

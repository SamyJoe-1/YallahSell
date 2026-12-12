import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { NotificationsBus } from './notifications.bus';
import { NotificationsService } from './notifications.service';
export declare class NotificationsController {
    private readonly bus;
    private readonly notifications;
    private readonly authz;
    constructor(bus: NotificationsBus, notifications: NotificationsService, authz: AuthzService);
    stream(req: AuthedRequest, res: Response): Promise<void>;
}

import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { CustomPlatformService } from './custom-platform.service';
export declare class CustomPlatformPayloadController {
    private readonly platforms;
    private readonly authz;
    constructor(platforms: CustomPlatformService, authz: AuthzService);
    download(id: number, req: AuthedRequest, res: Response): Promise<void>;
}

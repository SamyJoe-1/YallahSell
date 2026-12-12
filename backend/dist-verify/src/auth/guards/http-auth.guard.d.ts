import { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { TokenService } from '../token.service';
export type AuthedRequest = Request & {
    user: {
        id: bigint;
        roleId: bigint | null;
    };
};
export declare class HttpAuthGuard implements CanActivate {
    private readonly tokens;
    constructor(tokens: TokenService);
    canActivate(context: ExecutionContext): Promise<boolean>;
}

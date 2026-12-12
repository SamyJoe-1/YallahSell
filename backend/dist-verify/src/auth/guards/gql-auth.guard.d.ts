import { CanActivate, ExecutionContext } from '@nestjs/common';
import { TokenService } from '../token.service';
export declare class GqlAuthGuard implements CanActivate {
    private readonly tokens;
    constructor(tokens: TokenService);
    canActivate(context: ExecutionContext): Promise<boolean>;
}

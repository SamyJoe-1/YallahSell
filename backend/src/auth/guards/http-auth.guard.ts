import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { TokenService } from '../token.service';

/** A request that has passed this guard carries a verified user. */
export type AuthedRequest = Request & {
  user: { id: bigint; roleId: bigint | null };
};

/**
 * The HTTP twin of GqlAuthGuard.
 *
 * Same token verification, different context extraction: `GqlExecutionContext`
 * reaches into a GraphQL context object that simply does not exist on a plain
 * REST request, so reusing the GraphQL guard on a controller yields `undefined`
 * and a confusing 401. Two small guards beat one guard branching on transport.
 */
@Injectable()
export class HttpAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw AppException.unauthenticated();

    const payload = await this.tokens.verifyAccess(token);
    const userId = BigInt(payload.sub);

    // Same account kill-switch check as GqlAuthGuard — a disabled user loses
    // the REST surface (exports, downloads) on their next request too.
    if (!(await this.tokens.isAccountActive(userId))) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'Your account is disabled. Contact support.',
      );
    }

    (req as AuthedRequest).user = {
      id: userId,
      roleId: payload.roleId ? BigInt(payload.roleId) : null,
    };
    return true;
  }
}

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { Request } from 'express';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { TokenService } from '../token.service';

/**
 * Verifies the stateless access JWT from the Authorization header and puts a
 * minimal user ({ id, roleId }) on the request. No DB hit here — access tokens
 * are self-contained (CLAUDE.md §6: stateless, horizontally scalable).
 */
@Injectable()
export class GqlAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req: Request = GqlExecutionContext.create(context).getContext().req;
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw AppException.unauthenticated();

    const payload = await this.tokens.verifyAccess(token);
    const userId = BigInt(payload.sub);

    // The one thing a stateless token cannot carry: whether the account was
    // disabled AFTER it was issued. One Redis GET (see TokenService), so a user
    // an admin just disabled loses the dashboard on their very next request
    // rather than whenever their 15-minute access token happens to expire.
    if (!(await this.tokens.isAccountActive(userId))) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'Your account is disabled. Contact support.',
      );
    }

    (req as Request & { user?: unknown }).user = {
      id: userId,
      roleId: payload.roleId ? BigInt(payload.roleId) : null,
    };
    return true;
  }
}

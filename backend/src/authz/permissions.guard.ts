import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { AppException } from '../common/errors/app.exception';
import { AuthzService } from './authz.service';
import { PERMISSIONS_KEY } from './permissions.decorator';
import type { AuthContextUser } from '../auth/auth.types';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authz: AuthzService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (required.length === 0) return true;

    const gqlCtx = GqlExecutionContext.create(context);
    const user: AuthContextUser | undefined = gqlCtx.getContext().req?.user;
    if (!user) throw AppException.unauthenticated();

    const ok = await this.authz.hasAll(user.id, required);
    if (!ok) throw AppException.forbidden();
    return true;
  }
}

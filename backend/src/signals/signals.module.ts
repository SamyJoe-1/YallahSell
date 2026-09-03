import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthzModule } from '../authz/authz.module';
import { AuthModule } from '../auth/auth.module';
import { SignalsService } from './signals.service';
import { SignalsResolver } from './signals.resolver';

/**
 * @Global, for the same reason NotificationsModule and ActivityModule are.
 *
 * Auth, products and orders all record signals today, and every section added
 * later will. The alternative is importing this into every feature module
 * forever, and the one that forgets is a section whose counter silently never
 * moves — a failure that is invisible until somebody asks why they were never
 * told about the last forty sign-ups.
 */
@Global()
@Module({
  // AuthModule for TokenService — `GqlAuthGuard` on the resolver verifies the
  // access token with it. NOT a cycle, for the same reason it is not one in
  // NotificationsModule: AuthModule does not import this one, it reaches
  // SignalsService through the @Global registry.
  imports: [PrismaModule, AuthzModule, AuthModule],
  providers: [SignalsService, SignalsResolver],
  exports: [SignalsService],
})
export class SignalsModule {}

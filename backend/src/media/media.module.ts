import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { MediaResolver } from './media.resolver';

/**
 * Media upload. `uploadMedia` accepts `products.manage` (staff, any folder) or
 * `products.request` (merchant, pinned to `products/`); avatar/banner are
 * auth-only — see the resolver.
 */
@Module({
  imports: [AuthModule, AuthzModule],
  providers: [MediaResolver],
})
export class MediaModule {}

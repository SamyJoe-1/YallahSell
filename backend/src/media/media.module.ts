import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { MediaResolver } from './media.resolver';

/** Media upload. Guarded by `products.manage` — see the resolver. */
@Module({
  imports: [AuthModule, AuthzModule],
  providers: [MediaResolver],
})
export class MediaModule {}

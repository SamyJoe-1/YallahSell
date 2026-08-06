import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ProfileResolver } from './profile.resolver';
import { ProfileService } from './profile.service';

/** The user profile page — see the resolver for the guard split. */
@Module({
  imports: [AuthModule, AuthzModule],
  providers: [ProfileResolver, ProfileService],
  exports: [ProfileService],
})
export class ProfileModule {}

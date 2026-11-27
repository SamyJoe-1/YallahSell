import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { AuthResolver } from './auth.resolver';
import { TokenService } from './token.service';
import { GoogleService } from './google.service';
import { AuthThrottleService } from './auth-throttle.service';
import { GqlAuthGuard } from './guards/gql-auth.guard';
import { OtpModule } from '../otp/otp.module';
import { LegacyLinkModule } from '../legacy-link/legacy-link.module';

@Module({
  imports: [JwtModule.register({}), OtpModule, LegacyLinkModule],
  providers: [
    AuthService,
    AuthResolver,
    TokenService,
    GoogleService,
    AuthThrottleService,
    GqlAuthGuard,
  ],
  exports: [TokenService, GqlAuthGuard, AuthThrottleService],
})
export class AuthModule {}

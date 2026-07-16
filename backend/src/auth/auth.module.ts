import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { AuthResolver } from './auth.resolver';
import { TokenService } from './token.service';
import { GoogleService } from './google.service';
import { GqlAuthGuard } from './guards/gql-auth.guard';
import { OtpModule } from '../otp/otp.module';

@Module({
  imports: [JwtModule.register({}), OtpModule],
  providers: [
    AuthService,
    AuthResolver,
    TokenService,
    GoogleService,
    GqlAuthGuard,
  ],
  exports: [TokenService, GqlAuthGuard],
})
export class AuthModule {}

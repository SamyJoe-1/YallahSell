import { UseGuards } from '@nestjs/common';
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AuthService } from './auth.service';
import { GqlAuthGuard } from './guards/gql-auth.guard';
import { CurrentUser, requestMeta } from './decorators/current-user.decorator';
import type { AuthContextUser } from './auth.types';
import {
  AdditionalInfoInput,
  ChangeMyPasswordInput,
  CompleteProfileInput,
  ConfirmMyEmailInput,
  GoogleLoginInput,
  IdentityInput,
  LoginInput,
  LogoutInput,
  PhoneCheckInput,
  RedeemAccessLinkInput,
  RefreshInput,
  RegisterInput,
  RequestPasswordResetInput,
  ResendEmailOtpInput,
  ResetPasswordInput,
  UpdateUserTimezoneInput,
  VerifyPasswordResetCodeInput,
  VerifyEmailInput,
  VerifyLoginOtpInput,
} from './dto/auth.inputs';
import { ConfigService } from '@nestjs/config';
import {
  AuthConfig,
  AuthPayload,
  AuthTokens,
  AuthUser,
  DetectedCountry,
  LoginResult,
  OkResult,
  PasswordResetToken,
  PhoneCheck,
  RegisterResult,
  SessionModel,
} from './models/auth.models';

const ok = (message?: string): OkResult => ({ ok: true, message });

@Resolver()
export class AuthResolver {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Query(() => AuthConfig)
  authConfig(): AuthConfig {
    return { googleClientId: this.config.get<string>('google.clientId') ?? '' };
  }

  /**
   * Visitor's country, read from Cloudflare's `CF-IPCountry` edge header (the
   * origin is only reachable through Cloudflare — see requestMeta). No lookup,
   * no dependency, no per-request cost. Null when the header is absent (local
   * dev) or Cloudflare couldn't tell (`XX`) / saw Tor (`T1`): the form then
   * leaves the country EMPTY rather than guessing one.
   * Cache policy: none — a header read; nothing to cache.
   */
  @Query(() => DetectedCountry)
  detectCountry(@Context() ctx: { req: any }): DetectedCountry {
    const raw = ctx.req.headers['cf-ipcountry'];
    const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    return {
      countryCode: /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' ? code : null,
    };
  }

  /**
   * Public phone normalization — the SAME function register runs, so the
   * form's live check and /phone-checker show exactly what would be stored.
   * Cache policy: none — pure CPU, no DB/Redis read to save. Rate-limited.
   */
  @Query(() => PhoneCheck)
  phoneCheck(
    @Args('input') input: PhoneCheckInput,
    @Context() ctx: { req: any },
  ): Promise<PhoneCheck> {
    return this.auth.checkPhone(input, requestMeta(ctx.req));
  }

  // ── registration ──
  @Mutation(() => RegisterResult)
  register(
    @Args('input') input: RegisterInput,
    @Context() ctx: { req: any },
  ): Promise<RegisterResult> {
    return this.auth.register(input, requestMeta(ctx.req));
  }

  @Mutation(() => OkResult)
  async registerAdditionalInfo(
    @Args('input') input: AdditionalInfoInput,
  ): Promise<OkResult> {
    await this.auth.saveAdditionalInfo(input);
    return ok('Saved.');
  }

  @Mutation(() => OkResult)
  async registerIdentity(
    @Args('input') input: IdentityInput,
  ): Promise<OkResult> {
    await this.auth.saveIdentity(input);
    return ok('Documents uploaded.');
  }

  @Mutation(() => OkResult)
  async resendEmailOtp(
    @Args('input') input: ResendEmailOtpInput,
  ): Promise<OkResult> {
    await this.auth.resendEmailOtp(input.registrationToken);
    return ok('A new code has been sent.');
  }

  @Mutation(() => AuthPayload)
  verifyEmail(
    @Args('input') input: VerifyEmailInput,
    @Context() ctx: { req: any },
  ): Promise<AuthPayload> {
    return this.auth.verifyEmail(input, requestMeta(ctx.req));
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async sendMyEmailVerification(
    @CurrentUser() user: AuthContextUser,
  ): Promise<OkResult> {
    await this.auth.sendMyEmailVerification(user.id);
    return ok('A code has been sent.');
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async confirmMyEmail(
    @Args('input') input: ConfirmMyEmailInput,
    @CurrentUser() user: AuthContextUser,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.confirmMyEmail(user.id, input.code, requestMeta(ctx.req));
    return ok('Email verified.');
  }

  // ── login ──
  @Mutation(() => LoginResult)
  login(
    @Args('input') input: LoginInput,
    @Context() ctx: { req: any },
  ): Promise<LoginResult> {
    return this.auth.login(input, requestMeta(ctx.req));
  }

  @Mutation(() => LoginResult)
  verifyLoginOtp(
    @Args('input') input: VerifyLoginOtpInput,
    @Context() ctx: { req: any },
  ): Promise<LoginResult> {
    return this.auth.verifyLoginOtp(input, requestMeta(ctx.req));
  }

  @Mutation(() => AuthPayload)
  loginWithGoogle(
    @Args('input') input: GoogleLoginInput,
    @Context() ctx: { req: any },
  ): Promise<AuthPayload> {
    return this.auth.loginWithGoogle(input, requestMeta(ctx.req));
  }

  // ── password reset ──
  @Mutation(() => OkResult)
  async requestPasswordReset(
    @Args('input') input: RequestPasswordResetInput,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.requestPasswordReset(input.email, requestMeta(ctx.req));
    return ok(
      'If an account exists for that email, a reset code has been sent.',
    );
  }

  @Mutation(() => PasswordResetToken)
  verifyPasswordResetCode(
    @Args('input') input: VerifyPasswordResetCodeInput,
    @Context() ctx: { req: any },
  ): Promise<PasswordResetToken> {
    return this.auth.verifyPasswordResetCode(
      input.email,
      input.code,
      requestMeta(ctx.req),
    );
  }

  @Mutation(() => OkResult)
  async resetPassword(
    @Args('input') input: ResetPasswordInput,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.resetPassword(input, requestMeta(ctx.req));
    return ok('Password updated. You can sign in now.');
  }

  // ── tokens / sessions ──
  @Mutation(() => AuthTokens)
  refreshToken(
    @Args('input') input: RefreshInput,
    @Context() ctx: { req: any },
  ): Promise<AuthTokens> {
    return this.auth.refresh(input.refreshToken, requestMeta(ctx.req));
  }

  /**
   * Redeem an Access Link — the one-time URL an operator minted from the Users
   * list. PUBLIC (no guard): the caller is not yet authenticated, the token IS
   * the credential. Single-use + 5-minute expiry are enforced in the service;
   * the account owner is notified by bell + email.
   */
  @Mutation(() => AuthPayload)
  redeemAccessLink(
    @Args('input') input: RedeemAccessLinkInput,
    @Context() ctx: { req: any },
  ): Promise<AuthPayload> {
    return this.auth.redeemAccessLink(input.token, requestMeta(ctx.req));
  }

  @Mutation(() => OkResult)
  async logout(
    @Args('input') input: LogoutInput,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.logout(input.refreshToken, requestMeta(ctx.req));
    return ok('Signed out.');
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async logoutAll(
    @CurrentUser() user: AuthContextUser,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.logoutAll(user.id, requestMeta(ctx.req));
    return ok('Signed out of all devices.');
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async changeMyPassword(
    @Args('input') input: ChangeMyPasswordInput,
    @CurrentUser() user: AuthContextUser,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.changeMyPassword(
      user.id,
      input.oldPassword,
      input.newPassword,
      requestMeta(ctx.req),
    );
    return ok('Password updated.');
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async completeMyProfile(
    @Args('input') input: CompleteProfileInput,
    @CurrentUser() user: AuthContextUser,
  ): Promise<OkResult> {
    await this.auth.completeProfile(user.id, input);
    return ok('Profile completed.');
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async updateMyTimezone(
    @Args('input') input: UpdateUserTimezoneInput,
    @CurrentUser() user: AuthContextUser,
    @Context() ctx: { req: any },
  ): Promise<OkResult> {
    await this.auth.updateTimezone(user.id, input.timezone, requestMeta(ctx.req));
    return ok('Timezone updated.');
  }

  @Query(() => AuthUser)
  @UseGuards(GqlAuthGuard)
  me(@CurrentUser() user: AuthContextUser): Promise<AuthUser> {
    return this.auth.me(user.id);
  }

  @Query(() => [SessionModel])
  @UseGuards(GqlAuthGuard)
  mySessions(@CurrentUser() user: AuthContextUser): Promise<SessionModel[]> {
    return this.auth.listSessions(user.id);
  }

  @Mutation(() => OkResult)
  @UseGuards(GqlAuthGuard)
  async revokeSession(
    @CurrentUser() user: AuthContextUser,
    @Args('sessionId') sessionId: string,
  ): Promise<OkResult> {
    await this.auth.revokeSession(user.id, sessionId);
    return ok('Session revoked.');
  }
}

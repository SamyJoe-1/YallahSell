import { AuthService } from './auth.service';
import type { AuthContextUser } from './auth.types';
import { AdditionalInfoInput, ChangeMyPasswordInput, CompleteProfileInput, GoogleLoginInput, IdentityInput, LoginInput, LogoutInput, PhoneCheckInput, RedeemAccessLinkInput, RefreshInput, RegisterInput, RequestPasswordResetInput, ResendEmailOtpInput, ResetPasswordInput, UpdateUserTimezoneInput, VerifyPasswordResetCodeInput, VerifyEmailInput, VerifyLoginOtpInput } from './dto/auth.inputs';
import { ConfigService } from '@nestjs/config';
import { AuthConfig, AuthPayload, AuthTokens, AuthUser, DetectedCountry, LoginResult, OkResult, PasswordResetToken, PhoneCheck, RegisterResult, SessionModel } from './models/auth.models';
export declare class AuthResolver {
    private readonly auth;
    private readonly config;
    constructor(auth: AuthService, config: ConfigService);
    authConfig(): AuthConfig;
    detectCountry(ctx: {
        req: any;
    }): DetectedCountry;
    phoneCheck(input: PhoneCheckInput, ctx: {
        req: any;
    }): Promise<PhoneCheck>;
    register(input: RegisterInput, ctx: {
        req: any;
    }): Promise<RegisterResult>;
    registerAdditionalInfo(input: AdditionalInfoInput): Promise<OkResult>;
    registerIdentity(input: IdentityInput): Promise<OkResult>;
    resendEmailOtp(input: ResendEmailOtpInput): Promise<OkResult>;
    verifyEmail(input: VerifyEmailInput, ctx: {
        req: any;
    }): Promise<AuthPayload>;
    login(input: LoginInput, ctx: {
        req: any;
    }): Promise<LoginResult>;
    verifyLoginOtp(input: VerifyLoginOtpInput, ctx: {
        req: any;
    }): Promise<LoginResult>;
    loginWithGoogle(input: GoogleLoginInput, ctx: {
        req: any;
    }): Promise<AuthPayload>;
    requestPasswordReset(input: RequestPasswordResetInput, ctx: {
        req: any;
    }): Promise<OkResult>;
    verifyPasswordResetCode(input: VerifyPasswordResetCodeInput, ctx: {
        req: any;
    }): Promise<PasswordResetToken>;
    resetPassword(input: ResetPasswordInput, ctx: {
        req: any;
    }): Promise<OkResult>;
    refreshToken(input: RefreshInput, ctx: {
        req: any;
    }): Promise<AuthTokens>;
    redeemAccessLink(input: RedeemAccessLinkInput, ctx: {
        req: any;
    }): Promise<AuthPayload>;
    logout(input: LogoutInput, ctx: {
        req: any;
    }): Promise<OkResult>;
    logoutAll(user: AuthContextUser, ctx: {
        req: any;
    }): Promise<OkResult>;
    changeMyPassword(input: ChangeMyPasswordInput, user: AuthContextUser, ctx: {
        req: any;
    }): Promise<OkResult>;
    completeMyProfile(input: CompleteProfileInput, user: AuthContextUser): Promise<OkResult>;
    updateMyTimezone(input: UpdateUserTimezoneInput, user: AuthContextUser, ctx: {
        req: any;
    }): Promise<OkResult>;
    me(user: AuthContextUser): Promise<AuthUser>;
    mySessions(user: AuthContextUser): Promise<SessionModel[]>;
    revokeSession(user: AuthContextUser, sessionId: string): Promise<OkResult>;
}

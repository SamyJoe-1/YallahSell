export declare class AuthUser {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    emailVerified: boolean;
    phone?: string;
    countryCode?: string;
    timezone: string;
    status: string;
    twoFactorEmail: boolean;
    avatar?: string;
    roleKey?: string;
    permissions: string[];
    createdAt: Date;
}
export declare class AuthTokens {
    accessToken: string;
    refreshToken: string;
    accessExpiresIn: string;
    refreshExpiresAt?: Date;
}
export declare class AuthPayload {
    user: AuthUser;
    tokens: AuthTokens;
    legacyLoginUrl?: string;
}
export declare class LoginResult {
    status: string;
    payload?: AuthPayload;
    challengeToken?: string;
    otpTarget?: string;
}
export declare class RegisterResult {
    userId: string;
    email: string;
    registrationToken: string;
    nextStep: string;
    payload?: AuthPayload;
}
export declare class SessionModel {
    id: string;
    ip?: string;
    userAgent?: string;
    deviceLabel?: string;
    current: boolean;
    lastUsedAt: Date;
    createdAt: Date;
    expiresAt: Date;
}
export declare class OkResult {
    ok: boolean;
    message?: string;
}
export declare class PasswordResetToken {
    resetToken: string;
}
export declare class DetectedCountry {
    countryCode?: string | null;
}
export declare class AuthConfig {
    googleClientId: string;
}
export declare class PhoneCheck {
    ok: boolean;
    e164?: string | null;
    callingCode?: string | null;
    nationalNumber?: string | null;
    country?: string | null;
    type?: string | null;
    dialCodeSwitched: boolean;
    reason?: string | null;
    message?: string | null;
}

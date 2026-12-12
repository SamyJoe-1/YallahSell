import { IdentityType } from '@prisma/client';
export declare class RegisterInput {
    firstName: string;
    lastName: string;
    countryCode: string;
    phone: string;
    phoneDialCode?: string;
    email: string;
    password: string;
    acceptTerms: boolean;
    ref?: string;
}
export declare class AdditionalInfoInput {
    registrationToken: string;
    storeName?: string;
    dropshippingExperience?: string;
    mainConcern?: string;
}
export declare class IdentityInput {
    registrationToken: string;
    type: IdentityType;
    frontBase64: string;
    backBase64?: string;
    selfieBase64?: string;
}
export declare class VerifyEmailInput {
    registrationToken: string;
    code: string;
}
export declare class ResendEmailOtpInput {
    registrationToken: string;
}
export declare class LoginInput {
    identifier: string;
    password: string;
}
export declare class VerifyLoginOtpInput {
    challengeToken: string;
    code: string;
}
export declare class GoogleLoginInput {
    idToken: string;
}
export declare class RequestPasswordResetInput {
    email: string;
}
export declare class VerifyPasswordResetCodeInput {
    email: string;
    code: string;
}
export declare class ResetPasswordInput {
    resetToken: string;
    newPassword: string;
}
export declare class RefreshInput {
    refreshToken: string;
}
export declare class LogoutInput {
    refreshToken: string;
}
export declare class ChangeMyPasswordInput {
    oldPassword: string;
    newPassword: string;
}
export declare class AdminSetUserPasswordInput {
    userId: string;
    newPassword: string;
}
export declare class RedeemAccessLinkInput {
    token: string;
}
export declare class CompleteProfileInput {
    countryCode: string;
    phone: string;
    phoneDialCode?: string;
}
export declare class UpdateUserTimezoneInput {
    timezone: string;
}
export declare class PhoneCheckInput {
    phone: string;
    dialCode?: string;
    countryCode?: string;
}

import { gql } from "../graphql";
import { authStore, type Tokens } from "../auth-store";

export interface AuthUser {
  id: string;
  /** Public handle. Read-only to its owner — see the backend model. */
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  phone?: string | null;
  countryCode?: string | null;
  avatar?: string | null;
  status: string;
  twoFactorEmail: boolean;
  roleKey?: string | null;
  permissions: string[];
  createdAt: string;
}
export interface AuthPayload {
  user: AuthUser;
  tokens: Tokens;
  /** One-time login URL for the old dashboard; absent when the bridge is off. */
  legacyLoginUrl?: string | null;
}
export interface LoginResult {
  status: "AUTHENTICATED" | "OTP_REQUIRED";
  payload?: AuthPayload;
  challengeToken?: string;
  otpTarget?: string;
}
export interface RegisterResult {
  userId: string;
  email: string;
  registrationToken: string;
  /** 'additional_info' for the full wizard, 'done' when nothing follows. */
  nextStep: string;
  /**
   * Only sent when the API runs REGISTRATION_MODE=2 (single-step sign-up):
   * the account is already active and authenticated, so the caller skips the
   * remaining steps and goes to the dashboard.
   */
  payload?: AuthPayload | null;
}

/**
 * A merchant with no phone or no country must be sent to /complete-profile
 * before using the app — country → timezone, and a COD order needs a phone to
 * call. Google sign-in creates exactly this kind of account.
 */
export function needsProfileCompletion(u: AuthUser): boolean {
  return u.roleKey === "merchant" && (!u.phone?.trim() || !u.countryCode);
}

const USER_FIELDS = `
  id username firstName lastName email emailVerified phone countryCode avatar
  status twoFactorEmail roleKey permissions createdAt`;
const PAYLOAD_FIELDS = `user { ${USER_FIELDS} } tokens { accessToken refreshToken accessExpiresIn refreshExpiresAt } legacyLoginUrl`;

export async function login(identifier: string, password: string): Promise<LoginResult> {
  const { login } = await gql<{ login: LoginResult }>(
    `mutation Login($input: LoginInput!){ login(input:$input){ status challengeToken otpTarget payload { ${PAYLOAD_FIELDS} } } }`,
    { input: { identifier, password } },
  );
  if (login.status === "AUTHENTICATED" && login.payload) authStore.set(login.payload.tokens);
  return login;
}

export async function verifyLoginOtp(challengeToken: string, code: string): Promise<AuthPayload> {
  const { verifyLoginOtp } = await gql<{ verifyLoginOtp: LoginResult }>(
    `mutation VerifyLoginOtp($input: VerifyLoginOtpInput!){ verifyLoginOtp(input:$input){ status payload { ${PAYLOAD_FIELDS} } } }`,
    { input: { challengeToken, code } },
  );
  if (!verifyLoginOtp.payload) throw new Error("No payload");
  authStore.set(verifyLoginOtp.payload.tokens);
  return verifyLoginOtp.payload;
}

export interface RegisterInput {
  firstName: string;
  lastName: string;
  countryCode?: string;
  /** Raw local part as typed when `phoneDialCode` is sent; the server normalizes. */
  phone?: string;
  /** Selected dial code, digits only (`20`). */
  phoneDialCode?: string;
  email: string;
  password: string;
  acceptTerms: boolean;
  /** From `?ref=CODE` on the register page; resolved server-side, invalid codes are silently ignored. */
  ref?: string;
}
export async function register(input: RegisterInput): Promise<RegisterResult> {
  const { register } = await gql<{ register: RegisterResult }>(
    `mutation Register($input: RegisterInput!){ register(input:$input){ userId email registrationToken nextStep payload { ${PAYLOAD_FIELDS} } } }`,
    { input },
  );
  // Single-step mode: registering IS the login, so the session starts here.
  if (register.payload) authStore.set(register.payload.tokens);
  return register;
}

export async function saveAdditionalInfo(input: {
  registrationToken: string;
  storeName?: string;
  dropshippingExperience?: string;
  mainConcern?: string;
}): Promise<void> {
  await gql(
    `mutation AddInfo($input: AdditionalInfoInput!){ registerAdditionalInfo(input:$input){ ok } }`,
    { input },
  );
}

export async function saveIdentity(input: {
  registrationToken: string;
  type: string;
  frontBase64: string;
  backBase64?: string;
  selfieBase64?: string;
}): Promise<void> {
  await gql(
    `mutation Identity($input: IdentityInput!){ registerIdentity(input:$input){ ok } }`,
    { input },
  );
}

export async function resendEmailOtp(registrationToken: string): Promise<void> {
  await gql(
    `mutation Resend($input: ResendEmailOtpInput!){ resendEmailOtp(input:$input){ ok } }`,
    { input: { registrationToken } },
  );
}

export async function verifyEmail(registrationToken: string, code: string): Promise<AuthPayload> {
  const { verifyEmail } = await gql<{ verifyEmail: AuthPayload }>(
    `mutation VerifyEmail($input: VerifyEmailInput!){ verifyEmail(input:$input){ ${PAYLOAD_FIELDS} } }`,
    { input: { registrationToken, code } },
  );
  authStore.set(verifyEmail.tokens);
  return verifyEmail;
}

/**
 * Redeem an Access Link — the one-time token in `/access/<token>`. On success
 * the returned tokens are stored exactly like a normal login, so the caller is
 * now signed in AS the target account. The token is single-use and expires 5
 * minutes after it was minted; the account owner is emailed + notified.
 */
export async function redeemAccessLink(token: string): Promise<AuthPayload> {
  const { redeemAccessLink } = await gql<{ redeemAccessLink: AuthPayload }>(
    `mutation RedeemAccessLink($input: RedeemAccessLinkInput!){ redeemAccessLink(input:$input){ ${PAYLOAD_FIELDS} } }`,
    { input: { token } },
  );
  authStore.set(redeemAccessLink.tokens);
  return redeemAccessLink;
}

export async function authConfig(): Promise<{ googleClientId: string }> {
  const { authConfig } = await gql<{ authConfig: { googleClientId: string } }>(
    `query AuthConfig { authConfig { googleClientId } }`,
    {},
  );
  return authConfig;
}

export async function loginWithGoogle(idToken: string): Promise<AuthPayload> {
  const { loginWithGoogle } = await gql<{ loginWithGoogle: AuthPayload }>(
    `mutation Google($input: GoogleLoginInput!){ loginWithGoogle(input:$input){ ${PAYLOAD_FIELDS} } }`,
    { input: { idToken } },
  );
  authStore.set(loginWithGoogle.tokens);
  return loginWithGoogle;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await gql(
    `mutation RequestPasswordReset($input: RequestPasswordResetInput!){ requestPasswordReset(input:$input){ ok } }`,
    { input: { email } },
  );
}

/** Step 2 — verify the emailed code; returns a short-lived reset token. */
export async function verifyPasswordResetCode(
  email: string,
  code: string,
): Promise<string> {
  const { verifyPasswordResetCode } = await gql<{
    verifyPasswordResetCode: { resetToken: string };
  }>(
    `mutation VerifyPasswordResetCode($input: VerifyPasswordResetCodeInput!){ verifyPasswordResetCode(input:$input){ resetToken } }`,
    { input: { email, code } },
  );
  return verifyPasswordResetCode.resetToken;
}

/** Step 3 — set the new password using the token from step 2. */
export async function resetPassword(
  resetToken: string,
  newPassword: string,
): Promise<void> {
  await gql(
    `mutation ResetPassword($input: ResetPasswordInput!){ resetPassword(input:$input){ ok } }`,
    { input: { resetToken, newPassword } },
  );
}

export async function me(): Promise<AuthUser> {
  const { me } = await gql<{ me: AuthUser }>(
    `query Me { me { ${USER_FIELDS} } }`,
    {},
    { auth: true },
  );
  return me;
}

export interface PhoneCheck {
  ok: boolean;
  /** Exactly what register stores, e.g. `+201007415987`. */
  e164?: string | null;
  callingCode?: string | null;
  nationalNumber?: string | null;
  country?: string | null;
  type?: string | null;
  dialCodeSwitched: boolean;
  reason?: string | null;
  message?: string | null;
}
/** Public — the server's phone normalizer (same function register runs). */
export async function checkPhone(input: {
  phone: string;
  dialCode?: string;
  countryCode?: string;
}): Promise<PhoneCheck> {
  const { phoneCheck } = await gql<{ phoneCheck: PhoneCheck }>(
    `query PhoneCheck($input: PhoneCheckInput!){ phoneCheck(input:$input){ ok e164 callingCode nationalNumber country type dialCodeSwitched reason message } }`,
    { input },
  );
  return phoneCheck;
}

/**
 * Visitor's country (ISO-3166 alpha-2) from the edge's IP geolocation, or null
 * when it can't be told (local dev, Tor, unknown). Public — used by the
 * register form before any session exists. One request per page load.
 */
let detectedCountry: Promise<string | null> | undefined;
export function detectCountry(): Promise<string | null> {
  detectedCountry ??= gql<{ detectCountry: { countryCode?: string | null } }>(
    `query DetectCountry { detectCountry { countryCode } }`,
    {},
  )
    .then((r) => r.detectCountry.countryCode ?? null)
    .catch(() => null);
  return detectedCountry;
}

/** Fill the country + phone an account arrived without (Google sign-in). */
export async function completeMyProfile(input: {
  countryCode: string;
  /** Raw local part; the server normalizes it with `phoneDialCode`. */
  phone: string;
  phoneDialCode?: string;
}): Promise<void> {
  await gql(
    `mutation CompleteMyProfile($input: CompleteProfileInput!){ completeMyProfile(input:$input){ ok } }`,
    { input },
    { auth: true },
  );
}

/** Change own password — old password must match. */
export async function changeMyPassword(
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  await gql<{ changeMyPassword: { ok: boolean } }>(
    `mutation ChangeMyPassword($input: ChangeMyPasswordInput!) {
       changeMyPassword(input: $input) { ok }
     }`,
    { input: { oldPassword, newPassword } },
    { auth: true },
  );
}

export async function logout(): Promise<void> {
  const refreshToken = authStore.refresh;
  if (refreshToken) {
    try {
      await gql(`mutation Logout($input: LogoutInput!){ logout(input:$input){ ok } }`, {
        input: { refreshToken },
      });
    } catch {
      /* ignore */
    }
  }
  authStore.clear();
}

/** Signed-in email confirmation (the "Confirm" link on /account). */
export async function sendMyEmailVerification(): Promise<void> {
  await gql(`mutation SendMyEmailVerification { sendMyEmailVerification { ok } }`, {}, { auth: true });
}

export async function confirmMyEmail(code: string): Promise<void> {
  await gql(
    `mutation ConfirmMyEmail($input: ConfirmMyEmailInput!){ confirmMyEmail(input:$input){ ok } }`,
    { input: { code } },
    { auth: true },
  );
}

/**
 * The full set of transactional emails YallahSell sends. Each builder is a pure
 * function returning `{ subject, html, text }` — no transport, no config — so it
 * can be rendered identically by `MailService` at runtime and by the
 * `mail:test` CLI without booting Nest.
 *
 * Add a new email = add a builder here + one line in MAIL_TEMPLATES so the CLI
 * preview picks it up automatically.
 */
import { renderEmail } from './email-layout';

export interface BuiltEmail {
  subject: string;
  html: string;
  text: string;
}

/** OtpPurpose enum values, spelled for humans. */
const PURPOSE_LABEL: Record<string, string> = {
  login_2fa: 'sign-in verification',
  email_verify: 'email verification',
  phone_verify: 'phone verification',
  password_reset: 'password reset',
};

export function otpEmail(code: string, purpose: string): BuiltEmail {
  const label = PURPOSE_LABEL[purpose] ?? 'verification';
  const { html, text } = renderEmail({
    heading: 'Your verification code',
    intro: `Use this code to complete your ${label} on YallahSell. It expires in a few minutes.`,
    code,
    footnote:
      "Didn't request this code? You can safely ignore this email — someone may have mistyped their address.",
  });
  return { subject: 'Your YallahSell verification code', html, text };
}

export function accessLinkEmail(actorName: string, ip?: string): BuiltEmail {
  const where = ip ? ` from ${ip}` : '';
  const { html, text } = renderEmail({
    heading: 'A support agent accessed your account',
    intro: `${actorName} signed in to your YallahSell account using a one-time support access link${where}.`,
    paragraphs: [
      'This is a normal support action and the sign-in has already completed. No action is needed if you were expecting help from our team.',
    ],
    footnote:
      "If you did not expect this, contact us immediately and change your password.",
  });
  return {
    subject: 'A support agent accessed your YallahSell account',
    html,
    text,
  };
}

/**
 * Preview registry for `npm run mail:test`. Keys are the names the CLI accepts;
 * each value renders that email with representative sample data.
 */
export const MAIL_TEMPLATES: Record<string, () => BuiltEmail> = {
  otp: () => otpEmail('483920', 'login_2fa'),
  'otp-email-verify': () => otpEmail('102938', 'email_verify'),
  'otp-password-reset': () => otpEmail('564738', 'password_reset'),
  'access-link': () => accessLinkEmail('Sara from Support', '196.65.201.14'),
};

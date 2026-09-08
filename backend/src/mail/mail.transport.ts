/**
 * SMTP wiring, shared by `MailService` (runtime) and the `mail:test` CLI.
 *
 * There is exactly one place that decides how host/port/secure/from map onto a
 * nodemailer transport, so the CLI test and production send are provably the
 * same connection.
 */
import nodemailer, { Transporter } from 'nodemailer';

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  /** Full RFC-5322 From header, e.g. `YallahSell <no-reply@domain>`. */
  from: string;
}

/** Reads SMTP_* straight from the environment (CLI path — no Nest, no config). */
export function smtpFromEnv(): SmtpSettings {
  const user = process.env.SMTP_USER ?? '';
  return {
    host: process.env.SMTP_HOST ?? '',
    port: parseInt(process.env.SMTP_PORT ?? '465', 10),
    user,
    password: process.env.SMTP_PASSWORD ?? '',
    from: resolveFrom(process.env.SMTP_FROM, user),
  };
}

/**
 * The visible sender. Precedence:
 *   1. SMTP_FROM verbatim if set.
 *   2. `YallahSell <SMTP_USER>` — the authenticated mailbox, which is the one
 *      address guaranteed to pass SPF/DKIM for this account.
 *   3. A last-resort placeholder (only hit when nothing is configured, i.e.
 *      dev logging mode where nothing is actually sent).
 */
export function resolveFrom(
  explicit: string | undefined,
  smtpUser: string,
): string {
  const trimmed = explicit?.trim();
  if (trimmed) return trimmed;
  if (smtpUser) {
    return /</.test(smtpUser) ? smtpUser : `YallahSell <${smtpUser}>`;
  }
  return 'YallahSell <no-reply@yallahsell.com>';
}

/**
 * Port 465 is implicit TLS (`secure: true`). 587 / 25 start plaintext and
 * upgrade via STARTTLS (`secure: false`, `requireTLS: true`). Getting this
 * wrong is the classic "connection hangs then times out" symptom.
 */
export function buildTransport(s: SmtpSettings): Transporter {
  const secure = s.port === 465;
  return nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure,
    requireTLS: !secure,
    auth: s.user ? { user: s.user, pass: s.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import {
  buildTransport,
  resolveFrom,
  type SmtpSettings,
} from './mail.transport';
import { otpEmail, accessLinkEmail } from './mail.templates';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Mail transport for YallahSell transactional email.
 *
 * When `SMTP_HOST` is set the message goes out over nodemailer (see
 * `mail.transport.ts` for the host/port/secure mapping). With no SMTP config
 * — local dev — it falls back to logging the message (OTP codes included) so
 * the auth flow stays testable without a mail server.
 *
 * Message bodies come from the pure builders in `mail.templates.ts`, so the
 * `mail:test` CLI renders byte-for-byte what production sends.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly settings: SmtpSettings;
  private readonly enabled: boolean;
  private transporter?: Transporter;

  constructor(private readonly config: ConfigService) {
    this.settings = {
      host: this.config.get<string>('smtp.host') ?? '',
      port: this.config.get<number>('smtp.port') ?? 465,
      user: this.config.get<string>('smtp.user') ?? '',
      password: this.config.get<string>('smtp.password') ?? '',
      from: resolveFrom(
        this.config.get<string>('smtp.from'),
        this.config.get<string>('smtp.user') ?? '',
      ),
    };
    this.enabled = !!this.settings.host;
    if (!this.enabled) {
      this.logger.warn(
        'SMTP_HOST not set — mail runs in dev log mode (nothing is delivered).',
      );
    }
  }

  private tx(): Transporter {
    if (!this.transporter) this.transporter = buildTransport(this.settings);
    return this.transporter;
  }

  /** Opens the SMTP connection and authenticates without sending. For diagnostics. */
  async verifyConnection(): Promise<void> {
    if (!this.enabled) throw new Error('SMTP is not configured (SMTP_HOST empty).');
    await this.tx().verify();
  }

  async send(msg: MailMessage): Promise<void> {
    if (!this.enabled) {
      this.logger.warn(
        `[DEV MAIL] to=${msg.to} | ${msg.subject}\n${msg.text}`,
      );
      return;
    }
    try {
      const info = await this.tx().sendMail({
        from: this.settings.from,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      this.logger.log(
        `Mail sent to ${msg.to} (${msg.subject}) id=${info.messageId}`,
      );
    } catch (e) {
      // Loud — a silently swallowed mail failure means users never get their
      // OTP and support never learns why. Callers decide whether to rethrow.
      this.logger.error(
        `Mail to ${msg.to} (${msg.subject}) FAILED: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
      throw e;
    }
  }

  async sendOtp(to: string, code: string, purpose: string): Promise<void> {
    const { subject, text, html } = otpEmail(code, purpose);
    await this.send({ to, subject, text, html });
  }

  /**
   * Sent to the account owner when a staff member signs in via an Access Link.
   * Transparency, not a challenge — the sign-in has already happened and was
   * authorised by an operator holding `users.accessLink`.
   */
  async sendAccessLinkUsed(
    to: string,
    actorName: string,
    ip?: string,
  ): Promise<void> {
    const { subject, text, html } = accessLinkEmail(actorName, ip);
    await this.send({ to, subject, text, html });
  }
}

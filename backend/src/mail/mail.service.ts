import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Mail transport. Hostinger SMTP is not provisioned yet, so in dev this logs the
 * message (including OTP codes) to the console. When SMTP_* env is set, swap the
 * body of `send` for a nodemailer transport — the interface stays identical.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly enabled: boolean;

  constructor(private readonly config: ConfigService) {
    this.enabled = !!this.config.get<string>('smtp.host');
  }

  async send(msg: MailMessage): Promise<void> {
    if (!this.enabled) {
      this.logger.warn(`[DEV MAIL] to=${msg.to} | ${msg.subject}\n${msg.text}`);
      return;
    }
    // TODO: wire nodemailer against Hostinger SMTP once provisioned.
    this.logger.log(`Mail sent to ${msg.to}: ${msg.subject}`);
  }

  async sendOtp(to: string, code: string, purpose: string): Promise<void> {
    await this.send({
      to,
      subject: `Your YallahSell verification code`,
      text: `Your ${purpose} code is ${code}. It expires in a few minutes. If you didn't request this, ignore this email.`,
    });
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
    const where = ip ? ` from ${ip}` : '';
    await this.send({
      to,
      subject: 'A support agent accessed your YallahSell account',
      text:
        `${actorName} signed in to your account using a one-time support ` +
        `access link${where}. This is a normal support action. If you did ` +
        `not expect it, contact us immediately and change your password.`,
    });
  }
}

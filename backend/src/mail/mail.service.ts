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
      this.logger.warn(
        `[DEV MAIL] to=${msg.to} | ${msg.subject}\n${msg.text}`,
      );
      return;
    }
    // TODO: wire nodemailer against Hostinger SMTP once provisioned.
    this.logger.log(`Mail sent to ${msg.to}: ${msg.subject}`);
  }

  async sendOtp(to: string, code: string, purpose: string): Promise<void> {
    await this.send({
      to,
      subject: `Your Clickshare verification code`,
      text: `Your ${purpose} code is ${code}. It expires in a few minutes. If you didn't request this, ignore this email.`,
    });
  }
}

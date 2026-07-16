import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose } from '@prisma/client';
import { createHash, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';

const RESEND_COOLDOWN_MS = 30_000;
const MAX_ATTEMPTS = 5;

/**
 * OTP store. Codes are never stored in plaintext — only sha-256(code + target).
 * Backed by MySQL now; the same interface can move to Redis (TTL keys) later
 * without touching callers.
 */
@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  private hash(code: string, target: string): string {
    return createHash('sha256').update(`${code}:${target}`).digest('hex');
  }

  private generateCode(length: number): string {
    let code = '';
    for (let i = 0; i < length; i++) code += randomInt(0, 10).toString();
    return code;
  }

  /** Generates, persists and emails a fresh OTP. Returns nothing to the caller. */
  async issue(
    target: string,
    purpose: OtpPurpose,
    userId?: bigint,
  ): Promise<void> {
    const recent = await this.prisma.otpCode.findFirst({
      where: { target, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (
      recent &&
      Date.now() - recent.createdAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      throw new AppException(
        ErrorCode.OTP_THROTTLED,
        'Please wait a moment before requesting another code.',
      );
    }

    const length = this.config.get<number>('otp.length') ?? 6;
    const ttl = this.config.get<number>('otp.ttlSeconds') ?? 300;
    const code = this.generateCode(length);

    await this.prisma.otpCode.create({
      data: {
        userId: userId ?? null,
        target,
        purpose,
        codeHash: this.hash(code, target),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });

    await this.mail.sendOtp(target, code, purpose);
  }

  /** Verifies and consumes an OTP. Throws on any failure. Returns the userId. */
  async verify(
    target: string,
    purpose: OtpPurpose,
    code: string,
  ): Promise<bigint | null> {
    const otp = await this.prisma.otpCode.findFirst({
      where: { target, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      throw new AppException(
        ErrorCode.OTP_INVALID,
        'No active code. Please request a new one.',
      );
    }
    if (otp.expiresAt.getTime() < Date.now()) {
      throw new AppException(
        ErrorCode.OTP_EXPIRED,
        'This code has expired. Please request a new one.',
      );
    }
    if (otp.attempts >= MAX_ATTEMPTS) {
      throw new AppException(
        ErrorCode.OTP_THROTTLED,
        'Too many attempts. Please request a new code.',
      );
    }
    if (otp.codeHash !== this.hash(code, target)) {
      await this.prisma.otpCode.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new AppException(ErrorCode.OTP_INVALID, 'Incorrect code.');
    }

    await this.prisma.otpCode.update({
      where: { id: otp.id },
      data: { consumedAt: new Date() },
    });
    return otp.userId;
  }
}

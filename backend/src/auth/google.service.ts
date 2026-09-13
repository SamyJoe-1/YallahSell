import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';

export interface GoogleProfile {
  providerUserId: string;
  email: string;
  firstName: string;
  lastName: string;
  emailVerified: boolean;
}

/**
 * Google Identity verification. With GOOGLE_CLIENT_ID set, the ID token's
 * signature and audience are verified server-side via google-auth-library —
 * this is the only path allowed in production. Without it, dev falls back to
 * decoding the payload WITHOUT signature verification purely to unblock local
 * testing before OAuth credentials are provisioned.
 */
@Injectable()
export class GoogleService {
  private readonly logger = new Logger(GoogleService.name);
  private client: OAuth2Client | undefined;

  constructor(private readonly config: ConfigService) {}

  async verify(idToken: string): Promise<GoogleProfile> {
    const clientId = this.config.get<string>('google.clientId');
    // Fail CLOSED unless we are *explicitly* in a dev/test environment. The old
    // check was `!== 'production'`, so an unset or misspelled NODE_ENV in prod
    // silently skipped signature verification — a forged, unsigned JWT would
    // have authenticated as any email. Only 'development'/'test' opt in.
    const env = this.config.get<string>('nodeEnv') ?? 'development';
    const unverifiedAllowed = env === 'development' || env === 'test';

    if (!clientId) {
      if (!unverifiedAllowed) {
        throw new AppException(
          ErrorCode.INTERNAL,
          'Google sign-in is not configured.',
        );
      }
      this.logger.warn(
        'GOOGLE_CLIENT_ID not set — decoding ID token WITHOUT verification (dev only).',
      );
      return this.decodeUnverified(idToken);
    }

    this.client ??= new OAuth2Client(clientId);
    let payload: import('google-auth-library').TokenPayload | undefined;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new AppException(ErrorCode.VALIDATION_ERROR, 'Invalid Google token.');
    }
    if (!payload?.sub || !payload.email) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, 'Invalid Google token.');
    }
    const [gn, ...rest] = (payload.name ?? '').split(' ');
    return {
      providerUserId: payload.sub,
      email: payload.email,
      firstName: payload.given_name ?? gn ?? '',
      lastName: payload.family_name ?? rest.join(' ') ?? '',
      emailVerified: payload.email_verified ?? true,
    };
  }

  private decodeUnverified(idToken: string): GoogleProfile {
    try {
      const [, payload] = idToken.split('.');
      const json = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as {
        sub: string;
        email: string;
        email_verified?: boolean;
        given_name?: string;
        family_name?: string;
        name?: string;
      };
      const [gn, ...rest] = (json.name ?? '').split(' ');
      return {
        providerUserId: json.sub,
        email: json.email,
        firstName: json.given_name ?? gn ?? '',
        lastName: json.family_name ?? rest.join(' ') ?? '',
        emailVerified: json.email_verified ?? true,
      };
    } catch {
      throw new AppException(
        ErrorCode.VALIDATION_ERROR,
        'Invalid Google token.',
      );
    }
  }
}

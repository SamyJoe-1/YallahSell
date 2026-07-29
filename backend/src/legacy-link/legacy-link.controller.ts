import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { LegacyLinkService } from './legacy-link.service';

/**
 * Called server-to-server by the old Laravel app's `link-login` route ONLY —
 * never reachable from a browser or from the new frontend. See
 * docs/LEGACY_V1_BRIDGE.md §2. Guarded by a shared secret rather than a user
 * session: the caller isn't a user, it's the other backend.
 */
@Controller('internal/legacy')
export class LegacyLinkController {
  constructor(
    private readonly legacyLink: LegacyLinkService,
    private readonly config: ConfigService,
  ) {}

  private assertSecret(provided: string | undefined): void {
    const expected = this.config.get<string>('legacyLink.secret') ?? '';
    const a = Buffer.from(provided ?? '');
    const b = Buffer.from(expected);
    // Constant-time compare, and only after an expected secret is actually
    // configured — an empty expected secret must never match an empty header.
    if (
      !expected ||
      a.length !== b.length ||
      !timingSafeEqual(a, b)
    ) {
      throw new ForbiddenException('Invalid internal secret');
    }
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Headers('x-internal-secret') secret: string | undefined,
    @Body('token') token: string | undefined,
  ) {
    this.assertSecret(secret);
    if (!token) throw new BadRequestException('token is required');

    const payload = await this.legacyLink.consume(token);
    if (!payload) throw new ForbiddenException('Invalid or expired token');
    return payload;
  }
}

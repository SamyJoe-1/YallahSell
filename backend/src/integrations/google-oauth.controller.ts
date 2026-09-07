/**
 * The Google OAuth2 redirect target (048).
 *
 * `GET /integrations/google/callback?code&state`
 *
 * UNAUTHENTICATED, like the webhook — it is hit by Google's browser redirect,
 * which carries no bearer token. The signed `state` is the only identity here;
 * `GoogleOAuthService.verifyState` proves who started the flow, that it is
 * within 10 minutes, and that it has not been used before.
 *
 * Every path ends in a 302 back to the dashboard with a `google=<outcome>`
 * query flag — the Integrations page reads it and shows a toast. No error body
 * is ever rendered here; a raw OAuth error page is a bad look and leaks nothing
 * useful.
 */
import { Controller, Get, Logger, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { GoogleOAuthService } from './google-oauth.service';

@Controller('integrations/google')
export class GoogleOAuthController {
  private static readonly logger = new Logger(GoogleOAuthController.name);

  constructor(
    private readonly oauth: GoogleOAuthService,
    private readonly config: ConfigService,
  ) {}

  @Get('callback')
  async callback(
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ): Promise<void> {
    const origin = this.config.get<string[]>('frontendOrigins')?.[0] ?? '';
    const fallback = '/dashboard/stores/integrations';

    const send = (path: string, flag: string, extra = ''): void => {
      const sep = path.includes('?') ? '&' : '?';
      res.redirect(`${origin}${path}${sep}google=${flag}${extra}`);
    };

    if (error) return send(fallback, 'denied');
    if (!code || !state) return send(fallback, 'error');

    try {
      const { email, accountId, returnTo } = await this.oauth.handleCallback(
        code,
        state,
      );
      return send(
        returnTo || fallback,
        'connected',
        `&account=${encodeURIComponent(accountId)}&email=${encodeURIComponent(email)}`,
      );
    } catch (e) {
      GoogleOAuthController.logger.warn(
        `callback failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      return send(fallback, 'error');
    }
  }
}

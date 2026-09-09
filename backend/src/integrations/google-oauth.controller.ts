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
 * Every path ends in a 302 to the frontend `/google-linked` tab with a
 * `status=<outcome>` flag. That page tells the WIZARD tab it is done (over a
 * same-origin BroadcastChannel + storage ping) and closes itself — the wizard
 * never navigates, so no half-filled form is lost. `returnTo` rides along only
 * for the same-tab fallback when the popup was blocked. No error body is ever
 * rendered here; a raw OAuth error page is a bad look and leaks nothing useful.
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
    const fallbackReturn = '/integrations';

    const send = (status: string, returnTo: string, extra = ''): void => {
      const q = new URLSearchParams({ status, returnTo });
      res.redirect(`${origin}/google-linked?${q.toString()}${extra}`);
    };

    if (error) return send('denied', fallbackReturn);
    if (!code || !state) return send('error', fallbackReturn);

    try {
      const { email, accountId, returnTo } = await this.oauth.handleCallback(
        code,
        state,
      );
      return send(
        'connected',
        returnTo || fallbackReturn,
        `&account=${encodeURIComponent(accountId)}&email=${encodeURIComponent(email)}`,
      );
    } catch (e) {
      GoogleOAuthController.logger.warn(
        `callback failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      return send('error', fallbackReturn);
    }
  }
}

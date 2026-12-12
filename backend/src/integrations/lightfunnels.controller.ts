/**
 * The Lightfunnels OAuth redirect target (136).
 *
 * `GET /integrations/lightfunnels/callback?code`
 *
 * UNAUTHENTICATED, like the Google callback — it is hit by Lightfunnels' browser redirect, which
 * carries no bearer token. Identity here is the one-time `code`, which only our client secret can
 * swap for a token. The browser is then sent to the frontend setup page with an opaque grant id
 * (the token itself never reaches the browser); every path ends in a 302, never an error body.
 */
import { Controller, Get, Logger, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { LightfunnelsService } from './lightfunnels.service';

@Controller('integrations/lightfunnels')
export class LightfunnelsController {
  private static readonly logger = new Logger(LightfunnelsController.name);

  constructor(
    private readonly lightfunnels: LightfunnelsService,
    private readonly config: ConfigService,
  ) {}

  /**
   * The app's "App URL": the store's Install button only opens this, so it has to start
   * OAuth itself by sending the merchant to the consent screen.
   */
  @Get('install')
  install(@Res() res: Response): void {
    const clientId = process.env.LIGHTFUNNELS_CLIENT_ID?.trim();
    const redirectUri = process.env.LIGHTFUNNELS_REDIRECT_URI?.trim();
    if (!clientId || !redirectUri) {
      const origin = this.config.get<string[]>('frontendOrigins')?.[0] ?? '';
      return res.redirect(`${origin}/lightfunnels/connect?status=error`);
    }
    const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, scope: 'orders' });
    res.redirect(`https://app.lightfunnels.com/admin/oauth?${query}`);
  }

  @Get('callback')
  async callback(
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('error') error?: string,
  ): Promise<void> {
    const origin = this.config.get<string[]>('frontendOrigins')?.[0] ?? '';
    const fail = (status: string): void =>
      res.redirect(`${origin}/lightfunnels/connect?status=${status}`);

    if (error || !code) return fail('denied');
    try {
      const grant = await this.lightfunnels.handleCallback(code);
      res.redirect(`${origin}/lightfunnels/connect?g=${encodeURIComponent(grant)}`);
    } catch (e) {
      LightfunnelsController.logger.warn(
        `callback failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      fail('error');
    }
  }
}

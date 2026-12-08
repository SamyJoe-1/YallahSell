/**
 * Official Shopify app (137) — the three routes Shopify itself calls.
 *
 *   GET  /integrations/shopify-app/install?shop=   start (merchant or Shopify's install link)
 *   GET  /integrations/shopify-app/callback        Shopify's OAuth redirect
 *   POST /integrations/shopify-app/compliance      the three mandatory privacy webhooks
 *
 * UNAUTHENTICATED by necessity (Shopify's browser redirect / server POST carry no bearer token);
 * identity is the signed query / signed body. Browser routes always end in a 302 — never an error
 * body. The compliance route answers 401 on a bad signature, as Shopify requires, and receives the
 * RAW body (mounted with `express.raw` in main.ts).
 */
import { Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { ShopifyAppService } from './shopify-app.service';

@Controller('integrations/shopify-app')
export class ShopifyAppController {
  private static readonly logger = new Logger(ShopifyAppController.name);

  constructor(
    private readonly shopify: ShopifyAppService,
    private readonly config: ConfigService,
  ) {}

  private origin(): string {
    return this.config.get<string[]>('frontendOrigins')?.[0] ?? '';
  }

  @Get('install')
  async install(@Res() res: Response, @Query('shop') shop?: string): Promise<void> {
    try {
      const url = await this.shopify.installUrl(shop);
      res.redirect(url ?? `${this.origin()}/shopify/connect?status=error`);
    } catch (e) {
      ShopifyAppController.logger.warn(`install failed: ${e instanceof Error ? e.message : String(e)}`);
      res.redirect(`${this.origin()}/shopify/connect?status=error`);
    }
  }

  @Get('callback')
  async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
    const origin = this.origin();
    const rawQuery = req.originalUrl.split('?')[1] ?? '';
    if (typeof req.query.error === 'string' || !rawQuery) {
      return res.redirect(`${origin}/shopify/connect?status=denied`);
    }
    try {
      const grant = await this.shopify.handleCallback(rawQuery, req.query as Record<string, unknown>);
      res.redirect(`${origin}/shopify/connect?g=${encodeURIComponent(grant)}`);
    } catch (e) {
      ShopifyAppController.logger.warn(`callback failed: ${e instanceof Error ? e.message : String(e)}`);
      res.redirect(`${origin}/shopify/connect?status=error`);
    }
  }

  @Post('compliance')
  @HttpCode(200)
  async compliance(@Req() req: Request, @Res() res: Response): Promise<void> {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? ''));
    if (!this.shopify.verifyWebhookHmac(req.get('X-Shopify-Hmac-Sha256'), raw)) {
      res.status(401).json({ status: 'unauthorized' });
      return;
    }
    await this.shopify.handleCompliance(req.get('X-Shopify-Topic') ?? undefined, raw);
    res.status(200).json({ status: 'ok' });
  }
}

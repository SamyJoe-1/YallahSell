import { Controller, Get, Param, ParseIntPipe, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { HttpAuthGuard, type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { CustomPlatformService } from './custom-platform.service';

/**
 * Download of the exact body pushed in one run. REST rather than GraphQL for the
 * same reason as AdminExportController: a browser saves a file by navigating to
 * a URL that returns bytes with Content-Disposition.
 *
 * Authorised by the same `custom-platform.access` grant as the page itself.
 * Cache policy: none — a cold, credential-adjacent audit read; stored gzipped in
 * MySQL and read by primary key.
 */
@Controller('custom-platform/runs')
@UseGuards(HttpAuthGuard)
export class CustomPlatformPayloadController {
  constructor(
    private readonly platforms: CustomPlatformService,
    private readonly authz: AuthzService,
  ) {}

  @Get(':id/payload')
  async download(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const staff = await this.authz.hasAny(req.user.id, ['custom-platform.access']);
    const p = await this.platforms.payloadOf(id);
    if (!staff) {
      // A merchant may download ONLY a run of their own store; anything else answers
      // like a missing run so run ids cannot be probed.
      const mine =
        p !== null &&
        (await this.authz.hasAny(req.user.id, ['api-manager.view'])) &&
        (await this.platforms.ownerOfFeed(p.feedId)) === BigInt(req.user.id);
      if (!mine) throw AppException.notFound('No payload was kept for this run.');
    }
    if (!p) throw AppException.notFound('No payload was kept for this run.');
    const stamp = new Date(p.createdAt).toISOString().replace(/[:.]/g, '-');
    const buf = Buffer.from(p.body, 'utf8');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    // Built from numbers and an ISO timestamp only — no header-injection surface.
    res.setHeader('Content-Disposition', `attachment; filename="payload-feed${p.feedId}-run${id}-${stamp}.json"`);
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  }
}

import { Controller, Get, Param, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { InsightsExportService } from './insights-export.service';

/**
 * One-shot download for a generated insights PDF — the same REST exception the
 * reports and admin exports make, for the same reason: a browser downloads a
 * file by navigating to a URL that returns bytes, not by decoding base64 out of
 * a GraphQL string.
 *
 * The job id is a UUID, but the owner check inside `take()` is the actual
 * authorisation.
 */
@Controller('insights/exports')
@UseGuards(HttpAuthGuard)
export class InsightsExportController {
  constructor(private readonly exports: InsightsExportService) {}

  @Get(':id')
  async download(
    @Param('id') id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const { buf, filename } = await this.exports.take(id, req.user.id);
    res.setHeader('Content-Type', 'application/pdf');
    // Server-generated (`Insights_<from>_<to>_<scope>.pdf`), never user input.
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  }
}

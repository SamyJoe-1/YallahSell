import { Controller, Get, Param, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { AdminExportService } from './admin.export.service';

/**
 * The one REST endpoint in an otherwise GraphQL API, and it earns the exception:
 * a browser downloads a file by navigating to a URL that returns bytes with a
 * Content-Disposition header. GraphQL returns JSON — delivering a workbook
 * through it means base64 inside a JSON string, held entirely in memory on both
 * ends and reassembled by client-side JavaScript. That is a worse download for
 * every party involved.
 *
 * The job id is a UUID, but the ownership check inside `take()` is what
 * authorises this. An unguessable URL is obscurity, not access control.
 */
@Controller('admin/exports')
@UseGuards(HttpAuthGuard)
export class AdminExportController {
  constructor(private readonly exports: AdminExportService) {}

  @Get(':id')
  async download(
    @Param('id') id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const { buf, filename } = await this.exports.take(id, req.user.id);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    // Server-generated (`<kind>-<date>.xlsx`), never user input, so there is no
    // header-injection surface in this filename.
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buf.length));
    // A one-shot file that was just deleted from disk must never be held by a
    // proxy that would then serve it to the next requester.
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  }
}

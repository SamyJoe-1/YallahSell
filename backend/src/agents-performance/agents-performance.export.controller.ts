import { Controller, Get, Param, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { AgentsPerformanceExportService } from './agents-performance-export.service';

/**
 * One-shot download for a generated agent performance PDF — same REST
 * exception as Reports / Insights, for the same reason: a browser downloads a
 * file by navigating to a URL that returns bytes, not by decoding base64 out
 * of a GraphQL string.
 */
@Controller('agents-performance/exports')
@UseGuards(HttpAuthGuard)
export class AgentsPerformanceExportController {
  constructor(private readonly exports: AgentsPerformanceExportService) {}

  @Get(':id')
  async download(
    @Param('id') id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const { buf, filename } = await this.exports.take(id, req.user.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  }
}

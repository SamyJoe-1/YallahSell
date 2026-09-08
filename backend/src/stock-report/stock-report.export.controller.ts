import { Controller, Get, Param, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { StockReportExportService } from './stock-report-export.service';

/**
 * One-shot download for a generated Stock Management PDF — the same REST
 * exception the admin / reports exports make: a browser downloads a file by
 * navigating to a URL that returns bytes. The owner check inside `take()` is
 * the real authorisation.
 */
@Controller('stock-report/exports')
@UseGuards(HttpAuthGuard)
export class StockReportExportController {
  constructor(private readonly exports: StockReportExportService) {}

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

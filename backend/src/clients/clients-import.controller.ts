/**
 * The one REST endpoint of the client importer: upload -> grid of strings.
 *
 * Same reasoning as the order importer (`OrderImportController`): it moves a
 * FILE, and GraphQL moves JSON. The parsing is the order importer's own
 * `OrderSheetService.parse`, so a sheet means the same thing in both. Writing
 * stays on GraphQL (`importClients`).
 */
import { Controller, Post, Query, Req, UseGuards } from '@nestjs/common';
import { HttpAuthGuard, type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { OrderSheetService } from '../orders/order-sheet.service';

@Controller('clients/import')
@UseGuards(HttpAuthGuard)
export class ClientsImportController {
  constructor(
    private readonly sheets: OrderSheetService,
    private readonly authz: AuthzService,
  ) {}

  @Post('parse')
  async parse(@Req() req: AuthedRequest, @Query('name') name?: string): Promise<unknown> {
    // HttpAuthGuard proves who you are; this is the permission half.
    if (!(await this.authz.hasAll(req.user.id, ['clients.view', 'clients.create']))) {
      throw AppException.forbidden('You do not have permission to import clients');
    }
    const body: unknown = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw AppException.validation('No file was received.');
    }
    const lower = (name ?? '').toLowerCase();
    if (!/\.(xlsx|xlsm|csv)$/.test(lower)) {
      throw AppException.validation('Upload an .xlsx or .csv file.');
    }
    return this.sheets.parse(body, lower.endsWith('.csv') ? 'csv' : 'xlsx');
  }
}

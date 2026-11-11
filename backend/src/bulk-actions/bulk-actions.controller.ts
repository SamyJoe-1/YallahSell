/**
 * POST /products/bulk/parse — upload → grid of strings.
 *
 * Same raw-body mechanism as the order importer (`express.raw` is mounted for
 * this path in main.ts) and the same parser service. The permission depends on
 * the action (`?action=price|stock`), so a user who may not bulk-edit that
 * thing cannot even upload a file for it.
 */

import { Controller, Post, Query, Req, UseGuards } from '@nestjs/common';
import { HttpAuthGuard, type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { OrderSheetService } from '../orders/order-sheet.service';
import { BULK_ACTIONS, BULK_GATE_PERMISSION, BULK_PERMISSION, type BulkAction } from './bulk-actions.constants';

@Controller('products/bulk')
@UseGuards(HttpAuthGuard)
export class BulkActionsController {
  constructor(
    private readonly sheets: OrderSheetService,
    private readonly authz: AuthzService,
  ) {}

  @Post('parse')
  async parse(
    @Req() req: AuthedRequest,
    @Query('name') name?: string,
    @Query('action') action?: string,
  ): Promise<unknown> {
    if (!action || !(BULK_ACTIONS as readonly string[]).includes(action)) {
      throw AppException.validation('Unknown bulk action.');
    }
    if (!(await this.authz.hasAll(req.user.id, [BULK_GATE_PERMISSION, BULK_PERMISSION[action as BulkAction]]))) {
      throw AppException.forbidden('You do not have permission for this bulk action.');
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

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { PartnerApiGuard } from './partner-api.guard';
import { PartnerApiService } from './partner-api.service';
import {
  PartnerBulkInsertBody,
  PartnerBulkInsertResponse,
  PartnerErrorResponse,
  PartnerOrderDetailResponse,
  PartnerOrderListQuery,
  PartnerOrderListResponse,
} from './partner-api.dto';

@ApiTags('Orders')
@ApiBearerAuth('partnerToken')
@UseGuards(PartnerApiGuard)
@ApiUnauthorizedResponse({
  description: 'Missing or invalid API token.',
  type: PartnerErrorResponse,
})
@ApiExtraModels(PartnerOrderListResponse, PartnerOrderDetailResponse, PartnerBulkInsertResponse)
@Controller('partner/orders')
export class PartnerApiController {
  constructor(private readonly service: PartnerApiService) {}

  @Get()
  @ApiOperation({
    summary: 'List orders',
    description:
      'Returns a paginated list of orders placed through your integration. ' +
      'Filter by status, date range, or your own reference. Results are newest-first.',
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated order list.',
    type: PartnerOrderListResponse,
  })
  listOrders(
    @Req() req: Request,
    @Query() query: PartnerOrderListQuery,
  ): Promise<PartnerOrderListResponse> {
    return this.service.listOrders(req.partnerIntegration!, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get order by ID',
    description:
      'Returns full detail for a single order, including line items. ' +
      'Use the numeric `id` from the list response (not the CS- reference).',
  })
  @ApiParam({
    name: 'id',
    description: 'Numeric order id (the `id` field from the list response).',
    example: '100234',
  })
  @ApiResponse({
    status: 200,
    description: 'Order detail.',
    type: PartnerOrderDetailResponse,
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found or does not belong to your integration.',
    type: PartnerErrorResponse,
  })
  getOrder(
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<{ data: import('./partner-api.dto').PartnerOrderDetailDto }> {
    return this.service.getOrder(req.partnerIntegration!, id);
  }

  @Post('bulk')
  @HttpCode(207)
  @ApiOperation({
    summary: 'Bulk insert orders (max 50)',
    description:
      'Creates up to 50 orders in a single call. Each order is processed independently — ' +
      'a rejected order never rolls back the ones before it. ' +
      'The response is always HTTP 207 (Multi-Status): check each `results[].status` ' +
      'for `"accepted"` or `"rejected"`. ' +
      'The rate limit applies to the whole call, not per order (200 calls/min per integration).',
  })
  @ApiBody({ type: PartnerBulkInsertBody })
  @ApiResponse({
    status: 207,
    description: 'Multi-status result. Check each `results[].status`.',
    type: PartnerBulkInsertResponse,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (e.g. more than 50 orders, missing required field).',
    type: PartnerErrorResponse,
  })
  bulkInsert(
    @Req() req: Request,
    @Body() body: PartnerBulkInsertBody,
  ): Promise<PartnerBulkInsertResponse> {
    return this.service.bulkInsert(req.partnerIntegration!, body);
  }
}

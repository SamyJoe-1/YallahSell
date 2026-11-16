import { BadRequestException, Controller, Get, Req, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { BridgeClient } from '../bridge/bridge.client';
import { ListOrdersQuery, FindOrderQuery } from './orders.dto';

const ERR = {
  401: 'Missing, malformed or unknown API key.',
  403: 'Key disabled, or not allowed on this endpoint.',
  429: 'Too many requests. Please try again later.',
};

@ApiTags('Orders')
@ApiSecurity('apiKey')
@Controller('v1/orders')
export class OrdersController {
  constructor(private readonly bridge: BridgeClient) {}

  @Get()
  @ApiOperation({
    summary: 'List your orders',
    description:
      'Your orders, 20 per page, most recently updated first. The filters mirror the dashboard’s Orders table.',
  })
  @ApiResponse({ status: 200, description: '`{ data: Order[], meta: { page, perPage, total, totalPages } }`' })
  @ApiResponse({ status: 401, description: ERR[401] })
  @ApiResponse({ status: 403, description: ERR[403] })
  @ApiResponse({ status: 429, description: ERR[429] })
  list(@Req() req: Request, @Query() q: ListOrdersQuery) {
    return this.bridge.post('orders/list', { merchantId: req.apiKey!.merchantId, query: q });
  }

  @Get('find')
  @ApiOperation({
    summary: 'Find one order (exact)',
    description:
      'Look an order up by our `orderId` OR by your own `reference` — exactly one of them. The match is exact; ' +
      'a partial value never returns a "close" order. Returns the full order: client, items, call log, `awb` (null until a shipment exists), `client.nationalAddress`, `extra` (every extra key stored with the order, as an object) and `statusHistory` — the same flow the dashboard shows, including the carrier events. ' +
      'If your reference is shared by several of your orders the call returns 409 — use `orderId` then.',
  })
  @ApiResponse({ status: 200, description: '`{ data: OrderDetail }`' })
  @ApiResponse({ status: 400, description: 'Neither or both of orderId/reference were given.' })
  @ApiResponse({ status: 404, description: 'No such order on your account.' })
  @ApiResponse({ status: 409, description: 'Reference matches more than one order.' })
  @ApiResponse({ status: 401, description: ERR[401] })
  @ApiResponse({ status: 403, description: ERR[403] })
  @ApiResponse({ status: 429, description: ERR[429] })
  find(@Req() req: Request, @Query() q: FindOrderQuery) {
    if ((q.orderId === undefined) === (q.reference === undefined)) {
      throw new BadRequestException('Provide exactly one of orderId or reference.');
    }
    return this.bridge.post('orders/find', {
      merchantId: req.apiKey!.merchantId,
      by: q.orderId !== undefined ? { id: q.orderId } : { reference: q.reference },
    });
  }
}

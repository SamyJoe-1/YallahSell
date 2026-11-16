import { Body, Controller, HttpCode, Post, Req, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { BridgeClient } from '../bridge/bridge.client';
import { Needs } from '../security/api-key.guard';
import { ApiError } from '../security/errors';
import { JsonBodyInterceptor } from '../security/json-body.interceptor';
import { BULK_FIND_MAX, BULK_IMPORT_MAX, BulkFindBody, BulkImportBody } from './orders-bulk.dto';

type Envelope<T> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string };

const ERR = {
  401: 'Missing, malformed or unknown API key.',
  403: 'Key disabled, or bulk orders access not granted.',
  429: 'Too many requests. Please try again later.',
};

@ApiTags('Orders')
@ApiSecurity('apiKey')
@Controller('v1/orders/bulk')
@Needs('bulk_orders')
@UseInterceptors(JsonBodyInterceptor)
export class OrdersBulkController {
  constructor(private readonly bridge: BridgeClient) {}

  /** Business refusals for the WHOLE call arrive as `ok:false` so their exact sentence survives the bridge. */
  private async call<T>(path: string, req: Request, payload: unknown): Promise<{ data: T }> {
    const r = await this.bridge.post<Envelope<T>>(path, { merchantId: req.apiKey!.merchantId, payload });
    if (!r.ok) throw new ApiError(r.status, r.code, r.message);
    return { data: r.data };
  }

  @Post('import')
  @HttpCode(200)
  @ApiOperation({
    summary: `Import up to ${BULK_IMPORT_MAX} orders`,
    description:
      'Creates orders exactly like the dashboard\'s **Import Orders** page and the integration webhook do — same ' +
      'required fields, same checks, same result.\n\n' +
      '**Required per order:** `name`, `phone`, `city`, `address`, `amount`, and `products` (each with `sku` and `quantity`). ' +
      '**Optional:** `reference`, `area`, `national_address`, `note`, `store`, `extra`.\n\n' +
      '**Country and type.** `country` is required because it decides the fee profile. `order_type` defaults to `drop_shipping`. ' +
      'For `call_center`, `logistic` or `full_operation` the country must have a public fee profile for that type; if it does not, ' +
      'the whole call is refused with 422 and nothing is created. Send `fee_profile_id` to use a specific profile instead — it can be ' +
      'public or private, and it replaces that check.\n\n' +
      '**Results.** Each order is independent: one bad order is *skipped* with its reason and never stops the others. ' +
      'The response lists, per order, whether it was `imported` or `skipped`, the reason, the new order id, and includes the same ' +
      '`.xlsx` report the dashboard offers (download link in `report.url`, kept 7 days).\n\n' +
      '**Duplicates.** An order whose `reference` you already sent is skipped and the response gives the existing order id; ' +
      'a customer who already has an open order is skipped too. Retrying a batch is therefore safe.',
  })
  @ApiBody({
    type: BulkImportBody,
    examples: {
      dropshipping: {
        summary: 'Drop-shipping (default type)',
        value: {
          country: 'SA',
          orders: [
            {
              name: 'Ahmed Ali',
              phone: '+966501234567',
              city: 'Riyadh',
              address: 'King Fahd Rd, building 12',
              national_address: 'RRRD2929',
              note: 'Call before arriving.',
              amount: 250,
              reference: 'ORD-10254',
              products: [{ sku: 'SA-SC-177', quantity: 2 }],
              extra: { campaign: 'summer' },
            },
          ],
        },
      },
      callCenter: {
        summary: 'Call center',
        value: {
          country: 'SA',
          order_type: 'call_center',
          orders: [
            {
              name: 'Omar Nasser',
              phone: '0501112233',
              city: 'Dammam',
              address: 'Al Faisaliyah, street 9',
              amount: 220,
              products: [{ sku: 'SA-SC-177', quantity: 1 }],
            },
          ],
        },
      },
      logisticDefault: {
        summary: 'Logistic (public fee profile)',
        value: {
          country: 'SA',
          order_type: 'logistic',
          orders: [
            {
              name: 'Sara Khan',
              phone: '0551234567',
              city: 'Jeddah',
              address: 'Al Hamra, street 4',
              amount: 180,
              products: [{ sku: 'SA-SC-201', quantity: 1 }],
            },
          ],
        },
      },
      fullOperation: {
        summary: 'Full operation',
        value: {
          country: 'SA',
          order_type: 'full_operation',
          orders: [
            {
              name: 'Khaled Saad',
              phone: '0567778899',
              city: 'Riyadh',
              address: 'Olaya St, tower 3',
              amount: 300,
              products: [{ sku: 'SA-SC-177', quantity: 1 }],
            },
          ],
        },
      },
      customProfile: {
        summary: 'Custom profile (fee_profile_id)',
        value: {
          country: 'SA',
          order_type: 'logistic',
          fee_profile_id: 42,
          orders: [
            {
              name: 'Sara Khan',
              phone: '0551234567',
              city: 'Jeddah',
              address: 'Al Hamra, street 4',
              amount: 180,
              products: [{ sku: 'SA-SC-201', quantity: 1 }],
            },
          ],
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description:
      '`{ data: { summary: { received, imported, skipped }, scope, results: [{ order, reference, status, orderId, reason, message, client, products, warnings }], report } }`',
  })
  @ApiResponse({ status: 400, description: 'The request itself is malformed (not the orders in it).' })
  @ApiResponse({ status: 409, description: 'Another bulk import for your account is still running.' })
  @ApiResponse({ status: 413, description: 'Body too large.' })
  @ApiResponse({ status: 422, description: 'Unknown country, or no public fee profile for this country and type (send `fee_profile_id`).' })
  @ApiResponse({ status: 401, description: ERR[401] })
  @ApiResponse({ status: 403, description: ERR[403] })
  @ApiResponse({ status: 429, description: ERR[429] })
  import(@Req() req: Request, @Body() body: BulkImportBody) {
    return this.call('orders/bulk/import', req, body);
  }

  @Post('find')
  @HttpCode(200)
  @ApiOperation({
    summary: `Find up to ${BULK_FIND_MAX} orders`,
    description:
      'Look several of your orders up in one call. First choose what you are searching by — `by: "reference"` (your own order numbers) ' +
      'or `by: "order_id"` (ours) — then list up to 50 `values`. Matches are exact. ' +
      'Returns each order\'s status, client, total and items, plus `notFound` listing the values that matched nothing. ' +
      'For one order\'s full call log and status history use `GET /v1/orders/find`.',
  })
  @ApiResponse({ status: 200, description: '`{ data: { by, summary: { requested, found, notFound }, found: Order[], notFound: string[] } }`' })
  @ApiResponse({ status: 400, description: 'Bad `by`, or `values` empty / over 50 / malformed.' })
  @ApiResponse({ status: 401, description: ERR[401] })
  @ApiResponse({ status: 403, description: ERR[403] })
  @ApiResponse({ status: 429, description: ERR[429] })
  find(@Req() req: Request, @Body() body: BulkFindBody) {
    return this.call('orders/bulk/find', req, body);
  }
}

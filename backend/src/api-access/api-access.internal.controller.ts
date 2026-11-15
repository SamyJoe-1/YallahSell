/**
 * Internal bridge for the standalone `api/` gateway. NOT a public surface:
 *   • nginx must not route `/internal/` from the internet (deploy note in
 *     api/README.md) — the gateway reaches it over the private network;
 *   • and even if it were exposed, every route demands the shared secret
 *     `x-internal-secret` (constant-time compare). No secret configured ⇒ the
 *     guard denies everything (fail closed).
 * The gateway has already authenticated the key, enforced the limits and
 * validated shapes; the merchant id arriving here comes from `verify`, never
 * from the end user. Inputs are still re-validated by hand — this layer does not
 * trust the caller for SHAPE.
 */
import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  HttpCode,
  Injectable,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { safeEqual } from './api-access.keys';
import { ApiAccessService } from './api-access.service';
import { ApiAccessDataService, type OrderListQuery } from './api-access.data.service';
import { ApiAccessBulkOrdersService } from './api-access.bulk-orders.service';

@Injectable()
export class InternalSecretGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}
  canActivate(ctx: ExecutionContext): boolean {
    const want = this.config.get<string>('API_INTERNAL_SECRET');
    if (!want || want.length < 32) throw new ForbiddenException();
    const got = ctx.switchToHttp().getRequest<Request>().headers['x-internal-secret'];
    if (typeof got !== 'string' || !safeEqual(got, want)) throw new ForbiddenException();
    return true;
  }
}

const id = (v: unknown): bigint => {
  if (typeof v !== 'string' || !/^\d{1,18}$/.test(v)) throw new BadRequestException();
  return BigInt(v);
};
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

@Controller('internal/api-access')
@UseGuards(InternalSecretGuard)
export class ApiAccessInternalController {
  constructor(
    private readonly keys: ApiAccessService,
    private readonly data: ApiAccessDataService,
    private readonly bulk: ApiAccessBulkOrdersService,
  ) {}

  @Post('verify')
  @HttpCode(200)
  async verify(@Body() b: unknown) {
    if (!isObj(b) || typeof b.hash !== 'string') throw new BadRequestException();
    return { key: await this.keys.verify(b.hash) };
  }

  @Post('logs')
  @HttpCode(200)
  async logs(@Body() b: unknown) {
    if (!isObj(b) || !Array.isArray(b.entries)) throw new BadRequestException();
    const n = await this.keys.writeLogs(b.entries as never[]);
    return { written: n };
  }

  @Post('orders/list')
  @HttpCode(200)
  listOrders(@Body() b: unknown) {
    if (!isObj(b) || !isObj(b.query)) throw new BadRequestException();
    return this.data.listOrders(id(b.merchantId), b.query as OrderListQuery);
  }

  @Post('orders/find')
  @HttpCode(200)
  findOrder(@Body() b: unknown) {
    if (!isObj(b) || !isObj(b.by)) throw new BadRequestException();
    const { id: oid, reference } = b.by;
    if ((oid === undefined) === (reference === undefined)) throw new BadRequestException();
    return this.data.findOrder(id(b.merchantId), {
      id: typeof oid === 'string' ? oid : undefined,
      reference: typeof reference === 'string' ? reference : undefined,
    });
  }

  @Post('products/by-sku')
  @HttpCode(200)
  productBySku(@Body() b: unknown) {
    if (!isObj(b) || typeof b.sku !== 'string' || b.sku.length < 1 || b.sku.length > 64) {
      throw new BadRequestException();
    }
    const source = b.source === 'own' ? 'own' : 'marketplace';
    return this.data.productBySku(id(b.merchantId), b.sku, source);
  }

  @Post('orders/bulk/import')
  @HttpCode(200)
  bulkImport(@Body() b: unknown) {
    if (!isObj(b) || !isObj(b.payload)) throw new BadRequestException();
    return this.bulk.importOrders(id(b.merchantId), b.payload);
  }

  @Post('orders/bulk/find')
  @HttpCode(200)
  bulkFind(@Body() b: unknown) {
    if (!isObj(b) || !isObj(b.payload)) throw new BadRequestException();
    return this.bulk.findOrders(id(b.merchantId), b.payload);
  }

  @Post('fees/operational')
  @HttpCode(200)
  operationalFees() {
    return this.data.operationalFees();
  }

  @Post('products/marketplace')
  @HttpCode(200)
  marketplace(@Body() b: unknown) {
    if (!isObj(b)) throw new BadRequestException();
    const page = Number.isInteger(b.page) ? (b.page as number) : 1;
    const country = typeof b.country === 'string' && /^[A-Za-z]{2}$/.test(b.country) ? b.country : undefined;
    if (b.country !== undefined && !country) throw new BadRequestException();
    const search = typeof b.search === 'string' ? b.search : undefined;
    const source = b.source === 'own' ? 'own' : 'marketplace';
    return this.data.marketplace(id(b.merchantId), { source, country, search, page });
  }
}

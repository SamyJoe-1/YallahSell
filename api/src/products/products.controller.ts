import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiPropertyOptional, ApiResponse, ApiProperty, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import { BridgeClient } from '../bridge/bridge.client';
import { Errors } from '../security/errors';

class LookupQuery {
  @ApiProperty({ description: 'Exact SKU code.', maxLength: 64 })
  @IsString() @MinLength(1) @MaxLength(64) @Matches(/^[A-Za-z0-9._\-/ ]+$/)
  sku!: string;

  @ApiPropertyOptional({
    enum: ['marketplace', 'own'],
    default: 'marketplace',
    description: '`marketplace` searches the shared drop-shipping catalogue; `own` searches your own products / services.',
  })
  @IsOptional() @IsIn(['marketplace', 'own'])
  source?: 'marketplace' | 'own';
}

class PageQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5000)
  page?: number;

  @ApiPropertyOptional({
    enum: ['marketplace', 'own'],
    default: 'marketplace',
    description: '`marketplace` = shared drop-shipping catalogue (needs catalogue access); `own` = your own products.',
  })
  @IsOptional() @IsIn(['marketplace', 'own'])
  source?: 'marketplace' | 'own';

  @ApiPropertyOptional({ description: 'ISO-3166 alpha-2 country code, e.g. `EG`. Filters products and their SKUs.', example: 'EG' })
  @IsOptional() @IsString() @Matches(/^[A-Za-z]{2}$/)
  country?: string;

  @ApiPropertyOptional({ description: 'Matches product title (EN/AR) or SKU code prefix.', maxLength: 64 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(64)
  search?: string;
}

@ApiTags('Products')
@ApiSecurity('apiKey')
@Controller('v1/products')
export class ProductsController {
  constructor(private readonly bridge: BridgeClient) {}

  @Get('lookup')
  @ApiOperation({
    summary: 'Look a product up by SKU',
    description:
      'Exact SKU match. Marketplace results show the **virtual** stock (what the storefront shows), never the real count. ' +
      'The same SKU code can exist in several countries, so the result is a list.',
  })
  @ApiResponse({ status: 200, description: '`{ data: ProductHit[], meta: { source } }`' })
  @ApiResponse({ status: 404, description: 'No such SKU in that source.' })
  @ApiResponse({ status: 401, description: 'Missing, malformed or unknown API key.' })
  @ApiResponse({ status: 403, description: 'Key disabled.' })
  @ApiResponse({ status: 429, description: 'Too many requests. Please try again later.' })
  lookup(@Req() req: Request, @Query() q: LookupQuery) {
    return this.bridge.post('products/by-sku', {
      merchantId: req.apiKey!.merchantId,
      sku: q.sku.trim(),
      source: q.source ?? 'marketplace',
    });
  }

  @Get()
  @ApiOperation({
    summary: 'Product catalogue (marketplace or own)',
    description:
      'Products with their SKUs, 20 per page, most recently stock-updated first. Default `source=marketplace`: ' +
      'drop-shipping products with **virtual** stock (keys need catalogue access). `source=own`: your own products. ' +
      'Optional `country` (e.g. `EG`) and `search` (title or SKU prefix) filters.',
  })
  @ApiResponse({ status: 200, description: '`{ data: Product[], meta: { page, perPage, total, totalPages } }`' })
  @ApiResponse({ status: 401, description: 'Missing, malformed or unknown API key.' })
  @ApiResponse({ status: 403, description: 'Key disabled, or catalogue access not granted.' })
  @ApiResponse({ status: 429, description: 'Too many requests. Please try again later.' })
  marketplace(@Req() req: Request, @Query() q: PageQuery) {
    const source = q.source ?? 'marketplace';
    if (source === 'marketplace' && !req.apiKey!.canMarketplace) throw Errors.forbidden();
    return this.bridge.post('products/marketplace', {
      merchantId: req.apiKey!.merchantId,
      source,
      page: q.page ?? 1,
      ...(q.country ? { country: q.country } : {}),
      ...(q.search?.trim() ? { search: q.search.trim() } : {}),
    });
  }
}

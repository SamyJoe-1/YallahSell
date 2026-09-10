import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

// ── Enums (wire values, not Prisma member names) ─────────────────────────────

export enum PartnerOrderStatus {
  pending = 'pending',
  processing = 'processing',
  no_answer = 'no_answer',
  duplicated = 'duplicated',
  cancelled = 'cancelled',
  confirmed = 'confirmed',
  wfd = 'wfd',
  dip = 'dip',
  delivered = 'delivered',
  returned = 'returned',
}

// ── Query DTOs ────────────────────────────────────────────────────────────────

export class PartnerOrderListQuery {
  @ApiPropertyOptional({
    description: 'Filter by one or more statuses (comma-separated).',
    example: 'confirmed,wfd,dip',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  status?: string;

  @ApiPropertyOptional({
    description: 'Created at — start date (ISO 8601, inclusive).',
    example: '2026-01-01',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    description: 'Created at — end date (ISO 8601, inclusive).',
    example: '2026-09-09',
  })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    description:
      'Search by your own reference (the `external_ref` you sent in the webhook) or by our order reference.',
    example: 'MY-ORD-001',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  ref?: string;

  @ApiPropertyOptional({ description: 'Page number (1-based).', default: 1 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Rows per page (max 100).',
    default: 25,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  per_page?: number = 25;
}

// ── Response models ───────────────────────────────────────────────────────────

export class PartnerOrderItemDto {
  @ApiProperty({ example: '10023456' })
  sku_id: string;

  @ApiProperty({ example: 'SKU-AE-001' })
  sku_code: string;

  @ApiProperty({ example: 'iPhone Case – Black' })
  product_name: string;

  @ApiProperty({ example: 'primary', enum: ['primary', 'up_sell', 'cross_sell', 'free_gift'] })
  kind: string;

  @ApiProperty({ example: 2 })
  qty: number;

  @ApiProperty({
    example: '49.00',
    description: 'Unit price (null on primary lines — revenue is the order-level COD amount).',
    nullable: true,
  })
  unit_price: string | null;

  @ApiProperty({ example: '98.00' })
  line_total: string;
}

export class PartnerOrderDto {
  @ApiProperty({ example: '100234', description: 'Our internal numeric order id.' })
  id: string;

  @ApiProperty({ example: 'CS-00100234', description: 'Human-facing reference used by call centre agents.' })
  reference: string;

  @ApiProperty({ example: 'confirmed', enum: PartnerOrderStatus })
  status: string;

  @ApiProperty({
    example: 'drop_shipping',
    enum: ['drop_shipping', 'call_center', 'logistic', 'full_operation'],
  })
  type: string;

  @ApiProperty({ example: 'Ahmed Al-Rashidi' })
  client_name: string;

  @ApiProperty({ example: '+971501234567' })
  client_phone: string;

  @ApiProperty({ example: 'Dubai', nullable: true })
  client_city: string | null;

  @ApiProperty({ example: 'Al Barsha, near Mall of the Emirates', nullable: true })
  client_address: string | null;

  @ApiProperty({ example: '149.00', description: 'Declared COD amount — what the customer pays at the door.' })
  primary_total: string;

  @ApiProperty({ example: '149.00', description: 'Grand total including up-sell/cross-sell lines.' })
  grand_total: string;

  @ApiProperty({ example: '150.00', description: 'Final COD override, if set. Null = use grand_total.', nullable: true })
  final_total: string | null;

  @ApiProperty({ example: 'AED' })
  currency: string;

  @ApiProperty({
    example: 'MY-ORD-0042',
    description: 'The reference YOU sent in the webhook payload (external_ref field). Null if not sent.',
    nullable: true,
  })
  external_ref: string | null;

  @ApiProperty({
    example: { color: 'black', size: 'XL' },
    description: 'Any extra fields you sent that had no canonical mapping.',
    nullable: true,
  })
  extra: Record<string, string> | null;

  @ApiProperty({ example: '2026-08-01T10:30:00.000Z' })
  created_at: string;

  @ApiProperty({ example: '2026-08-02T09:15:00.000Z', nullable: true })
  confirmed_at: string | null;

  @ApiProperty({ example: null, nullable: true })
  delivered_at: string | null;

  @ApiProperty({ example: null, nullable: true })
  returned_at: string | null;

  @ApiProperty({ example: null, nullable: true })
  cancelled_at: string | null;
}

export class PartnerOrderDetailDto extends PartnerOrderDto {
  @ApiProperty({ type: [PartnerOrderItemDto] })
  items: PartnerOrderItemDto[];
}

export class PartnerPageMeta {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 25 })
  per_page: number;

  @ApiProperty({ example: 142 })
  total: number;

  @ApiProperty({ example: 6 })
  total_pages: number;
}

export class PartnerOrderListResponse {
  @ApiProperty({ type: [PartnerOrderDto] })
  data: PartnerOrderDto[];

  @ApiProperty({ type: PartnerPageMeta })
  meta: PartnerPageMeta;
}

export class PartnerOrderDetailResponse {
  @ApiProperty({ type: PartnerOrderDetailDto })
  data: PartnerOrderDetailDto;
}

export class PartnerErrorResponse {
  @ApiProperty({ example: 'UNAUTHORIZED' })
  code: string;

  @ApiProperty({ example: 'Invalid or expired API token.' })
  message: string;
}

// ── Bulk insert ───────────────────────────────────────────────────────────────

export class PartnerBulkOrderLineInput {
  @ApiProperty({
    description: 'SKU code — must be attached to your integration.',
    example: 'SKU-AE-001',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sku: string;

  @ApiProperty({ description: 'Number of units (positive integer).', example: 2 })
  @IsInt()
  @IsPositive()
  quantity: number;

  @ApiPropertyOptional({
    description: 'Unit price override. Omit to use the SKU trader price.',
    example: 125,
  })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  price?: number;
}

export class PartnerBulkOrderInput {
  @ApiProperty({ description: 'Customer full name.', example: 'Ahmed Al-Rashidi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name: string;

  @ApiProperty({ description: 'Customer phone number (digits only, no spaces).', example: '0501234567' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;

  @ApiProperty({ description: 'Delivery city.', example: 'Dubai' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  city: string;

  @ApiProperty({ description: 'Delivery address.', example: 'Al Barsha, near Mall of the Emirates' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(400)
  address: string;

  @ApiProperty({
    description: 'Cash-on-delivery amount — what the courier collects at the door.',
    example: 149,
  })
  @IsNumber()
  @IsPositive()
  amount: number;

  @ApiPropertyOptional({ description: 'Delivery area / zone.', example: 'Al Barsha' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  area?: string;

  @ApiPropertyOptional({
    description: 'Your own reference for this order. Echoed back in every report.',
    example: 'MY-ORD-001',
  })
  @IsOptional()
  @IsString()
  @MaxLength(190)
  reference?: string;

  @ApiPropertyOptional({ description: 'Store name (informational).', example: 'My Shopfront' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  store?: string;

  @ApiProperty({
    description: 'Product lines. At least one SKU is required.',
    type: [PartnerBulkOrderLineInput],
    minItems: 1,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PartnerBulkOrderLineInput)
  products: PartnerBulkOrderLineInput[];
}

export class PartnerBulkInsertBody {
  @ApiProperty({
    description: 'Array of orders to create (1–50).',
    type: [PartnerBulkOrderInput],
    minItems: 1,
    maxItems: 50,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PartnerBulkOrderInput)
  orders: PartnerBulkOrderInput[];
}

export class PartnerBulkResultItem {
  @ApiProperty({ description: '0-based index of this order in the request array.', example: 0 })
  index: number;

  @ApiProperty({ enum: ['accepted', 'rejected'], example: 'accepted' })
  status: 'accepted' | 'rejected';

  @ApiPropertyOptional({
    description: 'Our numeric order id (only on `accepted`).',
    example: '100234',
  })
  order_id?: string;

  @ApiPropertyOptional({
    description: 'Your reference echoed back.',
    example: 'MY-ORD-001',
  })
  reference?: string;

  @ApiPropertyOptional({
    description: 'Reason for rejection (only on `rejected`).',
    example: 'SKU "SKU-XXX" is not attached to your integration.',
  })
  error?: string;
}

export class PartnerBulkInsertResponse {
  @ApiProperty({ description: 'Number of orders accepted.', example: 48 })
  accepted: number;

  @ApiProperty({ description: 'Number of orders rejected.', example: 2 })
  rejected: number;

  @ApiProperty({ type: [PartnerBulkResultItem] })
  results: PartnerBulkResultItem[];
}

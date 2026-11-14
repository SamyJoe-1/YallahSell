import { ApiHideProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const ORDER_STATUSES = [
  'pending', 'processing', 'no_answer', 'duplicated', 'cancelled', 'confirmed',
  'wfd', 'dip', 'delivered', 'returned', 'delayed',
] as const;
const TYPES = ['drop_shipping', 'call_center', 'logistic', 'full_operation'] as const;

const csv = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : value;

export const COUNTRY_CODES = ['SA', 'AE', 'BH', 'IQ', 'JO', 'KW', 'LY', 'OM', 'QA'] as const;
export const DATE_TYPES = ['created', 'updated', 'confirmed', 'assigned', 'delivered', 'cancelled'] as const;

/**
 * Same filter set as the dashboard's Orders table. Page size (20) and order (latest update) are fixed.
 * Property order = the order the docs show the fields in. Do not reorder.
 */
export class ListOrdersQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5000)
  page?: number;

  @ApiPropertyOptional({ description: 'Order id, client name, phone prefix, SKU code or AWB.', maxLength: 200 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    description:
      'Search inside the extra fields you sent with the order. Write `key:value` — the key is the extra field name, ' +
      'the value is what you are looking for in it (contains the text; upper and lower case must match). ' +
      'Example: `campaign:summer` finds orders whose extra field `campaign` contains `summer`.',
    example: 'campaign:summer',
    maxLength: 260,
  })
  @IsOptional() @IsString() @MaxLength(260) @Matches(/^[A-Za-z0-9_ .\-]{1,64}:.{1,190}$/, {
    message: 'extraSearch must look like key:value (key: letters, digits, space, _ . -).',
  })
  extraSearch?: string;

  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional() @IsIn(ORDER_STATUSES)
  status?: string;

  @ApiPropertyOptional({ description: 'Comma-separated statuses (wins over `status`), e.g. wfd,dip.' })
  @IsOptional() @Transform(csv) @ArrayMaxSize(10) @IsIn(ORDER_STATUSES, { each: true })
  statuses?: string[];

  @ApiPropertyOptional({ enum: TYPES })
  @IsOptional() @IsIn(TYPES)
  type?: string;

  @ApiPropertyOptional({
    enum: COUNTRY_CODES,
    default: 'SA',
    description:
      '2-letter country code (SA = Saudi Arabia, AE = United Arab Emirates, …). The docs pre-select SA; ' +
      'leave the field out of your own requests to get every country.',
  })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  country?: string;

  @ApiPropertyOptional({
    description: 'City name (English or Arabic). If several cities share the name, also pass `country`.',
    maxLength: 190,
  })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(190)
  city?: string;

  @ApiPropertyOptional({
    description: 'Cancellation reason text — matches any order whose reason CONTAINS this text.',
    maxLength: 190,
  })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(190)
  reason?: string;

  @ApiPropertyOptional({ description: 'Orders on/after this date (YYYY-MM-DD), measured by `dateType`.' })
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateFrom?: string;

  @ApiPropertyOptional({ description: 'Orders on/before this date (YYYY-MM-DD), measured by `dateType`.' })
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateTo?: string;

  @ApiPropertyOptional({
    enum: DATE_TYPES,
    default: 'created',
    description:
      'Which date `dateFrom` / `dateTo` apply to: `created` (when the order was placed), `updated` (last modified), ' +
      '`confirmed`, `assigned`, `delivered` or `cancelled`. Default `created`.',
  })
  @IsOptional() @IsIn(DATE_TYPES)
  dateType?: string;

  /** Old numeric filter, still accepted so existing integrations keep working; not shown in the docs. Use `reason`. */
  @ApiHideProperty()
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  cancelReasonId?: number;
}

export class FindOrderQuery {
  @ApiPropertyOptional({ description: 'Our order id. Provide this OR `reference`.' })
  @IsOptional() @Matches(/^\d{1,18}$/)
  orderId?: string;

  @ApiPropertyOptional({ description: 'Your own order number, matched exactly. Provide this OR `orderId`.', maxLength: 190 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(190)
  reference?: string;
}

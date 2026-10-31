import { ApiPropertyOptional } from '@nestjs/swagger';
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

/** Same filter set as the dashboard's Orders table. Page size (20) and order (latest update) are fixed. */
export class ListOrdersQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5000)
  page?: number;

  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional() @IsIn(ORDER_STATUSES)
  status?: string;

  @ApiPropertyOptional({ description: 'Comma-separated statuses (wins over `status`), e.g. wfd,dip.' })
  @IsOptional() @Transform(csv) @ArrayMaxSize(10) @IsIn(ORDER_STATUSES, { each: true })
  statuses?: string[];

  @ApiPropertyOptional({ enum: TYPES })
  @IsOptional() @IsIn(TYPES)
  type?: string;

  @ApiPropertyOptional({ description: 'Country name (English or Arabic) or 2-letter code.', maxLength: 120 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  country?: string;

  @ApiPropertyOptional({
    description: 'City name (English or Arabic). If several cities share the name, also pass `country`.',
    maxLength: 190,
  })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(190)
  city?: string;

  @ApiPropertyOptional({ description: 'Cancellation reason id.' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  cancelReasonId?: number;

  @ApiPropertyOptional({ description: 'Order id, client name, phone prefix, SKU code or AWB.', maxLength: 200 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ description: 'Orders created on/after this date (YYYY-MM-DD).' })
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateFrom?: string;

  @ApiPropertyOptional({ description: 'Orders created on/before this date (YYYY-MM-DD).' })
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateTo?: string;
}

export class FindOrderQuery {
  @ApiPropertyOptional({ description: 'Our order id. Provide this OR `reference`.' })
  @IsOptional() @Matches(/^\d{1,18}$/)
  orderId?: string;

  @ApiPropertyOptional({ description: 'Your own order number, matched exactly. Provide this OR `orderId`.', maxLength: 190 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(190)
  reference?: string;
}

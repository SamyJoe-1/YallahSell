import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export const BULK_IMPORT_MAX = 15;
export const BULK_FIND_MAX = 50;

/** Documentation shape of one product line. Per-order content is validated per order, not per request. */
export class BulkProductLineDoc {
  @ApiProperty({ example: 'SA-SC-177', description: 'SKU code.' }) sku!: string;
  @ApiProperty({ example: 2, description: 'Whole number, at least 1.' }) quantity!: number;
}

/**
 * Documentation shape of one order. A problem in ONE order never fails the call —
 * that order is reported as skipped (with the reason) and the others still import.
 */
export class BulkOrderDoc {
  @ApiProperty({ example: 'Ahmed Ali', description: 'Required.' }) name!: string;
  @ApiProperty({ example: '+966501234567', description: 'Required. Any format; normalised on import.' }) phone!: string;
  @ApiProperty({ example: 'Riyadh', description: 'Required.' }) city!: string;
  @ApiProperty({ example: 'King Fahd Rd, building 12', description: 'Required.' }) address!: string;
  @ApiProperty({ example: 250, description: 'Required. What the customer pays at the door, for the WHOLE order.' })
  amount!: number;
  @ApiProperty({ type: [BulkProductLineDoc], description: 'Required. 1 to 50 lines.' }) products!: BulkProductLineDoc[];
  @ApiPropertyOptional({ example: 'ORD-10254', description: 'Your own order number. Also used to detect duplicates.' })
  reference?: string;
  @ApiPropertyOptional({ example: 'RRRD2929', description: 'Saudi National Address short code. Max 190 characters.' })
  national_address?: string;
  @ApiPropertyOptional({ example: 'Olaya' }) area?: string;
  @ApiPropertyOptional({ example: 'Call before arriving.', description: 'Free-text note for the call center / courier. Max 1000 characters.' })
  note?: string;
  @ApiPropertyOptional({ example: 'myshop.com', description: 'Which of your stores the order came from.' }) store?: string;
  @ApiPropertyOptional({
    example: { campaign: 'summer', gift: 'yes' },
    description: 'Anything else you want kept with the order. Up to 20 keys; text or number values.',
  })
  extra?: Record<string, string | number>;
}

export class BulkImportBody {
  @ApiProperty({ example: 'SA', description: '2-letter country code of the orders. Decides which fee profile applies.' })
  @IsString() @Matches(/^[A-Za-z]{2}$/)
  country!: string;

  @ApiPropertyOptional({
    enum: ['drop_shipping', 'call_center', 'logistic', 'full_operation'],
    default: 'drop_shipping',
    description:
      'Order type. For anything other than drop_shipping this country must have a PUBLIC fee profile for that type, ' +
      'otherwise send `fee_profile_id`.',
  })
  @IsOptional() @IsString() @MaxLength(30)
  order_type?: string;

  @ApiPropertyOptional({
    example: 42,
    description:
      'A specific fee profile (public or private) to price the orders with. When sent, the order type is taken ' +
      'from the profile and the public-profile check is skipped.',
  })
  @IsOptional() @IsInt() @Min(1) @Max(2_000_000_000)
  fee_profile_id?: number;

  @ApiProperty({ type: [BulkOrderDoc], minItems: 1, maxItems: BULK_IMPORT_MAX })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(BULK_IMPORT_MAX) @IsObject({ each: true })
  orders!: Record<string, unknown>[];
}

export class BulkFindBody {
  @ApiProperty({ enum: ['reference', 'order_id'], description: 'What `values` are: your own references, or our order ids.' })
  @IsIn(['reference', 'order_id'])
  by!: 'reference' | 'order_id';

  @ApiProperty({ example: ['ORD-10254', 'ORD-10255'], minItems: 1, maxItems: BULK_FIND_MAX })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(BULK_FIND_MAX)
  values!: Array<string | number>;
}

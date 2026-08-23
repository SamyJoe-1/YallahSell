import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Orders, API surface.
 *
 * Enums are declared HERE and not imported from the generated Prisma client —
 * same rule as `finance.models.ts` and `integrations.models.ts`. The published
 * contract must not silently change shape because an introspection re-ran; the
 * service asserts the two agree on the way in.
 *
 * MONEY CROSSES THE WIRE AS `String`, NEVER `Float`. GraphQL's Float is an IEEE
 * double, and a double cannot hold 12.10 exactly. Serialising a DECIMAL(12,2)
 * through one is how a wallet page shows 1234.5600000000001 — and worse, how a
 * client that echoes the value back rounds a real balance. Every Decimal column
 * on this surface is a string, formatted for display by the client.
 */

export enum OrderTypeGql {
  drop_shipping = 'drop_shipping',
  call_center = 'call_center',
  logistic = 'logistic',
  full_operation = 'full_operation',
}
registerEnumType(OrderTypeGql, {
  name: 'OrderType',
  description:
    'Which side of the business handles the order, and therefore whether stock and finance are ours.',
});

export enum OrderStatusGql {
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
registerEnumType(OrderStatusGql, {
  name: 'OrderStatus',
  description:
    'Call-centre phase: pending → processing → confirmed. Logistics phase: wfd → dip → delivered/returned.',
});

export enum OrderItemKindGql {
  primary = 'primary',
  up_sell = 'up_sell',
  cross_sell = 'cross_sell',
  free_gift = 'free_gift',
}
registerEnumType(OrderItemKindGql, { name: 'OrderItemKind' });

export enum ContactChannelGql {
  phone = 'phone',
  whatsapp = 'whatsapp',
  email = 'email',
}
registerEnumType(ContactChannelGql, { name: 'OrderContactChannel' });

export enum ContactResultGql {
  answered = 'answered',
  no_answer = 'no_answer',
  sent = 'sent',
}
registerEnumType(ContactResultGql, {
  name: 'OrderContactResult',
  description:
    '`sent` is neither an answer nor a miss — it does not advance the queue or burn the no-answer streak.',
});

// ─────────────────────────────────────────────────────────────────────────────
// Read models
// ─────────────────────────────────────────────────────────────────────────────

/** One row of the queue. Deliberately narrow — the list must not join. */
@ObjectType('OrderListItem')
export class OrderListItemModel {
  @Field(() => ID) id!: string;
  @Field() reference!: string;
  @Field(() => OrderTypeGql) type!: OrderTypeGql;
  @Field(() => OrderStatusGql) status!: OrderStatusGql;
  /**
   * The i18n key the client renders, NOT a label. Logistics-only orders read
   * `wfd`/`dip` under friendlier names; that is presentation, so it stays a key
   * and never becomes a second enum or a column.
   */
  @Field() statusLabelKey!: string;
  @Field(() => Int) countryId!: number;
  @Field() currencyCode!: string;
  /** Soft reference to users(id); the client resolves the name via DataLoader. */
  @Field(() => ID) merchantId!: string;
  @Field(() => ID, { nullable: true }) agentId!: string | null;
  @Field() clientName!: string;
  @Field() clientPhone!: string;
  @Field({ description: 'Decimal string. Never a Float.' }) grandTotal!: string;
  @Field(() => Int) callAttempts!: number;
  @Field(() => Int) noAnswerStreak!: number;
  @Field() stockManaged!: boolean;
  @Field() financeManaged!: boolean;
  @Field() createdAt!: Date;
}

/**
 * Cursor page info — deliberately NOT the shared `PageInfoModel`.
 *
 * That one is offset-based and carries `total`, which means a COUNT(*) over the
 * filtered set on every single page. On a table heading past ten million rows
 * that count is more expensive than the page it decorates, and it buys a page
 * number nobody in a call centre uses — agents work the top of the queue, they
 * do not navigate to page 4,182.
 *
 * `endCursor` + `hasNext` is what keyset pagination can answer cheaply: the
 * extra row fetched beyond the limit IS the answer. Per-status totals still
 * exist for the tab bar — see `orderStatusCounts`, cached separately at 5m
 * precisely because they are the expensive half.
 */
@ObjectType('OrderPageInfo')
export class OrderPageInfoModel {
  @Field(() => String, { nullable: true, description: 'Pass as `after` for the next page. NULL at the end.' })
  endCursor!: string | null;
  @Field() hasNext!: boolean;
}

@ObjectType('OrderPage')
export class OrderPageModel {
  @Field(() => [OrderListItemModel]) items!: OrderListItemModel[];
  @Field(() => OrderPageInfoModel) pageInfo!: OrderPageInfoModel;
}

@ObjectType('OrderStatusCount')
export class OrderStatusCountModel {
  @Field(() => OrderStatusGql) status!: OrderStatusGql;
  @Field(() => Int) count!: number;
}

@ObjectType('OrderItem')
export class OrderItemModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) skuId!: string;
  @Field(() => Int) productId!: number;
  @Field(() => OrderItemKindGql) kind!: OrderItemKindGql;
  @Field(() => Int) qty!: number;
  @Field() unitCost!: string;
  @Field(() => String, {
    nullable: true,
    description:
      'NULL on primary lines — their revenue is the order-level primaryTotal, not a per-line price.',
  })
  unitPrice!: string | null;
  @Field(() => Int) discountBp!: number;
  @Field() lineTotal!: string;
}

@ObjectType('OrderContact')
export class OrderContactModel {
  @Field(() => ID) id!: string;
  @Field(() => ContactChannelGql) channel!: ContactChannelGql;
  @Field(() => ContactResultGql) result!: ContactResultGql;
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => ID, { nullable: true }) agentId!: string | null;
  @Field() createdAt!: Date;
}

@ObjectType('OrderFee')
export class OrderFeeModel {
  @Field() feeKey!: string;
  @Field() label!: string;
  @Field() amount!: string;
}

/**
 * The money panel.
 *
 * `projected` is computed PER REQUEST and never stored: before the billing
 * point nothing has moved, and a stored projection reads as money the marketer
 * is owed. `settled` is non-null only once the ledger actually has rows.
 */
@ObjectType('OrderMoney')
export class OrderMoneyModel {
  @Field() primaryTotal!: string;
  @Field() liftTotal!: string;
  @Field() grandTotal!: string;
  @Field() primaryCostTotal!: string;
  @Field() liftCostTotal!: string;
  @Field() freeGiftCost!: string;
  @Field() deliveryFee!: string;
  @Field(() => Int) liftSplitBp!: number;

  @Field({ description: 'Projected. May be negative — a loss is reported, not clamped.' })
  marketerPrimaryNet!: string;
  @Field({ description: 'Projected. Floored at zero; the original profit is untouchable.' })
  marketerLiftNet!: string;
  @Field() companyLiftNet!: string;
  @Field() payout!: string;
  @Field({
    description:
      'Free-gift cost the marketer’s lift could not cover, absorbed by the company. Non-zero means someone gave away more than the up/cross-sell profit justified.',
  })
  giftOverflow!: string;

  @Field(() => String, { nullable: true }) feesTotal!: string | null;
  @Field({ description: 'True once money has actually moved in the ledger.' })
  isSettled!: boolean;
}

@ObjectType('OrderDetail')
export class OrderDetailModel {
  @Field(() => ID) id!: string;
  @Field() reference!: string;
  @Field(() => OrderTypeGql) type!: OrderTypeGql;
  @Field(() => OrderStatusGql) status!: OrderStatusGql;
  @Field() statusLabelKey!: string;
  @Field(() => Int) epoch!: number;
  @Field(() => Int) countryId!: number;
  @Field() currencyCode!: string;
  @Field(() => ID) merchantId!: string;
  @Field(() => ID, { nullable: true }) agentId!: string | null;
  @Field(() => Int, { nullable: true }) feeProfileId!: number | null;

  @Field() stockManaged!: boolean;
  @Field() financeManaged!: boolean;

  @Field() clientName!: string;
  @Field() clientPhone!: string;
  @Field(() => String, { nullable: true }) clientPhoneAlt!: string | null;
  @Field(() => String, { nullable: true }) clientEmail!: string | null;
  @Field(() => String, { nullable: true }) clientCity!: string | null;
  @Field(() => String, { nullable: true }) clientAddress!: string | null;

  @Field(() => Int) callAttempts!: number;
  @Field(() => Int) noAnswerStreak!: number;
  @Field(() => String, { nullable: true }) cancelReason!: string | null;

  @Field(() => [OrderItemModel]) items!: OrderItemModel[];
  @Field(() => [OrderContactModel]) contacts!: OrderContactModel[];
  @Field(() => [OrderFeeModel]) fees!: OrderFeeModel[];
  @Field(() => OrderMoneyModel) money!: OrderMoneyModel;

  /**
   * Capabilities, DERIVED SERVER-SIDE. The client renders the buttons it is
   * given and never re-implements the state machine — two copies of a
   * transition table drift, and the copy in the browser is the one that offers
   * an illegal move.
   */
  @Field(() => [OrderStatusGql]) nextStatuses!: OrderStatusGql[];
  @Field({ description: 'The products section is open only in pending/processing.' })
  itemsEditable!: boolean;
  @Field() canBackToPending!: boolean;

  @Field() createdAt!: Date;
  @Field(() => Date, { nullable: true }) confirmedAt!: Date | null;
  @Field(() => Date, { nullable: true }) stockAppliedAt!: Date | null;
  @Field(() => Date, { nullable: true }) financeSettledAt!: Date | null;
}

/** One line of the order timeline. Read straight off `activity_log`. */
@ObjectType('OrderActivity')
export class OrderActivityModel {
  @Field(() => ID) id!: string;
  @Field() occurredAt!: Date;
  @Field(() => ID, { nullable: true }) actorId!: string | null;
  @Field(() => String, { nullable: true }) actorLabel!: string | null;
  @Field() action!: string;
  @Field(() => String, { nullable: true }) summary!: string | null;
}

@ObjectType('CancelReason')
export class CancelReasonModel {
  @Field(() => Int) id!: number;
  @Field() content!: string;
}

@ObjectType('ProductOption')
export class ProductOptionModel {
  @Field(() => Int) productId!: number;
  @Field() title!: string;
  @Field() slug!: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Args / inputs
// ─────────────────────────────────────────────────────────────────────────────

@ArgsType()
export class OrderListArgs {
  @Field(() => OrderStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderStatusGql)
  status?: OrderStatusGql;

  @Field(() => OrderTypeGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderTypeGql)
  type?: OrderTypeGql;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  countryId?: number;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  agentId?: string;

  @Field({ nullable: true, description: 'Prefix match on the client phone.' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  after?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number;
}

@InputType()
export class TransitionOrderInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => OrderStatusGql) @IsEnum(OrderStatusGql) to!: OrderStatusGql;
  @Field(() => Int, {
    nullable: true,
    description: 'Required when moving to cancelled — ck_orders_cancel_reason.',
  })
  @IsOptional()
  @IsInt()
  cancelReasonId?: number;
}

@InputType()
export class LogContactInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => ContactChannelGql) @IsEnum(ContactChannelGql) channel!: ContactChannelGql;
  @Field(() => ContactResultGql) @IsEnum(ContactResultGql) result!: ContactResultGql;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

@InputType()
export class AddOrderItemInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field(() => ID) @IsNumberString() skuId!: string;
  @Field(() => OrderItemKindGql) @IsEnum(OrderItemKindGql) kind!: OrderItemKindGql;
  @Field(() => Int) @IsInt() @IsPositive() qty!: number;
  @Field({
    nullable: true,
    description:
      'Decimal string. Operator override of the tier default; rejected on primary and free-gift lines.',
  })
  @IsOptional()
  @IsNumberString()
  unitPrice?: string;
}

@InputType()
export class UpdateOrderItemInput {
  @Field(() => ID) @IsNumberString() itemId!: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  qty?: number;
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  unitPrice?: string;
}

@InputType()
export class SetPrimaryTotalInput {
  @Field(() => ID) @IsNumberString() orderId!: string;
  @Field({ description: 'Decimal string.' })
  @IsNumberString()
  total!: string;
}

/**
 * The wire shape of the Pricing dialog (035).
 *
 * ONE query fills the whole dialog and ONE mutation saves it. The dialog shows
 * two groups — drop-shipping and Services (wholesale) — and they are two
 * different tables on screen because they are two different businesses:
 *
 *   drop-shipping   Price is OUR COST (trader price, read-only, with the "?"
 *                   explaining that it already includes our percentage), and
 *                   Up-sell is an optional override of the auto-fill.
 *   Services        Price is THE MERCHANT'S OWN SELLING PRICE (editable,
 *                   optional, informational), and Up-sell is optional with NO
 *                   fallback — empty means he does not offer it.
 *
 * ▲ `floor` AND `autoFill` ARE SENT PER ROW, ALREADY RESOLVED. The client
 *   validates against the same numbers the server enforces, so the form refuses
 *   a bad price under the cursor instead of after a round-trip. The server still
 *   re-checks every one of them — this payload is a convenience, never the gate.
 *
 * ▲ THE FLOOR'S TWO HALVES ARE NOT IN THIS PAYLOAD. `merchantProfit` and
 *   `systemFee` are internal margin accounting; only their sum, as the one
 *   minimum an operator may not go under, ever leaves the backend. Same rule
 *   `country_fees` already follows for delivery + call-center.
 */

import { Field, ID, Int, ObjectType, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

// ▲ EVERY input field below carries a class-validator decorator ON PURPOSE.
// The global ValidationPipe runs `whitelist: true`, which STRIPS — and, with
// `forbidNonWhitelisted`, REJECTS — any property that has no validation
// decorator. A `@Field()` alone is invisible to it, so a DTO that is only
// GraphQL-decorated arrives as `{}` and the mutation 400s with "property X
// should not exist". Nested arrays additionally need `@ValidateNested({ each })`
// + `@Type(() => Child)` or class-transformer never instantiates the children.

@ObjectType()
export class PricingSkuRow {
  @Field(() => ID) skuId!: string;
  @Field() code!: string;
  /** "Red / XL", or null on a product with no varieties. */
  @Field({ nullable: true }) variety?: string;
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  /** For rendering the amounts — never a second copy of the currency itself. */
  @Field() currencySymbol!: string;

  /**
   * Drop-shipping: OUR COST, read-only, the tooltipped column.
   * Services: also the cost basis, but the merchant's own — shown for context
   * beside the selling price he sets.
   */
  @Field({ nullable: true }) traderPrice?: string;

  /** Services only. The merchant's intended selling price. NULL = not stated. */
  @Field({ nullable: true }) sellPrice?: string;

  /** NULL = auto (drop-shipping) or NOT OFFERED (Services). */
  @Field({ nullable: true }) upSellPrice?: string;

  /**
   * Giveaway flag (044). TRUE = an order line on this SKU is added as a
   * `free_gift` (priced 0, cost charged to the merchant). Lives on the SKU
   * itself, so it is independent per channel — the drop-shipping and Services
   * rows for one combination carry their own value.
   */
  @Field() isFreeGift!: boolean;

  /**
   * 116: 'selective' (hand-picked list, default) | 'opened' (every priced
   * same-country SKU of the same pool is offered beside this one).
   */
  @Field() crossSellMode!: string;

  /**
   * How many SKUs THIS SKU is currently cross-sold with (036). Cross-sell is a
   * SKU→SKU edge now, so the count is per source row, not per group — it is the
   * number on the row's "View N" button.
   */
  @Field(() => Int) crossSellCount!: number;

  /**
   * The minimum a stored price may be, for THIS row's cost and country:
   * `traderPrice + merchantProfit + systemFee`. NULL = the country has no
   * amounts configured, which the dialog reports rather than treating as "no
   * minimum".
   */
  @Field({ nullable: true }) minPrice?: string;
  /**
   * What an empty drop-shipping field resolves to: `traderPrice + autoUplift`.
   * NULL on Services (nothing falls back) and on an unconfigured country.
   */
  @Field({ nullable: true }) autoPrice?: string;

  /**
   * PRIMARY (drop-shipping) only (043). The floor a configured primary
   * `sellPrice` may not go below — `traderPrice + operation`
   * (`delivery + call-center`). NULL = the country has no `country_fees` row.
   */
  @Field({ nullable: true }) primaryMinPrice?: string;
  /**
   * PRIMARY only (043). What an empty "Selling price" resolves to on a primary
   * line: `margin_profiles.primary_margin` applied to the floor, rounded to
   * 1dp. NULL when the country has no `country_fees` row.
   */
  @Field({ nullable: true }) primaryAutoPrice?: string;
}

@ObjectType()
export class PricingGroup {
  /** `0` for the platform / drop-shipping group, else the merchant's id. */
  @Field(() => ID) merchantKey!: string;
  /** NULL on the drop-shipping group — that group is nobody's. */
  @Field({ nullable: true }) merchantLabel?: string;
  @Field() saleType!: string;
  @Field(() => [PricingSkuRow]) rows!: PricingSkuRow[];
}

@ObjectType()
export class ProductPricingModel {
  @Field(() => Int) productId!: number;
  @Field() title!: string;
  /**
   * The two groups, in order: drop-shipping first when the product carries it,
   * then one group per merchant holding wholesale stock. A product sold only
   * one way returns one group — the dialog renders what it is given rather than
   * deciding which halves to hide.
   */
  @Field(() => [PricingGroup]) groups!: PricingGroup[];
  /**
   * Countries among these rows with no configured amounts, by code. Non-empty
   * means drop-shipping auto-fill is DEAD for those rows and the dialog says so
   * — loudly, because the alternative is up-sells silently priced at cost.
   */
  @Field(() => [String]) unconfiguredCountries!: string[];
}

@InputType()
export class PricingRowInput {
  @Field(() => ID) @IsString() skuId!: string;
  /** `0` = the platform row. Must match the SKU's own owner. */
  @Field(() => ID) @IsString() merchantKey!: string;
  /**
   * Empty string and null mean the same thing — CLEAR IT. The dialog sends
   * whatever the field holds and does not have to decide which flavour of
   * "nothing" it is looking at. Format and floor are checked in the service,
   * against the SKU's own country — a `@Matches` here would only duplicate
   * half of that and drift from it.
   */
  @Field({ nullable: true }) @IsOptional() @IsString() sellPrice?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() upSellPrice?: string;
  /**
   * Giveaway flag (044) for this SKU. Sent on every row the dialog submits —
   * a plain boolean, not one of the "nothing means clear" money strings.
   */
  @Field() @IsBoolean() isFreeGift!: boolean;
  /** 116: 'selective' | 'opened'. Validated again in the service. */
  @Field() @IsIn(['selective', 'opened']) crossSellMode!: string;
}

@InputType()
export class SaveProductPricingInput {
  @Field(() => Int) @IsInt() @Min(1) productId!: number;
  @Field(() => [PricingRowInput])
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PricingRowInput)
  rows!: PricingRowInput[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Cross-sell window
// ─────────────────────────────────────────────────────────────────────────────

@ObjectType()
export class CrossSellCandidateSku {
  @Field(() => ID) skuId!: string;
  @Field() code!: string;
  @Field({ nullable: true }) variety?: string;
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  @Field() currencySymbol!: string;
  @Field({ nullable: true }) traderPrice?: string;
  /** The price this SKU sells at AS A CROSS-SELL. NULL = not selected. */
  @Field({ nullable: true }) crossSellPrice?: string;
  @Field({ nullable: true }) minPrice?: string;
  /** The default the window pre-fills when the SKU is first selected. */
  @Field({ nullable: true }) autoPrice?: string;
}

@ObjectType()
export class CrossSellCandidate {
  @Field(() => Int) productId!: number;
  @Field() title!: string;
  @Field({ nullable: true }) thumbnail?: string;
  /** True when a `sku_cross_sells` edge already links one of these SKUs. */
  @Field() selected!: boolean;
  @Field(() => [CrossSellCandidateSku]) skus!: CrossSellCandidateSku[];
}

@ObjectType()
export class CrossSellBoardModel {
  /** The SOURCE SKU (036) — a primary line's variant. Its country scopes the
   *  whole board; nothing from another country can appear. */
  @Field(() => ID) sourceSkuId!: string;
  @Field() sourceCode!: string;
  @Field() countryCode!: string;
  @Field(() => ID) merchantKey!: string;
  /**
   * TRUE on the drop-shipping board: a newly-ticked SKU's price is pre-filled
   * at `cost + autoUplift` (still editable down to the floor). Services fills
   * nothing — the merchant names every number.
   */
  @Field() autoFill!: boolean;
  @Field(() => [CrossSellCandidate]) candidates!: CrossSellCandidate[];
}

@InputType()
export class CrossSellTargetInput {
  @Field(() => ID) @IsString() skuId!: string;
  @Field() @IsString() price!: string;
}

@InputType()
export class SaveCrossSellInput {
  /** The SOURCE SKU whose cross-sell list this replaces (036). */
  @Field(() => ID) @IsString() sourceSkuId!: string;
  @Field(() => ID) @IsString() merchantKey!: string;
  /**
   * THE COMPLETE LIST, not a delta. Targets absent from it are unlinked, which
   * is what makes "click a selected card to deselect it" work without a second
   * mutation — and what makes the save idempotent under a double-click.
   */
  @Field(() => [CrossSellTargetInput])
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CrossSellTargetInput)
  targets!: CrossSellTargetInput[];

  /**
   * false = ADD-ONLY merge: the targets are linked/priced and nothing else is
   * touched (the "Add" pop-up only ever sees a capped/searched slice of the
   * catalogue, so it can never be trusted to describe the whole list).
   * true (default) = the list is complete, absent targets are unlinked ("View").
   */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() replace?: boolean;
}

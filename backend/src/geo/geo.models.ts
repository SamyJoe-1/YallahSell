import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

/**
 * Geography — the address pickers.
 *
 * Bilingual pairs cross the wire as TWO FIELDS, never as one pre-joined
 * "Riyadh | الرياض" string. The dashboard runs in both languages and the
 * picker renders the pair its own way (label in the active locale, the other as
 * a subtitle, and the search matches both); a server-side concat would decide
 * that for it and make the Arabic-only view impossible.
 */
@ObjectType('City')
export class CityModel {
  @Field(() => ID) id!: string;
  @Field(() => Int) countryId!: number;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}

/**
 * One row of the country picker — a market we operate in.
 *
 * Served from the same `countries` table as `DialCode`, but with no
 * `phoneCode` requirement: a market without a dial prefix is still a market
 * you can scope an integration or a landing page to. Bilingual pair, same
 * rule as the city/area picker.
 */
@ObjectType('Country')
export class CountryModel {
  @Field(() => Int) id!: number;
  /** ISO-3166 alpha-2, for the flag. */
  @Field() code!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
  @Field(() => String, { nullable: true }) flagSvg!: string | null;
}

@ObjectType('Area')
export class AreaModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) cityId!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}

/**
 * One row of the phone-code picker: a country we operate in, with its dial
 * prefix.
 *
 * Served from `countries` rather than a constant in the frontend, because a
 * hardcoded list of prefixes is a second source of truth that goes stale the
 * day a tenth country is added — and the failure mode is a customer's number
 * stored under the wrong country code.
 */
@ObjectType('DialCode')
export class DialCodeModel {
  @Field(() => Int) countryId!: number;
  /** ISO-3166 alpha-2, for the flag. */
  @Field() code!: string;
  /** Digits only, no '+'. The plus is punctuation, added at render time. */
  @Field() phoneCode!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
  @Field(() => String, { nullable: true }) flagSvg!: string | null;
}

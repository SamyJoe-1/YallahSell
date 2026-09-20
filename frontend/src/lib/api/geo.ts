import { gql } from "../graphql";

/**
 * Geography — the address pickers.
 *
 * Its own file rather than part of `orders.ts`, because the address is not an
 * order concept: warehouses, delivery companies, merchant profiles and the
 * customer directory all need the same two lists. One module means one cache
 * and one place where "which cities are active" is answered.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHED IN THE MODULE, ON PURPOSE
 * ─────────────────────────────────────────────────────────────────────────────
 * These lists change a handful of times a year and are requested every time a
 * client form opens. The server already serves them from Redis at the reference
 * tier (30 days); the in-memory map below stops the SECOND open of the same
 * form from making a network request at all.
 *
 * The map is keyed by parent id and holds the PROMISE, not the result — two
 * components mounting at once share one request instead of racing two.
 */

export interface Place {
  id: string;
  nameEn: string;
  nameAr: string;
}

export interface DialCode {
  countryId: number;
  /** ISO-3166 alpha-2. */
  code: string;
  /** Digits only. The '+' is added at render time. */
  phoneCode: string;
  nameEn: string;
  nameAr: string;
  flagSvg: string | null;
}

export interface CountryPick {
  id: number;
  /** ISO-3166 alpha-2. */
  code: string;
  nameEn: string;
  nameAr: string;
  flagSvg: string | null;
}

const cities = new Map<number, Promise<Place[]>>();
const areas = new Map<string, Promise<Place[]>>();
let dialCodes: Promise<DialCode[]> | null = null;
let countries: Promise<CountryPick[]> | null = null;
let allCountries: Promise<CountryPick[]> | null = null;

export function fetchCities(countryId: number): Promise<Place[]> {
  const hit = cities.get(countryId);
  if (hit) return hit;

  const p = gql<{ cities: Place[] }>(
    `query Cities($countryId: Int!) {
       cities(countryId: $countryId) { id nameEn nameAr }
     }`,
    { countryId },
    { auth: true },
  )
    .then((r) => r.cities)
    .catch((e: Error) => {
      // A failed lookup must not be cached — the next open would inherit the
      // failure forever and the picker would be permanently empty.
      cities.delete(countryId);
      throw e;
    });

  cities.set(countryId, p);
  return p;
}

export function fetchAreas(cityId: string): Promise<Place[]> {
  const hit = areas.get(cityId);
  if (hit) return hit;

  const p = gql<{ areas: Place[] }>(
    `query Areas($cityId: ID!) { areas(cityId: $cityId) { id nameEn nameAr } }`,
    { cityId },
    { auth: true },
  )
    .then((r) => r.areas)
    .catch((e: Error) => {
      areas.delete(cityId);
      throw e;
    });

  areas.set(cityId, p);
  return p;
}

export function fetchDialCodes(): Promise<DialCode[]> {
  if (dialCodes) return dialCodes;
  dialCodes = gql<{ dialCodes: DialCode[] }>(
    `query DialCodes {
       dialCodes { countryId code phoneCode nameEn nameAr flagSvg }
     }`,
    {},
    { auth: true },
  )
    .then((r) => r.dialCodes)
    .catch((e: Error) => {
      dialCodes = null;
      throw e;
    });
  return dialCodes;
}

/**
 * Every country we operate in — the market picker for forms that scope a
 * thing to a country (integrations, landing pages).
 *
 * NOT `fetchCountries` from `api/admin`: that hits `adminCountries`, which is
 * `@Permissions('countries.view')` — a staff grant. A merchant calling it
 * gets a 403 and an empty dropdown. This query is authenticated-only, the
 * same bar as `fetchCities`.
 */
export function fetchCountryPicks(): Promise<CountryPick[]> {
  if (countries) return countries;
  countries = gql<{ countries: CountryPick[] }>(
    `query Countries {
       countries { id code nameEn nameAr flagSvg }
     }`,
    {},
    { auth: true },
  )
    .then((r) => r.countries)
    .catch((e: Error) => {
      countries = null;
      throw e;
    });
  return countries;
}

/**
 * Every country that exists, active market or not — for pickers that have
 * nothing to do with which markets we currently ship to (e.g. a merchant's
 * bank account country). `fetchCountryPicks` above is deliberately scoped to
 * active markets and is the wrong source for this.
 */
export function fetchAllCountryPicks(): Promise<CountryPick[]> {
  if (allCountries) return allCountries;
  allCountries = gql<{ allCountries: CountryPick[] }>(
    `query AllCountries {
       allCountries { id code nameEn nameAr flagSvg }
     }`,
    {},
    { auth: true },
  )
    .then((r) => r.allCountries)
    .catch((e: Error) => {
      allCountries = null;
      throw e;
    });
  return allCountries;
}

/**
 * "Riyadh | الرياض" — both names, always, in one label.
 *
 * The dashboard runs in both languages and agents read whichever they know; a
 * picker showing only the active locale makes half the team search for a city
 * spelled in a script they are not reading. Identical names collapse to one.
 */
export function placeLabel(p: Place): string {
  return p.nameAr && p.nameAr !== p.nameEn ? `${p.nameEn} | ${p.nameAr}` : p.nameEn;
}

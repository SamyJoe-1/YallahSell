import { Args, ID, Int, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { GeoService } from './geo.service';
import { AreaModel, CityModel, CountryModel, DialCodeModel } from './geo.models';

/**
 * Geography.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * AUTHENTICATED, BUT NOT PERMISSION-GATED
 * ─────────────────────────────────────────────────────────────────────────────
 * A city list is not sensitive — it is the same list a delivery company prints
 * on its website. What it must NOT be is anonymous: an open endpoint returning
 * every city and area we serve is a free map of the operation's footprint for
 * anyone who curls it, and it is 5k rows an unauthenticated client could ask
 * for in a loop.
 *
 * So: signed-in callers only, no `@Permissions`. Gating it behind
 * `orders.view` would break the form for any future section that needs an
 * address — profile, warehouses, delivery companies — and each would then add
 * its own duplicate resolver.
 */
@Resolver()
@UseGuards(GqlAuthGuard)
export class GeoResolver {
  constructor(private readonly geo: GeoService) {}

  @Query(() => [CountryModel], {
    description:
      'Every country we operate in — the market picker for any dashboard ' +
      'form (integrations, landing pages). Authenticated, not permission-' +
      'gated: same class of reference data as the city list. Cached 30 days.',
  })
  async countries(): Promise<CountryModel[]> {
    const rows = await this.geo.countries();
    return rows.map((c) => ({
      id: c.id,
      code: c.code,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      flagSvg: c.flagSvg ?? null,
    }));
  }

  @Query(() => [CountryModel], {
    description:
      'Every country that exists, active market or not — for pickers that ' +
      'are not scoped to where we currently ship (e.g. bank account ' +
      'country). Authenticated, not permission-gated. Cached 30 days.',
  })
  async allCountries(): Promise<CountryModel[]> {
    const rows = await this.geo.allCountries();
    return rows.map((c) => ({
      id: c.id,
      code: c.code,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      flagSvg: c.flagSvg ?? null,
    }));
  }

  @Query(() => [CityModel], {
    description:
      'Cities of one country, for the address picker. Reference tier — cached 30 days.',
  })
  async cities(
    @Args('countryId', { type: () => Int }) countryId: number,
  ): Promise<CityModel[]> {
    const rows = await this.geo.cities(countryId);
    return rows.map((c) => ({
      id: c.id.toString(),
      countryId: c.countryId,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
    }));
  }

  @Query(() => [AreaModel], {
    description:
      'Areas of one city. Requested only after a city is chosen — there is deliberately no "all areas" query.',
  })
  async areas(
    @Args('cityId', { type: () => ID }) cityId: string,
  ): Promise<AreaModel[]> {
    const rows = await this.geo.areas(BigInt(cityId));
    return rows.map((a) => ({
      id: a.id.toString(),
      cityId: a.cityId.toString(),
      nameEn: a.nameEn,
      nameAr: a.nameAr,
    }));
  }

  @Query(() => [DialCodeModel], {
    description:
      'Countries we operate in, with their dial prefix. The phone field’s country picker.',
  })
  async dialCodes(): Promise<DialCodeModel[]> {
    const rows = await this.geo.dialCodes();
    return rows.map((c) => ({
      countryId: c.id,
      code: c.code,
      phoneCode: c.phoneCode!,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      flagSvg: c.flagSvg ?? null,
    }));
  }
}

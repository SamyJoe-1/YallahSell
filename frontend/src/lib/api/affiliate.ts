import { gql } from "../graphql";

export interface AffiliateRate {
  countryId: number;
  countryCode: string;
  countryName: string;
  currencyCode: string;
  /** Per delivered order, in `currencyCode`. null = not paid. */
  amount: string | null;
  /** Per up-sell unit. null = not paid. */
  upsellAmount: string | null;
  /** Per cross-sell unit. null = not paid. */
  crossAmount: string | null;
}

export interface AffiliateRateInput {
  countryId: number;
  amount: string | null;
  upsellAmount: string | null;
  crossAmount: string | null;
}

export interface AffiliateProfile {
  userId: string;
  code: string | null;
  referredCount: number;
  rates: AffiliateRate[];
}

export async function fetchAffiliateProfile(
  userId: string,
): Promise<AffiliateProfile> {
  const res = await gql<{ affiliateProfile: AffiliateProfile }>(
    `query AffiliateProfile($userId: ID!) {
       affiliateProfile(userId: $userId) {
         userId code referredCount
         rates { countryId countryCode countryName currencyCode amount upsellAmount crossAmount }
       }
     }`,
    { userId },
    { auth: true },
  );
  return res.affiliateProfile;
}

export async function generateAffiliateCode(
  userId: string,
  code: string,
): Promise<string> {
  const res = await gql<{ affiliateGenerateCode: string }>(
    `mutation AffiliateGenerateCode($userId: ID!, $code: String!) {
       affiliateGenerateCode(userId: $userId, code: $code)
     }`,
    { userId, code },
    { auth: true },
  );
  return res.affiliateGenerateCode;
}

export async function saveAffiliateRates(
  userId: string,
  rates: AffiliateRateInput[],
): Promise<number> {
  const res = await gql<{ affiliateSetRates: number }>(
    `mutation AffiliateSetRates($input: AffiliateSetRatesInput!) {
       affiliateSetRates(input: $input)
     }`,
    { input: { userId, rates } },
    { auth: true },
  );
  return res.affiliateSetRates;
}

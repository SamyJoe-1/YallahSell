import { Injectable } from '@nestjs/common';
import { AuthzService } from '../authz/authz.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';

/** What a hidden phone, email or buying price looks like. The API sends this, not the page. */
export const HIDDEN = '******';

/** What this person may read. Part of every cache key of the section. */
export interface PurchaseCaps {
  /** Supplier phone, email and bank details, inside any text too. */
  contact: boolean;
  /** Buying prices and the margin, and every number that gives them away: VAT, delivery fees, what is owed and paid. */
  costs: boolean;
  /** What was paid and what is still owed. */
  payments: boolean;
  /** Merchant usernames (the platform-wide `users.viewPii` rule). */
  pii: boolean;
}

@Injectable()
export class PurchaseAccess {
  constructor(
    private readonly authz: AuthzService,
    private readonly db: CatalogPrismaService,
  ) {}

  async caps(userId: bigint): Promise<PurchaseCaps> {
    const p = await this.authz.getEffectivePermissions(userId);
    return {
      contact: p.has('purchases.suppliers.contact'),
      costs: p.has('purchases.costs.view'),
      payments: p.has('purchases.payments.view'),
      pii: p.has('users.viewPii'),
    };
  }

  has(userId: bigint, key: string): Promise<boolean> {
    return this.authz.hasAll(userId, [key]);
  }

  /** Staff names for "by whom" cells: id -> "First Last", or the username. */
  async names(ids: ReadonlyArray<bigint | null>): Promise<Map<bigint, string>> {
    const unique = [...new Set(ids.filter((i): i is bigint => i !== null))];
    if (unique.length === 0) return new Map();
    const users = await this.db.users.findMany({
      where: { id: { in: unique } },
      select: { id: true, first_name: true, last_name: true, username: true },
    });
    return new Map(
      users.map((u) => [
        u.id,
        [u.first_name, u.last_name].filter(Boolean).join(' ').trim() ||
          (u.username ?? `#${u.id}`),
      ]),
    );
  }
}

export const maskContact = (
  v: string | null,
  caps: PurchaseCaps,
): string | null => (v && !caps.contact ? HIDDEN : v);

/** A buying price, the margin, or a number that tells them. */
export const maskCost = <T extends string | null>(
  v: T,
  caps: PurchaseCaps,
): T | string => (v === null || caps.costs ? v : HIDDEN);

/** `#783 username` -> `#783` for someone who may not read merchant names. */
export const maskOwner = (
  v: string | null,
  caps: PurchaseCaps,
): string | null => (v && !caps.pii ? v.split(' ')[0] : v);

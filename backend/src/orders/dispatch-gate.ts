import { Injectable } from '@nestjs/common';

/** Who asked for the WFD → DIP move. Recorded per attempt. */
export type DispatchSource = 'manual' | 'bulk' | 'auto';

/**
 * A carrier that must accept the parcel BEFORE an order may leave WFD.
 *
 * The orders module cannot import the carrier module (the carrier already
 * imports orders), so the dependency is inverted: the carrier registers itself
 * here at startup and `OrderMutationsService.transition` asks. With nothing
 * registered, or the gate inactive, the order pipeline behaves exactly as it
 * always did.
 */
export interface DispatchGate {
  /** The master switch. Inactive = WFD → DIP is a plain status move. */
  isActive(): Promise<boolean>;

  /**
   * Batch pre-flight for a bulk move: ensures a parcel for every order in one
   * pass (so stock is balanced across the batch). Returns a refusal message per
   * order id that must NOT move. Failures are already recorded as attempts.
   */
  prepare(
    orderIds: bigint[],
    actorId: bigint,
    source: DispatchSource,
  ): Promise<Map<string, string>>;

  /**
   * Ensure the parcel exists for this one order. Resolves `involved: false`
   * when the carrier does not handle it (wrong status / outside its scope);
   * throws an AppException carrying the user-facing reason when it refuses.
   */
  before(
    orderId: bigint,
    actorId: bigint,
    source: DispatchSource,
  ): Promise<{ involved: boolean }>;

  /** Log the outcome of a move that went through `before`. Never throws. */
  record(
    orderId: bigint,
    actorId: bigint,
    source: DispatchSource,
    ok: boolean,
    message: string | null,
  ): Promise<void>;
}

@Injectable()
export class DispatchGateRegistry {
  private gate: DispatchGate | null = null;

  register(gate: DispatchGate): void {
    this.gate = gate;
  }

  /** The gate if one is registered AND armed, else null. */
  async active(): Promise<DispatchGate | null> {
    if (!this.gate) return null;
    try {
      return (await this.gate.isActive()) ? this.gate : null;
    } catch {
      // Settings unreadable: behave as a plain pipeline rather than block orders.
      return null;
    }
  }
}

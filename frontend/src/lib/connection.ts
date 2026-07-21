/**
 * Backend reachability, tracked in one place.
 *
 * THE PROBLEM THIS SOLVES
 * -----------------------
 * When the API is down, a dashboard page does not fail once. The shell asks
 * for the user, the navbar asks for notifications, the page asks for its rows,
 * a poller asks for the runtime config — and every one of them fails within
 * the same few hundred milliseconds. Handling that per-call produces four
 * error panels and four toasts for a single fact: "the server is unreachable."
 * That reads as a catastrophically broken application. It is one outage.
 *
 * So transport-level failure is a piece of APPLICATION STATE, not a per-call
 * event: `lib/graphql.ts` reports every request outcome here, this module
 * decides whether the backend is up or down, and exactly one banner reflects
 * it. Individual islands then render "unavailable" quietly instead of each
 * screaming about it.
 *
 * WHY A CONSECUTIVE-FAILURE THRESHOLD
 * -----------------------------------
 * One failed request is not an outage — it is a flaky network, a request that
 * raced a deploy, a laptop waking from sleep. Flipping to "backend down" on
 * the first failure means every user with a spotty connection sees a scary
 * banner constantly and learns to ignore it. Two consecutive transport
 * failures with no success in between is a much better signal, and one
 * success anywhere clears it instantly.
 */

export type ConnectionState = "up" | "down";

type Listener = (state: ConnectionState) => void;

const FAILURES_BEFORE_DOWN = 2;

let state: ConnectionState = "up";
let consecutiveFailures = 0;
let downSince = 0;
const listeners = new Set<Listener>();

function emit(next: ConnectionState): void {
  if (next === state) return;
  state = next;
  downSince = next === "down" ? Date.now() : 0;
  for (const listener of listeners) listener(state);
}

export const connection = {
  /** A request completed and the server answered (even with a GraphQL error). */
  reportReachable(): void {
    consecutiveFailures = 0;
    emit("up");
  },

  /** A request never reached the server (DNS, refused, timeout, CORS, offline). */
  reportUnreachable(): void {
    consecutiveFailures++;
    if (consecutiveFailures >= FAILURES_BEFORE_DOWN) emit("down");
  },

  get state(): ConnectionState {
    return state;
  },

  get downSince(): number {
    return downSince;
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener(state);
    return () => listeners.delete(listener);
  },
};

/**
 * Thrown when the request never reached the API. Distinct from GraphQLError on
 * purpose: "the server said no" and "there was no server" need different UI —
 * the first is a message, the second is a retry loop.
 */
export class NetworkError extends Error {
  readonly code = "NETWORK";
  constructor(message = "Unable to reach the server") {
    super(message);
    this.name = "NetworkError";
  }
}

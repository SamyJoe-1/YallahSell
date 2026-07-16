/**
 * Process-local snapshot of the super-admin managed platform flags.
 *
 * Why a mutable singleton: `formatError` and Apollo plugins are configured at
 * bootstrap (outside Nest's DI), so they can't inject SettingsService. The
 * SettingsService owns this object — it hydrates it on boot, updates it on
 * every mutation, and re-polls the DB so multiple instances converge.
 * Reads are O(1) in-memory: zero cost on the hot path.
 */
export interface RuntimeFlags {
  /** Full error detail (message/stack/path) returned to clients on failures. */
  debugMode: boolean;
  /** Performance & status telemetry surfaced to the browser console. */
  diagnosticsMode: boolean;
  /** Persist per-request performance records (operations, queries, page loads) to JSONL files. */
  perfLogMode: boolean;
}

export const runtimeFlags: RuntimeFlags = {
  debugMode: false,
  diagnosticsMode: false,
  perfLogMode: false,
};

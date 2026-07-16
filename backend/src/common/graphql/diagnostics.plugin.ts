import type { ApolloServerPlugin } from '@apollo/server';
import { runtimeFlags } from '../runtime-flags';

/**
 * When Diagnostics Mode is ON, attach per-request server timing to the GraphQL
 * response extensions so the frontend console can print it:
 *   extensions.diagnostics = { operation, serverMs }
 * When OFF this is a single boolean check per request — zero overhead.
 */
export const diagnosticsPlugin: ApolloServerPlugin = {
  async requestDidStart() {
    const startedAt = process.hrtime.bigint();
    return {
      async willSendResponse({ request, response }) {
        if (!runtimeFlags.diagnosticsMode) return;
        if (response.body.kind !== 'single') return;
        const serverMs =
          Number(process.hrtime.bigint() - startedAt) / 1_000_000;
        response.body.singleResult.extensions = {
          ...response.body.singleResult.extensions,
          diagnostics: {
            operation: request.operationName ?? 'anonymous',
            serverMs: Math.round(serverMs * 10) / 10,
          },
        };
      },
    };
  },
};

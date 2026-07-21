import type { ApolloServerPlugin } from '@apollo/server';
import type { Request } from 'express';
import { logContext } from '../../logging/log-context';
import { logStats } from '../../logging/log-stats';
import { resolveSection } from '../../logging/log-sections';

interface GqlContext {
  req?: Request & { user?: { id?: bigint } };
}

/**
 * Two jobs, both on every request:
 *
 * 1. Enrich the correlation context with the operation name as soon as Apollo
 *    has parsed the document, so anything logged deeper in the call stack is
 *    routed to the right section without every service having to say which
 *    section it is in.
 *
 * 2. Record the operation's OUTCOME (ok/err) in the failure-rate counters.
 *    This is the denominator: without counting the successes, "42 errors" is
 *    a number with no meaning. Cost is one in-memory Map increment — the
 *    counters batch to Redis on a timer (logging/log-stats.ts).
 *
 * Deliberately unconditional: unlike perf logging, health percentages are not
 * a debugging luxury you switch on after the incident starts.
 */
export const loggingPlugin: ApolloServerPlugin<GqlContext> = {
  async requestDidStart() {
    return {
      async didResolveOperation({ operationName, contextValue }) {
        const op = operationName ?? undefined;
        const userId = contextValue.req?.user?.id?.toString();
        logContext.set({
          op,
          section: resolveSection({ op, route: logContext.get()?.route }),
          userId,
        });
      },

      async willSendResponse({ request, response, contextValue }) {
        const ctx = logContext.get();
        const op = ctx?.op ?? request.operationName ?? 'anonymous';
        // Telemetry about telemetry inflates its own denominator.
        if (op === 'RecordPageView' || op === 'RecordClientError') return;

        const failed =
          response.body.kind === 'single' &&
          (response.body.singleResult.errors?.length ?? 0) > 0;

        logStats.record({
          section: ctx?.section,
          op,
          route: ctx?.route,
          ok: !failed,
          // userId is intentionally NOT a counter dimension: unbounded
          // cardinality, and "which user" is a log question, not a rate one.
        });
        void contextValue;
      },
    };
  },
};

import type { ApolloServerPlugin } from '@apollo/server';
import type { Request } from 'express';
import { runtimeFlags } from '../runtime-flags';
import { perfContext, perfLog } from '../../perf/perf-log';

interface GqlContext {
  req?: Request & { user?: { id?: bigint } };
}

/** Header values are attacker-controlled — bound + sanitize before storing. */
function headerString(
  req: Request | undefined,
  name: string,
  max: number,
): string | undefined {
  const raw = req?.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return undefined;
  return value.slice(0, max);
}

/**
 * When perf_log_mode is ON, persist one JSONL record per GraphQL operation:
 * operation name, total server time, every SQL query it ran (placeholders
 * only, never parameter values) with per-query timing, plus the page route and
 * navigation id the frontend attached (x-cs-page / x-cs-nav) so records
 * correlate to "user was on page X". When OFF: one boolean check, zero cost.
 */
export const perfPlugin: ApolloServerPlugin<GqlContext> = {
  async requestDidStart() {
    const startedAt = process.hrtime.bigint();
    let operationName: string | undefined;
    return {
      async didResolveOperation({ operationName: resolved }) {
        operationName = resolved ?? undefined;
      },
      async willSendResponse({ request, response, contextValue }) {
        if (!runtimeFlags.perfLogMode) return;
        // Never log the perf ingest mutation itself — telemetry about
        // telemetry would double the log volume for zero insight.
        const op = operationName ?? request.operationName ?? 'anonymous';
        if (op === 'RecordPageView') return;

        const serverMs =
          Number(process.hrtime.bigint() - startedAt) / 1_000_000;
        const queries = perfContext.takeQueries();

        let errorCode: string | undefined;
        let traceId: string | undefined;
        if (
          response.body.kind === 'single' &&
          response.body.singleResult.errors?.length
        ) {
          const ext = response.body.singleResult.errors[0].extensions;
          errorCode = typeof ext?.code === 'string' ? ext.code : undefined;
          traceId = typeof ext?.traceId === 'string' ? ext.traceId : undefined;
        }

        const req = contextValue.req;
        perfLog.write({
          t: new Date().toISOString(),
          type: 'operation',
          navId: headerString(req, 'x-cs-nav', 64),
          page: headerString(req, 'x-cs-page', 512),
          op,
          serverMs: Math.round(serverMs * 10) / 10,
          queryMs:
            Math.round(queries.reduce((sum, q) => sum + q.ms, 0) * 10) / 10,
          queries,
          errorCode,
          traceId,
          userId: req?.user?.id?.toString(),
        });
      },
    };
  },
};

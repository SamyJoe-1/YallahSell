import { GraphQLError } from 'graphql';
import type { ASTVisitor, ValidationContext } from 'graphql';
import { ErrorCode } from '../errors/error-codes';

/**
 * Amplification / DoS guards for the GraphQL surface.
 *
 * The GraphQL endpoint is reachable UNAUTHENTICATED (login, register, the
 * client-error ingest all live on it), and a single request can fan out into
 * arbitrarily much server work through two levers:
 *
 *   · nesting depth  — `a{b{c{…}}}` recursing through relations, and
 *   · field/alias count — `x0:me x1:me … x9999:me` in one document.
 *
 * A body-size limit does not stop either: a few kB of aliases is thousands of
 * resolver executions. These two validation rules run BEFORE execution and
 * reject the document outright, so the cost is parsing, not resolving. They are
 * defence-in-depth beside the per-IP request throttling that belongs at the edge
 * (CLAUDE.md §6) — bounds on the shape of one request, not its rate.
 *
 * Limits are deliberately generous: real dashboard queries are tens of fields a
 * few levels deep, and the full GraphQL introspection query (dev only) is ~13
 * levels deep, so the depth ceiling clears it. Anything near these numbers is
 * not an honest client.
 */
export const MAX_QUERY_DEPTH = 15;
export const MAX_QUERY_NODES = 1500;

/** Reject any operation whose field nesting exceeds `maxDepth`. */
export function depthLimitRule(maxDepth = MAX_QUERY_DEPTH) {
  return (context: ValidationContext): ASTVisitor => {
    let depth = 0;
    let reported = false;
    return {
      Field: {
        enter() {
          depth++;
          if (depth > maxDepth && !reported) {
            reported = true;
            context.reportError(
              new GraphQLError(
                `Query is too deeply nested (max depth ${maxDepth}).`,
                { extensions: { code: ErrorCode.VALIDATION_ERROR } },
              ),
            );
          }
        },
        leave() {
          depth--;
        },
      },
    };
  };
}

/**
 * Reject any document with more than `maxNodes` field selections in total —
 * the alias-amplification ceiling. Counts fields as WRITTEN (each alias counts),
 * which is exactly the lever an attacker pulls.
 */
export function nodeLimitRule(maxNodes = MAX_QUERY_NODES) {
  return (context: ValidationContext): ASTVisitor => {
    let count = 0;
    let reported = false;
    return {
      Field() {
        count++;
        if (count > maxNodes && !reported) {
          reported = true;
          context.reportError(
            new GraphQLError(
              `Query requests too many fields (max ${maxNodes}).`,
              { extensions: { code: ErrorCode.VALIDATION_ERROR } },
            ),
          );
        }
      },
    };
  };
}

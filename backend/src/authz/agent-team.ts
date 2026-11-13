import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * THE AGENT TEAM — the one definition of "an account the Agents page may touch".
 *
 * An account is in the team iff it holds at least one of these roles AND holds
 * NO role outside this set. The second half is the security-critical one: a
 * person who is a Supervisor AND an Admin must not become reachable from a
 * Supervisor's token just because one of their roles is on the list. Keyed on
 * role KEYS (stable across re-seeds), never ids.
 *
 * Shared by the Agents page (list / create / edit / disable) and by the
 * Insights + Agent-performance resolvers (a supervisor opening one agent's
 * report) so the two can never disagree about who is "in scope".
 */
export const AGENT_TEAM_ROLE_KEYS = ['supervisor', 'agent', 'super-agent'] as const;

/** The role a NEW account created from the Agents page always gets. */
export const AGENT_DEFAULT_ROLE_KEY = 'agent';

/** Prisma filter: live users whose roles are non-empty and all inside the team set. */
export function agentTeamWhere(): Prisma.UserWhereInput {
  const keys = [...AGENT_TEAM_ROLE_KEYS];
  return {
    deletedAt: null,
    roles: {
      some: { role: { key: { in: keys } } },
      none: { role: { key: { notIn: keys } } },
    },
  };
}

/** True iff `userId` is a live member of the agent team. */
export async function isAgentTeamMember(
  prisma: Pick<PrismaService, 'user'>,
  userId: bigint,
): Promise<boolean> {
  const row = await prisma.user.findFirst({
    where: { id: userId, ...agentTeamWhere() },
    select: { id: true },
  });
  return row !== null;
}

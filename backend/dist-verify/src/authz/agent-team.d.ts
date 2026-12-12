import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
export declare const AGENT_TEAM_ROLE_KEYS: readonly ["supervisor", "agent", "super-agent"];
export declare const AGENT_DEFAULT_ROLE_KEY = "agent";
export declare function agentTeamWhere(): Prisma.UserWhereInput;
export declare function isAgentTeamMember(prisma: Pick<PrismaService, 'user'>, userId: bigint): Promise<boolean>;

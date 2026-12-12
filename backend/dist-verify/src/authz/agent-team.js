"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AGENT_DEFAULT_ROLE_KEY = exports.AGENT_TEAM_ROLE_KEYS = void 0;
exports.agentTeamWhere = agentTeamWhere;
exports.isAgentTeamMember = isAgentTeamMember;
exports.AGENT_TEAM_ROLE_KEYS = ['supervisor', 'agent', 'super-agent'];
exports.AGENT_DEFAULT_ROLE_KEY = 'agent';
function agentTeamWhere() {
    const keys = [...exports.AGENT_TEAM_ROLE_KEYS];
    return {
        deletedAt: null,
        roles: {
            some: { role: { key: { in: keys } } },
            none: { role: { key: { notIn: keys } } },
        },
    };
}
async function isAgentTeamMember(prisma, userId) {
    const row = await prisma.user.findFirst({
        where: { id: userId, ...agentTeamWhere() },
        select: { id: true },
    });
    return row !== null;
}
//# sourceMappingURL=agent-team.js.map
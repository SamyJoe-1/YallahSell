import type { AuthContextUser } from '../auth/auth.types';
import { AdminAgentsService } from './admin.agents.service';
import { AdminAgentPageModel, AdminAgentRowModel, AdminAgentsArgs, CreateAgentInput, SetAgentPasswordInput, UpdateAgentInput } from './admin.agents.dto';
export declare class AdminAgentsResolver {
    private readonly agents;
    constructor(agents: AdminAgentsService);
    adminAgents(args: AdminAgentsArgs, me: AuthContextUser): Promise<AdminAgentPageModel>;
    adminAgent(id: string, me: AuthContextUser): Promise<AdminAgentRowModel>;
    adminCreateAgent(input: CreateAgentInput, me: AuthContextUser): Promise<string>;
    adminUpdateAgent(input: UpdateAgentInput, me: AuthContextUser): Promise<string>;
    adminSetAgentPassword(input: SetAgentPasswordInput, me: AuthContextUser): Promise<boolean>;
    adminSetAgentActive(id: string, active: boolean, me: AuthContextUser): Promise<boolean>;
    private parseId;
}

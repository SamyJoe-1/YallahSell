import type { AuthContextUser } from '../auth/auth.types';
import { ClientGroupsService } from './client-groups.service';
import { ClientGroupListArgs, ClientGroupPageModel, ClientGroupRefModel, SaveClientGroupInput, SetClientGroupsInput } from './client-groups.models';
export declare class ClientGroupsResolver {
    private readonly service;
    constructor(service: ClientGroupsService);
    clientGroups(args: ClientGroupListArgs): Promise<ClientGroupPageModel>;
    clientGroupOptions(): Promise<ClientGroupRefModel[]>;
    createClientGroup(input: SaveClientGroupInput, me: AuthContextUser): Promise<ClientGroupRefModel>;
    renameClientGroup(id: number, input: SaveClientGroupInput, me: AuthContextUser): Promise<ClientGroupRefModel>;
    deleteClientGroup(id: number, me: AuthContextUser): Promise<boolean>;
    setClientGroups(input: SetClientGroupsInput, me: AuthContextUser): Promise<number>;
    setClientGroupAgents(groupId: number, agentIds: string[], me: AuthContextUser): Promise<boolean>;
}

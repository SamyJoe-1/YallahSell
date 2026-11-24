import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { ClientGroupsService } from './client-groups.service';
import {
  ClientGroupListArgs,
  ClientGroupPageModel,
  ClientGroupRefModel,
  SaveClientGroupInput,
  SetClientGroupsInput,
} from './client-groups.models';

/**
 * Client groups. Every operation needs `clients.groups` (staff) — the Groups page,
 * Set / Remove Group and agent assignment are all management. An AGENT never calls
 * these: his view of his groups goes through `clients` (ClientsService).
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ClientGroupsResolver {
  constructor(private readonly service: ClientGroupsService) {}

  @Query(() => ClientGroupPageModel)
  @Permissions('clients.groups')
  clientGroups(@Args() args: ClientGroupListArgs): Promise<ClientGroupPageModel> {
    return this.service.list(args);
  }

  @Query(() => [ClientGroupRefModel], { description: 'Every group, for the Set / Remove Group pop-up.' })
  @Permissions('clients.groups')
  clientGroupOptions(): Promise<ClientGroupRefModel[]> {
    return this.service.options();
  }

  @Mutation(() => ClientGroupRefModel)
  @Permissions('clients.groups')
  createClientGroup(
    @Args('input') input: SaveClientGroupInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientGroupRefModel> {
    return this.service.create(input.name, me.id);
  }

  @Mutation(() => ClientGroupRefModel)
  @Permissions('clients.groups')
  renameClientGroup(
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: SaveClientGroupInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientGroupRefModel> {
    return this.service.rename(id, input.name, me.id);
  }

  @Mutation(() => Boolean, { description: 'Delete a group = unset it from every client it is linked to.' })
  @Permissions('clients.groups')
  async deleteClientGroup(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.service.remove(id, me.id);
    return true;
  }

  @Mutation(() => Int, { description: 'Set (add) or Remove groups on clients. Returns rows changed.' })
  @Permissions('clients.groups')
  setClientGroups(
    @Args('input') input: SetClientGroupsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.service.setForClients(
      input.clientIds.map((i) => BigInt(i)),
      input.groupIds,
      input.mode,
      me.id,
    );
  }

  @Mutation(() => Boolean, { description: 'Replace the agents a group is assigned to.' })
  @Permissions('clients.groups')
  async setClientGroupAgents(
    @Args('groupId', { type: () => Int }) groupId: number,
    @Args('agentIds', { type: () => [ID] }) agentIds: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    if (agentIds.length > 100 || agentIds.some((a) => !/^\d+$/.test(a))) {
      throw AppException.validation('Invalid agents');
    }
    await this.service.setAgents(groupId, agentIds.map((a) => BigInt(a)), me.id);
    return true;
  }
}

import { ArgsType, Field, ID, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageInfoModel } from '../admin/admin.models';

@ArgsType()
export class ClientGroupListArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(100_000)
  page: number = 1;

  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

/** A group reference: all a Clients row needs to draw the chip. */
@ObjectType('ClientGroupRef')
export class ClientGroupRefModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
}

@ObjectType('ClientGroupAgent')
export class ClientGroupAgentModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
}

/** One row of the Groups page: the group, its clients count and their summed numbers. */
@ObjectType('ClientGroupRow')
export class ClientGroupRowModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field() createdAt!: Date;
  @Field(() => Int) clients!: number;
  @Field(() => Int) total!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) cancelled!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) returned!: number;
  @Field(() => Int) active!: number;
  /** One currency across the group → that currency; several → USD. */
  @Field() cod!: string;
  @Field() sales!: string;
  /** Symbol of the currency `cod` / `sales` are in (`$` when the group mixes currencies). */
  @Field() currencySymbol!: string;
  @Field(() => [ClientGroupAgentModel]) agents!: ClientGroupAgentModel[];
}

@ObjectType('ClientGroupPage')
export class ClientGroupPageModel {
  @Field(() => [ClientGroupRowModel]) rows!: ClientGroupRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@InputType()
export class SaveClientGroupInput {
  @Field()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
}

export enum ClientGroupMode {
  add = 'add',
  remove = 'remove',
}
registerEnumType(ClientGroupMode, { name: 'ClientGroupMode' });

@InputType()
export class SetClientGroupsInput {
  @Field(() => [ID])
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsNumberString({ no_symbols: true }, { each: true })
  clientIds!: string[];

  @Field(() => [Int])
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(1, { each: true })
  groupIds!: number[];

  @Field(() => ClientGroupMode)
  @IsEnum(ClientGroupMode)
  mode!: ClientGroupMode;
}

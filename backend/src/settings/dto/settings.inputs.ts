import { Field, InputType } from '@nestjs/graphql';
import { IsBoolean, IsIn } from 'class-validator';
import { SETTING_KEYS, type SettingKey } from '../settings.keys';

@InputType()
export class UpdateAppSettingInput {
  @Field()
  @IsIn(SETTING_KEYS as unknown as string[], {
    message: 'Unknown setting key',
  })
  key!: SettingKey;

  @Field()
  @IsBoolean()
  value!: boolean;
}

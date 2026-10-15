import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { SettingsResolver } from './settings.resolver';
import { SettingsService } from './settings.service';
import { InHouseMerchantsService } from './in-house-merchants.service';

@Module({
  imports: [AuthModule, AuthzModule],
  providers: [SettingsService, InHouseMerchantsService, SettingsResolver],
  exports: [SettingsService, InHouseMerchantsService],
})
export class SettingsModule {}

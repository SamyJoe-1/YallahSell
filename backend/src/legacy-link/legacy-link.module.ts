import { Module } from '@nestjs/common';
import { LegacyLinkService } from './legacy-link.service';
import { LegacyLinkController } from './legacy-link.controller';

@Module({
  controllers: [LegacyLinkController],
  providers: [LegacyLinkService],
  exports: [LegacyLinkService],
})
export class LegacyLinkModule {}

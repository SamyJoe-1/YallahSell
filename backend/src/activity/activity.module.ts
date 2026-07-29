import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CacheModule } from '../cache/cache.module';
import { ActivityService } from './activity.service';
import { ActivityConsumerService } from './activity.consumer';

/**
 * @Global on purpose.
 *
 * Every section that mutates anything emits activity, so the alternative is
 * importing this module into every feature module forever — and the one that
 * forgets is a section with no audit trail, which is invisible until someone
 * needs the history that was never recorded. A global provider makes "emit an
 * activity event" always available and never a reason to skip it.
 */
@Global()
@Module({
  imports: [PrismaModule, CacheModule],
  providers: [ActivityService, ActivityConsumerService],
  exports: [ActivityService, ActivityConsumerService],
})
export class ActivityModule {}

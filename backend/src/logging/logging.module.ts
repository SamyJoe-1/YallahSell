import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CacheModule } from '../cache/cache.module';
import { AppLoggerService } from './app-logger.service';
import { LogResolver } from './log.resolver';
import { LogService } from './log.service';

/**
 * Global on purpose: every domain module needs to log, and threading a
 * LoggingModule import through all of them would guarantee that the one place
 * someone forgets is the place the next incident happens.
 */
@Global()
@Module({
  imports: [AuthModule, AuthzModule, CacheModule],
  providers: [AppLoggerService, LogService, LogResolver],
  exports: [AppLoggerService],
})
export class LoggingModule {}

import { Module } from '@nestjs/common';
import { FeeWaiverService } from './fee-waiver.service';

/** 122 — standalone so Admin (the Access-tab save) and Orders (the grant) share ONE service without importing each other. Prisma, Cache and Activity are global modules. */
@Module({ providers: [FeeWaiverService], exports: [FeeWaiverService] })
export class FeeWaiverModule {}

import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { CatalogPrismaService } from './catalog-prisma.service';

@Global()
@Module({
  providers: [PrismaService, CatalogPrismaService],
  exports: [PrismaService, CatalogPrismaService],
})
export class PrismaModule {}

import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { CatalogPrismaService } from './catalog-prisma.service';
import { BlogPrismaService } from './blog-prisma.service';

@Global()
@Module({
  providers: [PrismaService, CatalogPrismaService, BlogPrismaService],
  exports: [PrismaService, CatalogPrismaService, BlogPrismaService],
})
export class PrismaModule {}

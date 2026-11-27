import { Global, Module } from '@nestjs/common';
import { MerchantScopeService } from './merchant-scope.service';

@Global()
@Module({
  providers: [MerchantScopeService],
  exports: [MerchantScopeService],
})
export class ScopeModule {}

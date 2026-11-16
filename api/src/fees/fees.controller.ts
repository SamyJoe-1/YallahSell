import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { BridgeClient } from '../bridge/bridge.client';

@ApiTags('Fees')
@ApiSecurity('apiKey')
@Controller('v1/fees')
export class FeesController {
  constructor(private readonly bridge: BridgeClient) {}

  @Get('operational')
  @ApiOperation({
    summary: 'Operational fees per country',
    description:
      'Call-centre, delivery and RTO fee for every country we operate in, with that country\'s currency ' +
      '(`code`, `symbol`, `exchangeRate` to the base currency). `totalOperation` = `callCenter` + `delivery` ' +
      '(RTO is **not** included). Fees are in the country\'s own currency. Countries whose three fees are all ' +
      'zero are left out. Any valid API key can read this; no extra permission is needed.',
  })
  @ApiResponse({
    status: 200,
    description:
      '`{ data: { "SA": { country: { code, nameEn, nameAr }, currency: { code, symbol, exchangeRate }, ' +
      'fees: { callCenter, delivery, rto, totalOperation } }, "KW": {...} } }` — `data` is keyed by ISO country code. — money as 2-decimal strings.',
  })
  @ApiResponse({ status: 401, description: 'Missing, malformed or unknown API key.' })
  @ApiResponse({ status: 403, description: 'Key disabled.' })
  @ApiResponse({ status: 429, description: 'Too many requests. Please try again later.' })
  operational() {
    return this.bridge.post('fees/operational', {});
  }
}

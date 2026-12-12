import type { Response } from 'express';
import type { ConfigService } from '@nestjs/config';
import { LightfunnelsController } from './lightfunnels.controller';
import type { LightfunnelsService } from './lightfunnels.service';

describe('LightfunnelsController install', () => {
  const config = { get: () => ['https://shop.test'] } as unknown as ConfigService;
  const controller = new LightfunnelsController({} as LightfunnelsService, config);
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  const install = (): string => {
    const redirect = jest.fn();
    controller.install({ redirect } as unknown as Response);
    return redirect.mock.calls[0][0] as string;
  };

  it('sends the merchant to the consent screen', () => {
    process.env.LIGHTFUNNELS_CLIENT_ID = 'cid';
    process.env.LIGHTFUNNELS_REDIRECT_URI = 'https://shop.test/api/integrations/lightfunnels/callback';
    const url = new URL(install());
    expect(url.origin + url.pathname).toBe('https://app.lightfunnels.com/admin/oauth');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('redirect_uri')).toBe(process.env.LIGHTFUNNELS_REDIRECT_URI);
    expect(url.searchParams.get('scope')).toBe('orders');
  });

  it('shows the error page when the app is not configured', () => {
    delete process.env.LIGHTFUNNELS_CLIENT_ID;
    expect(install()).toBe('https://shop.test/lightfunnels/connect?status=error');
  });
});

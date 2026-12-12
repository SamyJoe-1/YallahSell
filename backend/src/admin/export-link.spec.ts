import { Test } from '@nestjs/testing';
import { rm } from 'node:fs/promises';
import request from 'supertest';
import { join } from 'node:path';
import type { CacheService } from '../cache/cache.service';
import { ExportLinkController } from './admin.export.controller';
import { AdminExportService } from './admin.export.service';

describe('shared export links', () => {
  const store = new Map<string, unknown>();
  const cache = {
    set: (k: string, v: unknown) => Promise.resolve(void store.set(k, v)),
    get: (k: string) => Promise.resolve(store.get(k) ?? null),
  } as unknown as CacheService;
  const service = new AdminExportService(cache);

  it('serves a shared file more than once, and nothing for an unknown token', async () => {
    const url = await service.publishLink(Buffer.from('a,b'), 'x.csv', 'csv');
    const token = url.split('/exports/link/')[1];
    try {
      for (let i = 0; i < 2; i++) {
        const got = await service.openLink(token);
        expect(got.buf.toString()).toBe('a,b');
        expect(got.filename).toBe('x.csv');
      }
      await expect(service.openLink('../../.env')).rejects.toThrow('expired');
    } finally {
      await rm(join(process.cwd(), 'storage', 'exports', `link-${token}`), {
        force: true,
      });
    }
  });

  it('shows the JSON in the browser instead of downloading it', async () => {
    const url = await service.publishLink(
      Buffer.from('[{"name":"تيشيرت"}]'),
      'products.json',
      'json',
    );
    const path = url.slice(url.indexOf('/exports/link/'));
    const moduleRef = await Test.createTestingModule({
      controllers: [ExportLinkController],
      providers: [{ provide: AdminExportService, useValue: service }],
    }).compile();
    const app = await moduleRef.createNestApplication().init();
    try {
      const res = await request(app.getHttpServer()).get(path).expect(200);
      expect(res.headers['content-type']).toBe(
        'application/json; charset=utf-8',
      );
      expect(res.headers['content-disposition']).toMatch(/^inline/);
      expect(res.body).toEqual([{ name: 'تيشيرت' }]);
    } finally {
      await app.close();
      await rm(
        join(
          process.cwd(),
          'storage',
          'exports',
          `link-${path.split('/').pop()}`,
        ),
        {
          force: true,
        },
      );
    }
  });
});

import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { MediaResolver } from './media.resolver';

const dir = path.join(process.cwd(), 'storage', 'uploads', 'products');
const media = new MediaResolver(
  { record: jest.fn() } as never,
  { hasAny: jest.fn().mockResolvedValue(true) } as never,
  { incrWindow: jest.fn().mockResolvedValue(1) } as never,
  {} as never,
);

const request = (body: Buffer, type = 'video/mp4') =>
  Object.assign(Readable.from([body]), {
    headers: { 'content-type': type },
    user: { id: 1n, roleId: null },
  });

const mp4 = (size: number): Buffer => {
  const b = Buffer.alloc(size);
  b.write('ftyp', 4);
  return b;
};

const list = () => readdir(dir).catch(() => [] as string[]);

describe('storeVideo', () => {
  it('stores a valid video above the old 8MB cap', async () => {
    const out = await media.storeVideo(request(mp4(9 << 20)), 'products', 'a');
    expect(out.bytes).toBe(9 << 20);
    await rm(path.join(dir, path.basename(out.url)));
  });

  it.each([
    ['over 50MB', mp4((50 << 20) + 1), 'video/mp4', 'products'],
    ['wrong magic bytes', Buffer.alloc(64), 'video/mp4', 'products'],
    ['wrong type', mp4(64), 'video/quicktime', 'products'],
    ['unknown folder', mp4(64), 'video/mp4', '../..'],
  ])('refuses %s and leaves nothing behind', async (_, body, type, folder) => {
    const before = await list();
    await expect(
      media.storeVideo(request(body, type), folder, 'a'),
    ).rejects.toThrow();
    expect(await list()).toEqual(before);
  });
});

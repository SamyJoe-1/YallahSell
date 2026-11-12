import { Readable } from 'node:stream';
import type { Request, Response } from 'express';
import { edgeMiddleware } from './edge.middleware';
import { ApiError } from './errors';
import { MAX_BODY_BYTES, readJson } from './json-body.interceptor';

const body = (chunks: Array<string | Buffer>, headers: Record<string, string> = {}): Request =>
  Object.assign(Readable.from(chunks.map((c) => Buffer.from(c))), {
    headers: { 'content-type': 'application/json', ...headers },
  }) as unknown as Request;

const code = async (p: Promise<unknown>): Promise<string | number> => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof ApiError ? e.getStatus() : 'other';
  }
};

describe('readJson', () => {
  it('parses a JSON body, even split across chunks', async () => {
    await expect(readJson(body(['{"a":', '1}']))).resolves.toEqual({ a: 1 });
  });
  it('rejects a non-JSON content type with 415', async () => {
    expect(await code(readJson(body(['{}'], { 'content-type': 'text/plain' })))).toBe(415);
    expect(await code(readJson(body(['{}'], { 'content-type': 'application/jsonx' })))).toBe(415);
  });
  it('accepts a charset parameter', async () => {
    await expect(readJson(body(['{}'], { 'content-type': 'application/json; charset=utf-8' }))).resolves.toEqual({});
  });
  it('rejects an oversized declared length before reading anything', async () => {
    const req = body(['{}'], { 'content-length': String(MAX_BODY_BYTES + 1) });
    expect(await code(readJson(req))).toBe(413);
  });
  it('rejects an oversized body even when Content-Length lies', async () => {
    const big = Buffer.alloc(MAX_BODY_BYTES + 10, 'a');
    expect(await code(readJson(body([big], { 'content-length': '2' })))).toBe(413);
  });
  it('rejects empty and malformed bodies with 400', async () => {
    expect(await code(readJson(body([])))).toBe(400);
    expect(await code(readJson(body(['{nope'])))).toBe(400);
  });
});

describe('edge middleware method rule', () => {
  const run = async (method: string, path: string) => {
    const abuse = { isBanned: async () => false, flooded: async () => false, fail: jest.fn() };
    const res = { setHeader: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn(), end: jest.fn() };
    const next = jest.fn();
    const req = { method, path, originalUrl: path, headers: {}, socket: {} } as unknown as Request;
    await edgeMiddleware(abuse as never, false)(req, res as unknown as Response, next);
    return { next, res, abuse };
  };

  it('lets POST through on exactly the two bulk paths', async () => {
    expect((await run('POST', '/v1/orders/bulk/import')).next).toHaveBeenCalled();
    expect((await run('POST', '/v1/orders/bulk/find')).next).toHaveBeenCalled();
  });

  it.each([
    ['POST', '/v1/orders'],
    ['POST', '/v1/orders/bulk'],
    ['POST', '/v1/orders/bulk/import/x'],
    ['POST', '/v1/products'],
    ['PUT', '/v1/orders/bulk/import'],
    ['DELETE', '/v1/orders/bulk/find'],
    ['PATCH', '/v1/orders/bulk/import'],
  ])('still answers 405 and strikes the IP for %s %s', async (method, path) => {
    const { next, res, abuse } = await run(method, path);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(405);
    expect(abuse.fail).toHaveBeenCalled();
  });

  it('GET stays allowed everywhere', async () => {
    expect((await run('GET', '/v1/orders')).next).toHaveBeenCalled();
  });
});

import { BlogAdminService } from './blog.admin.service';
import { BlogPostStatusEnum } from './blog.models';

const DOC = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }] });

function make(overrides: Record<string, unknown> = {}) {
  const tx = {
    blogPost: {
      create: jest.fn().mockResolvedValue({ id: 5n }),
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    blogPostTranslation: {
      create: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
    },
    blogSlugRedirect: { deleteMany: jest.fn(), upsert: jest.fn() },
    $executeRaw: jest.fn(),
    ...overrides,
  };
  const db = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    blogCategory: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
    blogPost: {
      findFirst: jest.fn().mockResolvedValue({
        id: 5n, status: 'draft', featured: false, categoryId: null, coverUrl: null,
        coverWidth: null, coverHeight: null, publishedAt: null, version: 2, authorName: 'A', translations: [],
      }),
    },
  };
  const main = { user: { findUnique: jest.fn().mockResolvedValue({ firstName: 'Sam', lastName: 'J', username: 'sam' }) } };
  const cache = { bumpVersion: jest.fn(), get: jest.fn().mockResolvedValue(null), set: jest.fn() };
  const publisher = { publish: jest.fn() };
  const svc = new BlogAdminService(db as never, main as never, cache as never, publisher as never);
  return { svc, tx, db, cache, publisher };
}

const input = (extra: Record<string, unknown> = {}) => ({
  featured: false,
  translations: [{ locale: 'en', slug: 'Hello World', title: 'Hello world', excerpt: 'An excerpt long enough', contentJson: DOC }],
  ...extra,
});

describe('BlogAdminService.save', () => {
  it('creates a post with rendered HTML and invalidates both cache tiers', async () => {
    const { svc, tx, cache, publisher } = make();
    await svc.save(input() as never, 1n);
    const data = tx.blogPostTranslation.create.mock.calls[0][0].data;
    expect(data.slug).toBe('hello-world');
    expect(data.contentHtml).toBe('<p>Hello world</p>');
    expect(cache.bumpVersion).toHaveBeenCalledWith('blog');
    expect(publisher.publish).toHaveBeenCalled();
  });

  it('rejects a stale version with CONFLICT (no silent overwrite)', async () => {
    const { svc, tx } = make();
    tx.blogPost.findFirst.mockResolvedValue({ id: 5n, categoryId: null, status: 'draft', publishedAt: null, translations: [] });
    tx.blogPost.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc.save(input({ id: '5', version: 1 }) as never, 1n)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('leaves a 301 behind when a slug changes', async () => {
    const { svc, tx } = make();
    tx.blogPost.findFirst.mockResolvedValue({
      id: 5n, categoryId: null, status: 'published', publishedAt: new Date(),
      translations: [{ locale: 'en', slug: 'old-slug' }],
    });
    await svc.save(input({ id: '5', version: 2 }) as never, 1n);
    expect(tx.blogSlugRedirect.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { locale: 'en', oldSlug: 'old-slug', postId: 5n } }),
    );
  });

  it('returns the first result for a retried idempotent create', async () => {
    const { svc, tx, cache } = make();
    cache.get.mockResolvedValue('5');
    await svc.save(input({ idempotencyKey: 'abcdefgh-1234' }) as never, 1n);
    expect(tx.blogPost.create).not.toHaveBeenCalled();
  });

  it('refuses reserved slugs and duplicate locales', async () => {
    const { svc } = make();
    await expect(
      svc.save(input({ translations: [{ locale: 'en', slug: 'category', title: 'xxx', excerpt: 'yyyyyyyyyyyy', contentJson: DOC }] }) as never, 1n),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    const t = { locale: 'en', slug: 'abc', title: 'xxx', excerpt: 'yyyyyyyyyyyy', contentJson: DOC };
    await expect(svc.save(input({ translations: [t, t] }) as never, 1n)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('BlogAdminService.setStatus', () => {
  it('requires a future time to schedule', async () => {
    const { svc } = make();
    await expect(
      svc.setStatus({ id: '5', version: 2, status: BlogPostStatusEnum.scheduled, publishedAt: new Date(Date.now() - 1000) }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
  it('refuses to publish a post with no language', async () => {
    const { svc, tx } = make();
    tx.blogPost.findFirst.mockResolvedValue({ id: 5n, categoryId: null, publishedAt: null, translations: [] });
    await expect(svc.setStatus({ id: '5', version: 2, status: BlogPostStatusEnum.published })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });
});

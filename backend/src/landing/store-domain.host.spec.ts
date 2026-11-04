/** 090 — store hostname rules. The module reads env at import, so each case loads it fresh. */
function load(env: Record<string, string | undefined>): typeof import('./store-domain.host') {
  const saved = { ...process.env };
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  let mod!: typeof import('./store-domain.host');
  jest.isolateModules(() => {
    mod = require('./store-domain.host');
    mod.storeRoot(); // prime the lazy read while the test env is set
  });
  process.env = saved;
  return mod;
}

describe('store-domain.host', () => {
  const h = load({ STORE_ROOT_URL: 'https://yallahsell.app', STORE_CNAME_TARGET: undefined, PRODUCTS_ORIGIN: 'https://products.yallahsell.com' });

  it('derives the subdomain URL and default CNAME target', () => {
    expect(h.subdomainUrl('store521')).toBe('https://store521.yallahsell.app');
    expect(h.storeCnameTarget()).toBe('connect.yallahsell.app');
    expect(h.slugFromSubdomain('store521.yallahsell.app')).toBe('store521');
    expect(h.slugFromSubdomain('a.b.yallahsell.app')).toBeNull();
    expect(h.slugFromSubdomain('shop.brand.com')).toBeNull();
  });

  it('normalises hosts', () => {
    expect(h.normaliseHost('HTTPS://Shop.Brand.com:443/path?q')).toBe('shop.brand.com');
    expect(h.normaliseHost('shop.brand.com.')).toBe('shop.brand.com');
    expect(h.normaliseHost('مثال.com')).toMatch(/^xn--/);
    expect(h.normaliseHost('-bad.com')).toBeNull();
    expect(h.normaliseHost('nodot')).toBeNull();
  });

  it('refuses our own domains, IPs and junk', () => {
    expect(() => h.assertCustomHost('x.yallahsell.app')).toThrow(h.HostError);
    expect(() => h.assertCustomHost('products.yallahsell.com')).toThrow(h.HostError);
    expect(() => h.assertCustomHost('10.0.0.1')).toThrow(h.HostError);
    expect(() => h.assertCustomHost('shop.local.localhost')).toThrow(h.HostError);
    expect(h.assertCustomHost(' WWW.Brand.com ')).toBe('www.brand.com');
  });

  it('names the CNAME record and spots root domains', () => {
    expect(h.cnameName('shop.brand.com')).toBe('shop');
    expect(h.cnameName('www.brand.com.sa')).toBe('www');
    expect(h.cnameName('brand.com')).toBe('@');
    expect(h.looksLikeApex('brand.com.sa')).toBe(true);
    expect(h.looksLikeApex('www.brand.com')).toBe(false);
  });

  it('picks the canonical home: active custom › subdomain', () => {
    expect(h.storeHomeUrl('s1', { hostname: 'shop.brand.com', status: 'active' })).toBe('https://shop.brand.com');
    expect(h.storeHomeUrl('s1', { hostname: 'shop.brand.com', status: 'pending' })).toBe('https://s1.yallahsell.app');
  });

  it('is fully off without STORE_ROOT_URL', () => {
    const off = load({ STORE_ROOT_URL: '' });
    expect(off.storeRoot()).toBeNull();
    expect(off.subdomainUrl('s1')).toBeNull();
    expect(off.slugFromSubdomain('s1.yallahsell.app')).toBeNull();
  });
});

describe('103 — domain ownership token', () => {
  const h = load({});
  it('is bound to store and host, stable, 32 hex chars', () => {
    const a = h.ownershipToken(7n, 'shop.brand.com');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(h.ownershipToken(7n, 'shop.brand.com')).toBe(a);
    expect(h.ownershipToken(8n, 'shop.brand.com')).not.toBe(a);
    expect(h.ownershipToken(7n, 'www.brand.com')).not.toBe(a);
    expect(h.ownershipTxtName('shop.brand.com')).toBe('_yallahsell-verify.shop.brand.com');
  });
});

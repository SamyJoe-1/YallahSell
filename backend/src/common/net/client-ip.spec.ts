import {
  clientCountry,
  clientIp,
  isCloudflareIp,
  normaliseIp,
} from './client-ip';

describe('clientIp', () => {
  it('honours CF-Connecting-IP only when the edge peer is Cloudflare', () => {
    expect(
      clientIp({
        ip: '162.158.1.10',
        headers: { 'cf-connecting-ip': '41.33.5.6' },
      }),
    ).toBe('41.33.5.6');
  });

  it('ignores a forged header from a direct (non-Cloudflare) peer', () => {
    expect(
      clientIp({ ip: '45.12.9.9', headers: { 'cf-connecting-ip': '1.2.3.4' } }),
    ).toBe('45.12.9.9');
  });

  it('handles IPv4-mapped and IPv6 Cloudflare peers', () => {
    expect(
      clientIp({
        ip: '::ffff:104.16.3.3',
        headers: { 'cf-connecting-ip': '2001:db8::1' },
      }),
    ).toBe('2001:db8::1');
    expect(isCloudflareIp('2606:4700:10::1')).toBe(true);
  });

  it('falls back to the peer when the header is junk', () => {
    expect(
      clientIp({
        ip: '172.64.1.1',
        headers: { 'cf-connecting-ip': 'not-an-ip' },
      }),
    ).toBe('172.64.1.1');
  });

  it('normalises', () => {
    expect(normaliseIp('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(normaliseIp('x')).toBeNull();
  });
});

describe('clientCountry', () => {
  it('reads CF-IPCountry only from a Cloudflare edge', () => {
    expect(
      clientCountry({ ip: '162.158.1.10', headers: { 'cf-ipcountry': 'sa' } }),
    ).toBe('SA');
    expect(
      clientCountry({ ip: '45.12.9.9', headers: { 'cf-ipcountry': 'SA' } }),
    ).toBeNull();
    expect(
      clientCountry({ ip: '162.158.1.10', headers: { 'cf-ipcountry': 'XX' } }),
    ).toBeNull();
  });
});

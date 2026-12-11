import { AdminProductService, sanitizeDescription } from './admin.product.service';

/**
 * Focused unit tests for the two pieces of new logic added to this service:
 *
 *  1. `skuCode()` — the `{countryCode}-{titleInitials}-{random}{productId}`
 *     format, and its retry-on-collision loop against the physical SKU list
 *     (073: `sku_list` is UNIQUE per country + code).
 *  2. `sanitizeDescription()` — the stored-XSS boundary applied to
 *     descriptionAr/En/Ru before they reach `data` in `save()`.
 *
 * `save()`/`writeOffer()` end-to-end (three-table transaction, rollups,
 * activity log) are exercised by the manual verification steps in the
 * approved plan rather than re-mocked here — a full transaction mock adds a
 * lot of brittle Prisma surface for no behaviour this change did not already
 * cover via the two units below.
 */
describe('AdminProductService — skuCode', () => {
  function makeService(codeExists: (code: string) => boolean) {
    const findFirst = jest.fn(
      (args: { where: { countryId_code: { countryId: number; code: string } } }) =>
        Promise.resolve(codeExists(args.where.countryId_code.code) ? { id: 1n } : null),
    );
    const tx = { skuList: { findUnique: findFirst } };

    const service = new AdminProductService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      // notifications, signals, stockBands, authz — none is reachable from
      // skuCode().
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      // perishable — not reachable from skuCode().
      {} as never,
    );
    return { service, tx, findFirst };
  }

  it('formats {countryCode}-{titleInitials}-{random}{productId}, uppercased', async () => {
    const { service, tx } = makeService(() => false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const code: string = await (service as any).skuCode(tx, 107, 1, 'sa', 'wireless headphones');

    expect(code).toMatch(/^SA-WH-\d{3}107$/);
  });

  it('strips punctuation-only words and uses the first alnum char of the rest', async () => {
    const { service, tx } = makeService(() => false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const code: string = await (service as any).skuCode(
      tx,
      5,
      2,
      'ae',
      '  "Deluxe" — (Pro) Edition!!  ',
    );

    // "Deluxe" -> D, — is punctuation-only and contributes nothing, (Pro) -> P,
    // Edition!! -> E
    expect(code).toMatch(/^AE-DPE-\d{3}5$/);
  });

  it('retries with a fresh random suffix on a code collision', async () => {
    let calls = 0;
    const { service, tx, findFirst } = makeService(() => {
      calls += 1;
      // First two candidates collide, third is free.
      return calls <= 2;
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const code: string = await (service as any).skuCode(tx, 1, 1, 'sa', 'Test Product');

    expect(findFirst).toHaveBeenCalledTimes(3);
    expect(code).toMatch(/^SA-TP-\d{3}1$/);
  });

  it('falls back to X when the title has no alphanumeric characters at all', async () => {
    const { service, tx } = makeService(() => false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const code: string = await (service as any).skuCode(tx, 9, 1, 'sa', '!!! --- !!!');

    expect(code).toBe('SA-X-' + code.split('-')[2]);
    expect(code).toMatch(/^SA-X-\d{3}9$/);
  });
});

describe('sanitizeDescription', () => {
  it('keeps the allow-listed tags and href attribute', () => {
    const input = '<p>Hello <b>world</b> <a href="https://example.com">link</a></p>';
    expect(sanitizeDescription(input)).toBe(
      '<p>Hello <b>world</b> <a href="https://example.com">link</a></p>',
    );
  });

  it('strips script tags and event handlers entirely', () => {
    const input = '<p onclick="alert(1)">hi</p><script>alert(2)</script><img src=x onerror=alert(3)>';
    const out = sanitizeDescription(input);
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('onerror');
    expect(out).not.toContain('<img');
  });

  it('drops class/style attributes on allow-listed tags', () => {
    const input = '<p class="x" style="color:red">text</p>';
    expect(sanitizeDescription(input)).toBe('<p>text</p>');
  });

  it('drops a javascript: href', () => {
    const input = '<a href="javascript:alert(1)">click</a>';
    const out = sanitizeDescription(input);
    expect(out).not.toContain('javascript:');
  });

  // ── The toolbar the owner specified: H1-6, sup/sub, colour, highlight ──────

  it('keeps every heading level the toolbar can emit', () => {
    const input = '<h1>a</h1><h2>b</h2><h3>c</h3><h4>d</h4><h5>e</h5><h6>f</h6>';
    expect(sanitizeDescription(input)).toBe(input);
  });

  it('keeps sup and sub', () => {
    expect(sanitizeDescription('x<sup>2</sup>H<sub>2</sub>O')).toBe(
      'x<sup>2</sup>H<sub>2</sub>O',
    );
  });

  it('keeps colour and highlight on span, in both hex and rgb', () => {
    const hex = '<span style="color:#ff0000">red</span>';
    const rgb = '<span style="background-color:rgb(255, 255, 0)">hl</span>';
    expect(sanitizeDescription(hex)).toContain('color:#ff0000');
    expect(sanitizeDescription(rgb)).toContain('background-color:rgb(255, 255, 0)');
  });

  /**
   * The reason `allowedStyles` is a property allow-list and not just
   * `span: ['style']`: an unrestricted style attribute is a defacement
   * primitive (a fixed-position overlay across the storefront) and a data
   * exfiltration vector (`background:url(...)`), neither of which needs a
   * script tag to work.
   */
  it('drops every style property other than colour and background-color', () => {
    const input =
      '<span style="color:#fff;position:fixed;top:0;left:0;width:100vw;height:100vh">x</span>';
    const out = sanitizeDescription(input);
    expect(out).toContain('color:#fff');
    expect(out).not.toContain('position');
    expect(out).not.toContain('100vw');
  });

  it('drops a url() background masquerading as a colour', () => {
    const input = '<span style="background-color:url(https://evil.test/p.gif)">x</span>';
    expect(sanitizeDescription(input)).not.toContain('url(');
  });

  it('still drops style on tags other than span', () => {
    expect(sanitizeDescription('<h1 style="color:#f00">x</h1>')).toBe('<h1>x</h1>');
  });

  /**
   * The EXACT string Chrome's `execCommand` produced in the browser for
   * "colour the text red, then bold it" — captured from the real editor, not
   * hand-written, because the shapes that break this boundary are the ones a
   * test author would not think to type.
   *
   * It is a regression test for a specific bug: `styleWithCSS` is global to
   * the document, so leaving it enabled after a colour made the following
   * bold emit `<span style="font-weight:bold">`, which this sanitiser strips —
   * formatting silently lost on save. `RichTextField.execStyled` resets the
   * flag, so bold comes back as `<b>` and both survive.
   */
  it('keeps the real browser output for "colour then bold"', () => {
    const fromChrome =
      '<span style="color: rgb(255, 0, 0);"><b>Premium smart watch.</b></span>';
    const out = sanitizeDescription(fromChrome);
    expect(out).toContain('<b>Premium smart watch.</b>');
    expect(out).toContain('rgb(255, 0, 0)');
  });

  it('strips the font-weight span the un-reset styleWithCSS bug produced', () => {
    const buggy = '<span style="font-weight: bold;">text</span>';
    expect(sanitizeDescription(buggy)).toBe('<span>text</span>');
  });
});

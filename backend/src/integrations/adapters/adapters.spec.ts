/**
 * The adapters are pure, so the reshaping rules can be pinned without a
 * database — the only way they will actually be tested. Each case below feeds a
 * payload shaped like the real thing and asserts the canonical slots the
 * ingest service depends on: a callable phone, resolvable lines, a decimal COD
 * string, and provenance under the three fixed keys.
 */
import { shopifyAdapter } from './shopify.adapter';
import { easyOrderAdapter } from './easy-order.adapter';
import { customAdapter } from './custom.adapter';
import { sheetAdapter } from './sheet.adapter';
import { parseJsonObject } from './index';

describe('shopifyAdapter', () => {
  const body = {
    id: 6631507951675,
    order_number: 1011,
    number: 11,
    name: '#1011',
    currency: 'EGP',
    financial_status: 'pending',
    total_price: '836.14',
    phone: '+201007415006',
    landing_site: '/?utm_source=facebook&utm_medium=cpc',
    source_name: 'web',
    shipping_address: {
      first_name: 'Samy',
      last_name: 'Joe',
      address1: '15 El Tahrir Street',
      address2: 'Apartment 12',
      city: 'Cairo',
      province: 'Giza',
      zip: '11511',
      phone: null,
      latitude: 30.0455441,
      longitude: 31.2358134,
    },
    line_items: [
      { sku: 'SA-SC-177', quantity: 1, price: '629.95', title: 'Snowboard' },
    ],
  };

  it('pulls name, phone, address and a single line', () => {
    const c = shopifyAdapter(body, {}, { storefrontUrl: null });
    expect(c.clientName).toBe('Samy Joe');
    expect(c.phone).toBe('+201007415006');
    expect(c.city).toBe('Cairo');
    expect(c.codAmount).toBe('836.14');
    expect(c.lines).toEqual([
      { sku: 'SA-SC-177', quantity: 1, unitPrice: '629.95' },
    ]);
  });

  it('prefers the shop-domain header for store_url and reads utm_source from landing_site', () => {
    const c = shopifyAdapter(
      body,
      { 'x-shopify-shop-domain': 'qs-23.myshopify.com' },
      { storefrontUrl: 'https://ignored.example' },
    );
    expect(c.provenance.source).toBe('shopify');
    expect(c.provenance.storeUrl).toBe('qs-23.myshopify.com');
    expect(c.provenance.utmSource).toBe('facebook');
    expect(c.provenance.externalRef).toBe('1011');
    expect(c.extras.financial_status).toBe('pending');
  });

  it('falls back to the configured storefront url and source_name', () => {
    const c = shopifyAdapter(
      { ...body, landing_site: '/no-utm-here' },
      {},
      { storefrontUrl: 'https://store.example' },
    );
    expect(c.provenance.storeUrl).toBe('https://store.example');
    expect(c.provenance.utmSource).toBe('web');
  });
});

describe('easyOrderAdapter', () => {
  const body = {
    id: 'EO-1024587',
    full_name: 'Mona Ahmed',
    phone: '+201098765432',
    address: '12 Nile Corniche St, Maadi, Cairo',
    total_cost: 749.5,
    cart_items: [
      {
        quantity: 2,
        price: 249.75,
        product: { sku: 'SA-SC-177', sale_price: 249.75 },
      },
      { quantity: 1, price: 250, product: { sku: 'SA-BT-042' } },
    ],
  };

  it('reshapes the sample payload', () => {
    const c = easyOrderAdapter(body, { storefrontUrl: 'https://eo.example' });
    expect(c.clientName).toBe('Mona Ahmed');
    expect(c.phone).toBe('+201098765432');
    expect(c.codAmount).toBe('749.50');
    expect(c.lines).toEqual([
      { sku: 'SA-SC-177', quantity: 2, unitPrice: '249.75' },
      { sku: 'SA-BT-042', quantity: 1, unitPrice: '250.00' },
    ]);
    expect(c.provenance).toMatchObject({
      source: 'easy_order',
      storeUrl: 'https://eo.example',
      utmSource: null,
      externalRef: 'EO-1024587',
    });
  });
});

describe('customAdapter', () => {
  const doc = {
    Name: 'client',
    Phone: 'mobile',
    City: 'city',
    Address: 'addr',
    'COD Amount': 'total',
    Store: 'shop',
    Reference: 'ref',
    Governorate: 'gov', // an extra, not a canonical key
    Products: { SKU: 'code', Pieces: 'qty', Price: 'unit' },
  };
  const body = {
    client: 'Ali Hassan',
    mobile: '01234567890',
    city: 'Alexandria',
    addr: '5 Corniche',
    total: '410',
    shop: 'https://mystore.example',
    ref: 'ORD-9',
    gov: 'Alexandria',
    products: [{ code: 'SA-SC-177', qty: 3, unit: '120.00' }],
  };

  it('translates through the merchant mapping and carries extras', () => {
    const c = customAdapter(body, { document: doc, platformUrl: null });
    expect(c.clientName).toBe('Ali Hassan');
    expect(c.phone).toBe('01234567890');
    expect(c.codAmount).toBe('410.00');
    expect(c.lines).toEqual([
      { sku: 'SA-SC-177', quantity: 3, unitPrice: '120.00' },
    ]);
    expect(c.provenance.storeUrl).toBe('https://mystore.example');
    expect(c.provenance.externalRef).toBe('ORD-9');
    expect(c.extras.Governorate).toBe('Alexandria');
  });

  it('reads the optional National Address when mapped, and stays null (not an extra) when not', () => {
    const withNa = customAdapter(
      { ...body, na: 'RRRD2929' },
      { document: { ...doc, 'National Address': 'na' }, platformUrl: null },
    );
    expect(withNa.nationalAddress).toBe('RRRD2929');
    expect(withNa.extras['National Address']).toBeUndefined();
    expect(customAdapter(body, { document: doc, platformUrl: null }).nationalAddress).toBeNull();
  });

  it('reads Note into the note slot (not an extra) when mapped, and leaves it null when not', () => {
    const withNote = customAdapter(
      { ...body, memo: 'Call before arriving' },
      { document: { ...doc, Note: 'memo' }, platformUrl: null },
    );
    expect(withNote.note).toBe('Call before arriving');
    expect(withNote.extras.Note).toBeUndefined();
    expect(customAdapter(body, { document: doc, platformUrl: null }).note).toBeNull();
  });

  it('falls back to the configured platform url when no Store field is mapped', () => {
    const c = customAdapter(
      { ...body, shop: '' },
      { document: doc, platformUrl: 'https://cfg.example' },
    );
    expect(c.provenance.storeUrl).toBe('https://cfg.example');
  });
});

describe('sheetAdapter', () => {
  const mapping = {
    Name: 'Customer',
    Phone: 'Mobile',
    City: 'City',
    Address: 'Address',
    'COD Amount': 'Total',
    Reference: 'Ref',
    Products: { SKU: 'Item', Pieces: 'Qty' },
  };

  it('reads one grouped record with a Products array', () => {
    const rec = {
      Customer: 'Sara',
      Mobile: '01000000000',
      City: 'Giza',
      Address: 'Dokki',
      Total: '300',
      Ref: 'R1',
      Products: [
        { Item: 'SA-SC-177', Qty: 1 },
        { Item: 'SA-BT-042', Qty: 2 },
      ],
    };
    const c = sheetAdapter(rec, {
      columnMapping: mapping,
      sheetRef: 'sheet-abc · Orders',
      source: 'google_sheet',
    });
    expect(c.clientName).toBe('Sara');
    expect(c.lines).toEqual([
      { sku: 'SA-SC-177', quantity: 1, unitPrice: null },
      { sku: 'SA-BT-042', quantity: 2, unitPrice: null },
    ]);
    expect(c.provenance).toMatchObject({
      source: 'google_sheet',
      storeUrl: 'sheet-abc · Orders',
      externalRef: 'R1',
    });
  });
});

describe('parseJsonObject', () => {
  it('accepts an object, rejects an array, a scalar and garbage', () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonObject('[1,2]')).toBeNull();
    expect(parseJsonObject('42')).toBeNull();
    expect(parseJsonObject('not json')).toBeNull();
    expect(parseJsonObject('')).toBeNull();
  });
});

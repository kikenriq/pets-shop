import { describe, expect, it } from 'vitest';
import {
  FLAT_SHIPPING_CENTS,
  FREE_SHIPPING_THRESHOLD_CENTS,
  MAX_PER_LINE,
  calculateTotals,
} from '@/lib/cart';
import {
  MAX_CHECKOUT_LINES,
  TAX_LINE_ID,
  buildCheckoutQuote,
  parseCheckoutRequest,
  type CheckoutSessionPayload,
} from '@/lib/checkout';
import type { Product } from '@/lib/types';

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-1',
    slug: 'test-product',
    name: 'Test Product',
    family: 'Test',
    variant: 'Default',
    description: '',
    priceCents: 1000,
    currency: 'USD',
    images: ['/images/product-1.jpg'],
    categorySlug: 'dog-food',
    brandSlug: 'dogcat',
    stock: 20,
    rating: 4.5,
    reviewCount: 10,
    tags: [],
    featured: false,
    specs: [],
    addedAt: 0,
    ...overrides,
  };
}

const ORIGIN = 'https://shop.example';

/** What Stripe will charge: every line item plus the selected shipping rate. */
function charged(payload: CheckoutSessionPayload): number {
  const lines = payload.line_items.reduce(
    (sum, l) => sum + l.price_data.unit_amount * l.quantity,
    0
  );
  return lines + payload.shipping_options[0].shipping_rate_data.fixed_amount.amount;
}

describe('parseCheckoutRequest', () => {
  it.each([null, undefined, 'lines', 42, [], {}, { lines: 'nope' }, { lines: {} }])(
    'rejects a malformed body: %j',
    (body) => {
      expect(parseCheckoutRequest(body)).toEqual({ ok: false, error: 'invalid_body' });
    }
  );

  it('rejects a cart with no valid lines', () => {
    expect(
      parseCheckoutRequest({ lines: [{ productId: '', quantity: 1 }, { quantity: 2 }] })
    ).toEqual({ ok: false, error: 'empty_cart' });
  });

  it('rejects an absurd number of lines before doing any work', () => {
    const lines = Array.from({ length: MAX_CHECKOUT_LINES + 1 }, (_, i) => ({
      productId: `p-${i}`,
      quantity: 1,
    }));
    expect(parseCheckoutRequest({ lines })).toEqual({
      ok: false,
      error: 'too_many_lines',
    });
  });

  it('keeps valid lines and drops invalid ones', () => {
    const result = parseCheckoutRequest({
      lines: [
        { productId: 'a', quantity: 2 },
        { productId: 'b', quantity: -1 },
        { productId: 'c', quantity: Number.NaN },
        { productId: 'd', quantity: 1.9 },
      ],
    });
    expect(result).toEqual({
      ok: true,
      lines: [
        { productId: 'a', quantity: 2 },
        { productId: 'd', quantity: 1 },
      ],
    });
  });

  it('merges duplicate ids so they cannot bypass the per-line cap', () => {
    const result = parseCheckoutRequest({
      lines: [
        { productId: 'a', quantity: 8 },
        { productId: 'a', quantity: 8 },
      ],
    });
    expect(result).toEqual({
      ok: true,
      lines: [{ productId: 'a', quantity: MAX_PER_LINE }],
    });
  });

  it('ignores any price the client tries to send', () => {
    const result = parseCheckoutRequest({
      lines: [{ productId: 'a', quantity: 1, priceCents: 1 }],
    });
    expect(result).toEqual({ ok: true, lines: [{ productId: 'a', quantity: 1 }] });
  });
});

describe('buildCheckoutQuote', () => {
  const catalogue = [
    product({ id: 'a', name: 'Kibble', priceCents: 1500 }),
    product({ id: 'b', name: 'Chew toy', priceCents: 333, stock: 3 }),
    product({ id: 'gone', stock: 0 }),
  ];

  it('returns null when nothing in the request can be bought', () => {
    expect(
      buildCheckoutQuote(
        [
          { productId: 'unknown', quantity: 1 },
          { productId: 'gone', quantity: 1 },
        ],
        catalogue,
        ORIGIN
      )
    ).toBeNull();
  });

  it('prices every line from the catalogue, not the request', () => {
    const quote = buildCheckoutQuote([{ productId: 'a', quantity: 2 }], catalogue, ORIGIN)!;
    const [kibble] = quote.payload.line_items;
    expect(kibble.quantity).toBe(2);
    expect(kibble.price_data.unit_amount).toBe(1500);
    expect(kibble.price_data.product_data.name).toBe('Kibble');
    expect(kibble.price_data.product_data.metadata).toEqual({ productId: 'a' });
  });

  it('clamps quantities to stock', () => {
    const quote = buildCheckoutQuote([{ productId: 'b', quantity: 9 }], catalogue, ORIGIN)!;
    expect(quote.payload.line_items[0].quantity).toBe(3);
  });

  it('charges exactly the total the cart page shows', () => {
    const lines = [
      { productId: 'a', quantity: 1 },
      { productId: 'b', quantity: 3 },
    ];
    const quote = buildCheckoutQuote(lines, catalogue, ORIGIN)!;
    expect(charged(quote.payload)).toBe(calculateTotals(quote.items).totalCents);
    expect(charged(quote.payload)).toBe(quote.totals.totalCents);
  });

  it('adds tax as its own line, computed on the subtotal', () => {
    // 3 × $3.33 = $9.99 → 7% = 69.93 → 70 cents (69 if rounded per line).
    const quote = buildCheckoutQuote([{ productId: 'b', quantity: 3 }], catalogue, ORIGIN)!;
    const tax = quote.payload.line_items.find(
      (l) => l.price_data.product_data.metadata?.productId === TAX_LINE_ID
    );
    expect(tax?.quantity).toBe(1);
    expect(tax?.price_data.unit_amount).toBe(70);
  });

  it('charges flat shipping below the threshold', () => {
    const quote = buildCheckoutQuote([{ productId: 'a', quantity: 1 }], catalogue, ORIGIN)!;
    const rate = quote.payload.shipping_options[0].shipping_rate_data;
    expect(rate.fixed_amount.amount).toBe(FLAT_SHIPPING_CENTS);
    expect(rate.display_name).toBe('Standard shipping');
  });

  it('ships free at the threshold', () => {
    const quantity = Math.ceil(FREE_SHIPPING_THRESHOLD_CENTS / 1500);
    const quote = buildCheckoutQuote([{ productId: 'a', quantity }], catalogue, ORIGIN)!;
    const rate = quote.payload.shipping_options[0].shipping_rate_data;
    expect(rate.fixed_amount.amount).toBe(0);
    expect(rate.display_name).toBe('Free shipping');
  });

  it('builds return URLs from the origin, tolerating a trailing slash', () => {
    const quote = buildCheckoutQuote(
      [{ productId: 'a', quantity: 1 }],
      catalogue,
      `${ORIGIN}/`
    )!;
    expect(quote.payload.success_url).toBe(
      `${ORIGIN}/checkout/success?session_id={CHECKOUT_SESSION_ID}`
    );
    expect(quote.payload.cancel_url).toBe(`${ORIGIN}/cart?checkout=canceled`);
  });

  it('sends absolute image URLs only when the origin is public https', () => {
    const live = buildCheckoutQuote([{ productId: 'a', quantity: 1 }], catalogue, ORIGIN)!;
    expect(live.payload.line_items[0].price_data.product_data.images).toEqual([
      `${ORIGIN}/images/product-1.jpg`,
    ]);

    const local = buildCheckoutQuote(
      [{ productId: 'a', quantity: 1 }],
      catalogue,
      'http://localhost:3000'
    )!;
    expect(local.payload.line_items[0].price_data.product_data.images).toBeUndefined();
  });
});

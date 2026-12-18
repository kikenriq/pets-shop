import { describe, expect, it } from 'vitest';
import { TAX_LINE_ID } from '@/lib/checkout';
import {
  applyInventory,
  buildOrderFromSession,
  stockDecrements,
  type PaidLine,
} from '@/lib/orders';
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
    stock: 5,
    rating: 4.5,
    reviewCount: 10,
    tags: [],
    featured: false,
    specs: [],
    addedAt: 0,
    ...overrides,
  };
}

describe('applyInventory', () => {
  it('takes price and stock from the database', () => {
    const [p] = applyInventory(
      [product({ id: 'a', priceCents: 1000, stock: 5 })],
      [{ id: 'a', priceCents: 1200, stock: 2 }]
    );
    expect(p.priceCents).toBe(1200);
    expect(p.stock).toBe(2);
  });

  it('treats products the database does not know as out of stock', () => {
    const [p] = applyInventory([product({ id: 'a', stock: 5 })], []);
    expect(p.stock).toBe(0);
  });

  it('keeps the sale badge only while the old price is higher', () => {
    const catalogue = [product({ id: 'a', priceCents: 1500, compareAtCents: 1900 })];
    expect(
      applyInventory(catalogue, [{ id: 'a', priceCents: 1500, stock: 1 }])[0]
        .compareAtCents
    ).toBe(1900);
    expect(
      applyInventory(catalogue, [{ id: 'a', priceCents: 2000, stock: 1 }])[0]
        .compareAtCents
    ).toBeUndefined();
  });

  it('does not mutate the catalogue', () => {
    const catalogue = [product({ id: 'a', stock: 5 })];
    applyInventory(catalogue, [{ id: 'a', priceCents: 100, stock: 0 }]);
    expect(catalogue[0].stock).toBe(5);
  });
});

describe('buildOrderFromSession', () => {
  const lines: PaidLine[] = [
    { productId: 'a', name: 'Kibble', unitAmountCents: 1500, quantity: 2 },
    { productId: 'b', name: 'Toy', unitAmountCents: 333, quantity: 3 },
    { productId: TAX_LINE_ID, name: 'Sales tax (7%)', unitAmountCents: 280, quantity: 1 },
  ];
  // 3000 + 999 = 3999 subtotal; 280 tax; 495 shipping → 4774
  const session = { id: 'cs_test_1', email: 'a@b.test', totalCents: 4774, shippingCents: 495 };

  it('splits the tax line back out of the items', () => {
    const result = buildOrderFromSession(session, lines);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.order).toMatchObject({
      stripeSessionId: 'cs_test_1',
      email: 'a@b.test',
      subtotalCents: 3999,
      taxCents: 280,
      shippingCents: 495,
      totalCents: 4774,
    });
    expect(result.order.items.map((i) => i.productId)).toEqual(['a', 'b']);
  });

  it('refuses totals that do not add up to what Stripe charged', () => {
    expect(buildOrderFromSession({ ...session, totalCents: 4775 }, lines)).toEqual({
      ok: false,
      error: 'total_mismatch',
    });
  });

  it('refuses a session with no products', () => {
    expect(
      buildOrderFromSession({ ...session, totalCents: 280, shippingCents: 0 }, [lines[2]])
    ).toEqual({ ok: false, error: 'no_items' });
  });

  it('accepts free shipping and no tax', () => {
    const result = buildOrderFromSession(
      { id: 'cs_test_2', email: null, totalCents: 3000, shippingCents: 0 },
      [lines[0]]
    );
    expect(result.ok && result.order.taxCents).toBe(0);
  });
});

describe('stockDecrements', () => {
  it('merges repeated lines per product', () => {
    const totals = stockDecrements([
      { productId: 'a', name: 'A', unitAmountCents: 1, quantity: 2 },
      { productId: 'b', name: 'B', unitAmountCents: 1, quantity: 1 },
      { productId: 'a', name: 'A', unitAmountCents: 1, quantity: 3 },
    ]);
    expect(Object.fromEntries(totals)).toEqual({ a: 5, b: 1 });
  });
});

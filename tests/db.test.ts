import { beforeEach, describe, expect, it } from 'vitest';
import { migrateDb, openDb, type Db } from '@/db/client';
import {
  getInventory,
  getOrderBySession,
  recordPaidOrder,
  seedProducts,
} from '@/db/queries';
import { products as catalogue } from '@/data/catalog';
import type { OrderDraft } from '@/lib/orders';

/**
 * Runs the real migrations against an in-memory Postgres (PGlite) for every
 * test, so constraints, transactions and ON CONFLICT behave as in production.
 */
let db: Db;

beforeEach(async () => {
  db = await openDb('pglite:memory');
  await migrateDb(db, 'pglite:memory');
  await seedProducts(db, catalogue);
});

const [first, second] = catalogue;

function draft(overrides: Partial<OrderDraft> = {}): OrderDraft {
  return {
    stripeSessionId: 'cs_test_1',
    email: 'buyer@example.test',
    subtotalCents: first.priceCents * 2,
    shippingCents: 495,
    taxCents: 0,
    totalCents: first.priceCents * 2 + 495,
    items: [
      { productId: first.id, name: first.name, unitAmountCents: first.priceCents, quantity: 2 },
    ],
    ...overrides,
  };
}

const stockOf = async (id: string) =>
  (await getInventory(db)).find((r) => r.id === id)!.stock;

describe('seedProducts', () => {
  it('loads the whole catalogue with its prices and stock', async () => {
    const inventory = await getInventory(db);
    expect(inventory).toHaveLength(catalogue.length);
    expect(inventory.find((r) => r.id === first.id)).toEqual({
      id: first.id,
      priceCents: first.priceCents,
      stock: first.stock,
    });
  });

  it('re-seeding updates prices but never resets stock', async () => {
    await recordPaidOrder(db, draft());
    await seedProducts(db, [{ ...first, priceCents: first.priceCents + 100 }]);
    const row = (await getInventory(db)).find((r) => r.id === first.id)!;
    expect(row.priceCents).toBe(first.priceCents + 100);
    expect(row.stock).toBe(first.stock - 2);
  });
});

describe('recordPaidOrder', () => {
  it('stores the order with its items and decrements stock', async () => {
    const result = await recordPaidOrder(db, draft());
    expect(result).toMatchObject({ created: true, oversold: [] });

    const saved = await getOrderBySession(db, 'cs_test_1');
    expect(saved).toMatchObject({ email: 'buyer@example.test', totalCents: draft().totalCents });
    expect(saved!.items).toEqual([
      expect.objectContaining({ productId: first.id, quantity: 2, unitPriceCents: first.priceCents }),
    ]);
    expect(await stockOf(first.id)).toBe(first.stock - 2);
  });

  it('is idempotent: a repeated webhook does not duplicate or double-decrement', async () => {
    await recordPaidOrder(db, draft());
    expect(await recordPaidOrder(db, draft())).toEqual({ created: false });
    expect(await stockOf(first.id)).toBe(first.stock - 2);
  });

  it('floors stock at zero and reports oversold products', async () => {
    const quantity = second.stock + 3;
    const result = await recordPaidOrder(
      db,
      draft({
        stripeSessionId: 'cs_test_over',
        items: [{ productId: second.id, name: second.name, unitAmountCents: 100, quantity }],
      })
    );
    expect(result).toMatchObject({ created: true, oversold: [second.id] });
    expect(await stockOf(second.id)).toBe(0);
  });

  it('rolls everything back when an item is invalid', async () => {
    await expect(
      recordPaidOrder(
        db,
        draft({
          stripeSessionId: 'cs_test_bad',
          items: [{ productId: first.id, name: first.name, unitAmountCents: 100, quantity: 0 }],
        })
      )
    ).rejects.toThrow();
    expect(await getOrderBySession(db, 'cs_test_bad')).toBeNull();
    expect(await stockOf(first.id)).toBe(first.stock);
  });
});

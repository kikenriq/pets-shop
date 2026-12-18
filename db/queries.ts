import { eq, inArray, sql } from 'drizzle-orm';
import { stockDecrements, type InventoryRow, type OrderDraft } from '@/lib/orders';
import type { Product } from '@/lib/types';
import type { Db } from './client';
import { orderItems, orders, products } from './schema';

export async function getInventory(db: Db): Promise<InventoryRow[]> {
  return db
    .select({ id: products.id, priceCents: products.priceCents, stock: products.stock })
    .from(products);
}

/**
 * Upserts the catalogue. Price and slug follow the code; stock is only set
 * when a product is first inserted, because after that it belongs to the
 * database — re-seeding must never undo real sales.
 */
export async function seedProducts(db: Db, catalogue: Product[]): Promise<number> {
  if (catalogue.length === 0) return 0;
  const rows = await db
    .insert(products)
    .values(
      catalogue.map((p) => ({
        id: p.id,
        slug: p.slug,
        priceCents: p.priceCents,
        stock: p.stock,
      }))
    )
    .onConflictDoUpdate({
      target: products.id,
      set: {
        slug: sql`excluded.slug`,
        priceCents: sql`excluded.price_cents`,
        updatedAt: sql`now()`,
      },
    })
    .returning({ id: products.id });
  return rows.length;
}

export type RecordOrderResult =
  | { created: true; orderId: string; oversold: string[] }
  | { created: false };

/**
 * Stores a paid order and takes its units out of stock, all in one
 * transaction.
 *
 * Idempotent: Stripe retries webhooks, and the unique session id turns a
 * second delivery into a no-op instead of a duplicate order that decrements
 * stock twice.
 *
 * The payment has already happened, so running out of stock cannot block the
 * order. Stock is floored at zero and the affected products are returned as
 * `oversold`, for someone to follow up with the customer.
 */
export async function recordPaidOrder(
  db: Db,
  order: OrderDraft
): Promise<RecordOrderResult> {
  return db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(orders)
      .values({
        stripeSessionId: order.stripeSessionId,
        email: order.email,
        subtotalCents: order.subtotalCents,
        shippingCents: order.shippingCents,
        taxCents: order.taxCents,
        totalCents: order.totalCents,
      })
      .onConflictDoNothing({ target: orders.stripeSessionId })
      .returning({ id: orders.id });

    if (!inserted) return { created: false };

    await tx.insert(orderItems).values(
      order.items.map((item) => ({
        orderId: inserted.id,
        productId: item.productId,
        name: item.name,
        unitPriceCents: item.unitAmountCents,
        quantity: item.quantity,
      }))
    );

    const sold = stockDecrements(order.items);
    // Lock the rows so two orders paid at once cannot both read the same stock.
    const current = await tx
      .select({ id: products.id, stock: products.stock })
      .from(products)
      .where(inArray(products.id, [...sold.keys()]))
      .for('update');

    const oversold: string[] = [];
    for (const row of current) {
      const quantity = sold.get(row.id) ?? 0;
      if (quantity > row.stock) oversold.push(row.id);
      await tx
        .update(products)
        .set({ stock: Math.max(row.stock - quantity, 0), updatedAt: sql`now()` })
        .where(eq(products.id, row.id));
    }

    return { created: true, orderId: inserted.id, oversold };
  });
}

export async function getOrderBySession(db: Db, stripeSessionId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.stripeSessionId, stripeSessionId));
  if (!order) return null;
  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));
  return { ...order, items };
}

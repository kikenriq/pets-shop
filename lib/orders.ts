import { TAX_LINE_ID } from './checkout';
import type { Cents, Product } from './types';

/**
 * Pure order and inventory logic. The database layer (`db/queries.ts`) only
 * reads and writes what these functions decide.
 */

/* ---------------------------------------------------------- inventory ---- */

export interface InventoryRow {
  id: string;
  priceCents: Cents;
  stock: number;
}

/**
 * Overlays live price and stock from the database onto the static catalogue.
 *
 * A product missing from the inventory is treated as out of stock rather than
 * falling back to its catalogue values: once a database is configured it is
 * the authority, and selling something it does not know about would be the
 * one mistake that costs money.
 */
export function applyInventory(
  catalogue: Product[],
  inventory: InventoryRow[]
): Product[] {
  const byId = new Map(inventory.map((row) => [row.id, row]));
  return catalogue.map((product) => {
    const row = byId.get(product.id);
    if (!row) return { ...product, stock: 0 };
    return {
      ...product,
      priceCents: row.priceCents,
      stock: row.stock,
      // A sale badge only makes sense while the old price is still higher.
      compareAtCents:
        product.compareAtCents && product.compareAtCents > row.priceCents
          ? product.compareAtCents
          : undefined,
    };
  });
}

/* ------------------------------------------------------------- orders ---- */

/** One Stripe line item, reduced to what an order needs. */
export interface PaidLine {
  /** From the product metadata set in `buildCheckoutQuote`. */
  productId: string;
  name: string;
  unitAmountCents: Cents;
  quantity: number;
}

export interface PaidSession {
  id: string;
  email: string | null;
  totalCents: Cents;
  shippingCents: Cents;
}

export interface OrderDraft {
  stripeSessionId: string;
  email: string | null;
  subtotalCents: Cents;
  shippingCents: Cents;
  taxCents: Cents;
  totalCents: Cents;
  items: PaidLine[];
}

export type BuildOrderResult =
  | { ok: true; order: OrderDraft }
  | { ok: false; error: 'no_items' | 'total_mismatch' };

/**
 * Turns a paid Checkout Session into an order.
 *
 * The tax travels to Stripe as its own line item, so it is split back out
 * here. Stripe's `amount_total` is what was actually charged; if our own sum
 * disagrees, something upstream is wrong and the caller should alert rather
 * than store numbers that do not add up.
 */
export function buildOrderFromSession(
  session: PaidSession,
  lines: PaidLine[]
): BuildOrderResult {
  const items = lines.filter((l) => l.productId !== TAX_LINE_ID);
  if (items.length === 0) return { ok: false, error: 'no_items' };

  const taxCents = lines
    .filter((l) => l.productId === TAX_LINE_ID)
    .reduce((sum, l) => sum + l.unitAmountCents * l.quantity, 0);
  const subtotalCents = items.reduce(
    (sum, l) => sum + l.unitAmountCents * l.quantity,
    0
  );

  if (subtotalCents + taxCents + session.shippingCents !== session.totalCents) {
    return { ok: false, error: 'total_mismatch' };
  }

  return {
    ok: true,
    order: {
      stripeSessionId: session.id,
      email: session.email,
      subtotalCents,
      shippingCents: session.shippingCents,
      taxCents,
      totalCents: session.totalCents,
      items,
    },
  };
}

/** Units sold per product, merging any repeated lines. */
export function stockDecrements(items: PaidLine[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const item of items) {
    totals.set(item.productId, (totals.get(item.productId) ?? 0) + item.quantity);
  }
  return totals;
}

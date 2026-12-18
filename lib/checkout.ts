import {
  MAX_PER_LINE,
  TAX_RATE,
  calculateTotals,
  resolveCart,
  sanitizeLines,
  type CartItem,
  type CartTotals,
} from './cart';
import type { CartLine, Product } from './types';

/**
 * Pure checkout logic: turning an untrusted request into the exact payload
 * Stripe receives. No Stripe SDK, no network — the route handler only passes
 * the result along, so everything that decides what the customer is charged
 * lives here and is tested.
 *
 * The browser sends product ids and quantities, never prices. Prices, stock
 * limits, shipping and tax are all recomputed from the catalogue on the
 * server, so a tampered request can change what is bought but never what it
 * costs.
 */

/** A cart with more distinct lines than the catalogue has products is not real. */
export const MAX_CHECKOUT_LINES = 50;

export type CheckoutRequestError = 'invalid_body' | 'empty_cart' | 'too_many_lines';

export type ParsedCheckoutRequest =
  | { ok: true; lines: CartLine[] }
  | { ok: false; error: CheckoutRequestError };

/**
 * Validates `{ lines: [{ productId, quantity }] }`.
 *
 * Duplicate product ids are merged before anything else: the reducer never
 * produces them, so they only appear in a hand-made request, where they would
 * otherwise slip past the per-line and stock limits.
 */
export function parseCheckoutRequest(body: unknown): ParsedCheckoutRequest {
  if (typeof body !== 'object' || body === null || !('lines' in body)) {
    return { ok: false, error: 'invalid_body' };
  }

  const raw = (body as { lines: unknown }).lines;
  if (!Array.isArray(raw)) return { ok: false, error: 'invalid_body' };
  if (raw.length > MAX_CHECKOUT_LINES) {
    return { ok: false, error: 'too_many_lines' };
  }

  const merged = new Map<string, number>();
  for (const line of sanitizeLines(raw)) {
    merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
  }

  const lines = [...merged].map(([productId, quantity]) => ({
    productId,
    quantity: Math.min(quantity, MAX_PER_LINE),
  }));

  return lines.length === 0
    ? { ok: false, error: 'empty_cart' }
    : { ok: true, lines };
}

/* ----------------------------------------------------- session payload ---- */

/**
 * The subset of Stripe's `Checkout.SessionCreateParams` this store uses.
 * Declared here so the payload can be built and tested without the SDK; it is
 * structurally assignable to the SDK type in the route handler.
 */
export interface CheckoutLineItem {
  quantity: number;
  price_data: {
    currency: 'usd';
    unit_amount: number;
    product_data: { name: string; images?: string[]; metadata?: Record<string, string> };
  };
}

export interface CheckoutSessionPayload {
  mode: 'payment';
  line_items: CheckoutLineItem[];
  shipping_options: Array<{
    shipping_rate_data: {
      type: 'fixed_amount';
      display_name: string;
      fixed_amount: { amount: number; currency: 'usd' };
    };
  }>;
  shipping_address_collection: { allowed_countries: Array<'US'> };
  success_url: string;
  cancel_url: string;
}

export interface CheckoutQuote {
  items: CartItem[];
  totals: CartTotals;
  payload: CheckoutSessionPayload;
}

export const TAX_LINE_ID = 'sales-tax';

/**
 * Resolves the lines against the catalogue and builds the session payload.
 * Returns null when nothing in the request can actually be bought (unknown
 * ids, sold out) — the caller should answer 400, not open an empty checkout.
 *
 * Invariant (tested): the sum of line items plus shipping equals
 * `calculateTotals(items).totalCents`, so Stripe charges exactly what the cart
 * page showed.
 */
export function buildCheckoutQuote(
  lines: CartLine[],
  catalogue: Product[],
  origin: string
): CheckoutQuote | null {
  const items = resolveCart(lines, catalogue);
  if (items.length === 0) return null;

  const totals = calculateTotals(items);
  const base = origin.replace(/\/$/, '');
  // Stripe downloads product images itself, so only public https URLs help.
  const imageUrl = (path: string) =>
    base.startsWith('https://') ? [`${base}${path}`] : undefined;

  const line_items: CheckoutLineItem[] = items.map(({ product, quantity }) => ({
    quantity,
    price_data: {
      currency: 'usd',
      unit_amount: product.priceCents,
      product_data: {
        name: product.name,
        images: imageUrl(product.images[0]),
        metadata: { productId: product.id },
      },
    },
  }));

  // A flat demo rate on the subtotal, charged as its own line so the Stripe
  // receipt matches the cart page. A real store would use Stripe Tax.
  if (totals.taxCents > 0) {
    line_items.push({
      quantity: 1,
      price_data: {
        currency: 'usd',
        unit_amount: totals.taxCents,
        product_data: {
          name: `Sales tax (${Math.round(TAX_RATE * 100)}%)`,
          metadata: { productId: TAX_LINE_ID },
        },
      },
    });
  }

  return {
    items,
    totals,
    payload: {
      mode: 'payment',
      line_items,
      shipping_options: [
        {
          shipping_rate_data: {
            type: 'fixed_amount',
            display_name:
              totals.shippingCents === 0 ? 'Free shipping' : 'Standard shipping',
            fixed_amount: { amount: totals.shippingCents, currency: 'usd' },
          },
        },
      ],
      shipping_address_collection: { allowed_countries: ['US'] },
      success_url: `${base}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/cart?checkout=canceled`,
    },
  };
}

import { NextResponse, type NextRequest } from 'next/server';
import type Stripe from 'stripe';
import { getDb } from '@/db/client';
import { recordPaidOrder } from '@/db/queries';
import { buildOrderFromSession, type PaidLine } from '@/lib/orders';
import { getStripe } from '@/lib/stripe';

/**
 * POST /api/webhooks/stripe — Stripe's server-to-server notification.
 *
 * The success page is not proof of payment: a customer can close the tab
 * before it loads, or open it by hand. This webhook is the source of truth,
 * so it verifies Stripe's signature against the raw body before trusting
 * anything in it, then records the order.
 *
 * Status codes matter here: a 2xx tells Stripe to stop, anything else makes
 * it retry for days. Recording is idempotent (unique session id), so a 500
 * on a transient database error is the right answer — the retry will land.
 */
export async function POST(request: NextRequest) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: 'webhook_unavailable' }, { status: 503 });
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'missing_signature' }, { status: 400 });
  }

  // The signature covers the exact bytes Stripe sent, so read the raw text —
  // parsing and re-serialising the JSON would invalidate it.
  const payload = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, secret);
  } catch {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 400 });
  }

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object;
    if (session.payment_status === 'paid') {
      try {
        await recordOrder(stripe, session);
      } catch (error) {
        console.error('[webhook] could not record order', session.id, error);
        return NextResponse.json({ error: 'record_failed' }, { status: 500 });
      }
    }
  }

  // Everything else is acknowledged so Stripe does not keep retrying it.
  return NextResponse.json({ received: true });
}

async function recordOrder(stripe: Stripe, session: Stripe.Checkout.Session) {
  const dbPromise = getDb();
  if (!dbPromise) {
    console.info('[webhook] order paid (no database configured)', {
      session: session.id,
      totalCents: session.amount_total,
    });
    return;
  }

  // The event carries totals but not line items; fetch them, with the product
  // expanded so the productId set at checkout comes back in its metadata.
  const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
    limit: 100,
    expand: ['data.price.product'],
  });

  const lines: PaidLine[] = lineItems.data.map((item) => {
    const product = item.price?.product;
    const productId =
      product && typeof product === 'object' && !('deleted' in product && product.deleted)
        ? (product.metadata.productId ?? '')
        : '';
    return {
      productId,
      name: item.description ?? 'Item',
      unitAmountCents: item.price?.unit_amount ?? 0,
      quantity: item.quantity ?? 0,
    };
  });

  const built = buildOrderFromSession(
    {
      id: session.id,
      email: session.customer_details?.email ?? null,
      totalCents: session.amount_total ?? 0,
      shippingCents: session.shipping_cost?.amount_total ?? 0,
    },
    lines
  );
  if (!built.ok) {
    // Retrying will not fix numbers that do not add up; log loudly and ack.
    console.error('[webhook] order rejected', session.id, built.error);
    return;
  }

  const result = await recordPaidOrder(await dbPromise, built.order);
  if (result.created && result.oversold.length > 0) {
    console.warn('[webhook] oversold after payment', session.id, result.oversold);
  }
  console.info('[webhook] order recorded', {
    session: session.id,
    created: result.created,
  });
}

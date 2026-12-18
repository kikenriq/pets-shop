import { NextResponse, type NextRequest } from 'next/server';
import { getStripe } from '@/lib/stripe';

/**
 * POST /api/webhooks/stripe — Stripe's server-to-server notification.
 *
 * The success page is not proof of payment: a customer can close the tab
 * before it loads, or open it by hand. This webhook is the source of truth,
 * so it verifies Stripe's signature against the raw body before trusting
 * anything in it.
 *
 * Orders are not stored yet (Phase 5 adds the database); for now a completed
 * payment is logged, which is where fulfilment will hook in.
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

  let event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, secret);
  } catch {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object;
      if (session.payment_status === 'paid') {
        console.info('[webhook] order paid', {
          session: session.id,
          totalCents: session.amount_total,
        });
      }
      break;
    }
    default:
      // Acknowledge everything else so Stripe does not keep retrying.
      break;
  }

  return NextResponse.json({ received: true });
}

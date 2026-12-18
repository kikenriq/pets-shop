import { NextResponse, type NextRequest } from 'next/server';
import type Stripe from 'stripe';
import { getLiveCatalogue } from '@/db/catalog';
import { buildCheckoutQuote, parseCheckoutRequest } from '@/lib/checkout';
import { getStripe } from '@/lib/stripe';

/**
 * POST /api/checkout — body `{ lines: [{ productId, quantity }] }`.
 * Answers `{ url }` with the Stripe-hosted checkout page to redirect to.
 *
 * All pricing happens in `lib/checkout.ts`, against live price and stock from
 * the database when one is configured; this handler only validates the
 * transport, calls Stripe and maps failures to HTTP status codes.
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  }

  const parsed = parseCheckoutRequest(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  // Return URLs follow the host the customer is actually on, so local dev,
  // deploy previews and production each come back to themselves.
  let catalogue;
  try {
    catalogue = await getLiveCatalogue();
  } catch (error) {
    console.error('[checkout] could not load inventory', error);
    return NextResponse.json({ error: 'checkout_unavailable' }, { status: 503 });
  }

  const quote = buildCheckoutQuote(parsed.lines, catalogue, request.nextUrl.origin);
  if (!quote) {
    return NextResponse.json({ error: 'nothing_available' }, { status: 400 });
  }

  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: 'checkout_unavailable' }, { status: 503 });
  }

  try {
    const params: Stripe.Checkout.SessionCreateParams = quote.payload;
    const session = await stripe.checkout.sessions.create(params);
    if (!session.url) throw new Error('Stripe returned a session without a URL');
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('[checkout] could not create session', error);
    return NextResponse.json({ error: 'stripe_error' }, { status: 502 });
  }
}

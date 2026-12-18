import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, Clock } from 'lucide-react';
import ClearCartOnMount from '@/components/cart/ClearCartOnMount';
import { formatPrice } from '@/lib/format';
import { getStripe } from '@/lib/stripe';

export const metadata: Metadata = {
  title: 'Order confirmed',
  robots: { index: false, follow: false },
};

interface Summary {
  paid: boolean;
  email: string | null;
  totalCents: number | null;
}

/**
 * Asks Stripe for the session rather than trusting the URL: anyone can open
 * /checkout/success by hand, and only a paid session should empty the cart.
 */
async function loadSummary(sessionId: string | undefined): Promise<Summary | null> {
  const stripe = getStripe();
  if (!stripe || !sessionId?.startsWith('cs_')) return null;
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return {
      paid: session.payment_status === 'paid',
      email: session.customer_details?.email ?? null,
      totalCents: session.amount_total,
    };
  } catch {
    return null;
  }
}

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string | string[] }>;
}) {
  const { session_id } = await searchParams;
  const summary = await loadSummary(
    typeof session_id === 'string' ? session_id : undefined
  );
  const paid = summary?.paid ?? false;

  return (
    <div className="mx-auto flex w-[92%] max-w-2xl flex-col items-center gap-6 pb-24 pt-40 text-center">
      {paid && <ClearCartOnMount />}

      <span
        className={`flex size-20 items-center justify-center rounded-full ${
          paid ? 'bg-green-50 text-green-600' : 'bg-brand-50 text-brand-500'
        }`}
      >
        {paid ? (
          <CheckCircle2 className="size-10" aria-hidden="true" />
        ) : (
          <Clock className="size-10" aria-hidden="true" />
        )}
      </span>

      <h1 className="text-3xl font-bold tracking-tight text-ink">
        {paid ? 'Thank you for your order!' : 'We could not confirm this payment'}
      </h1>

      {paid ? (
        <p className="text-ink-muted">
          {summary?.totalCents != null && (
            <>
              We received your payment of{' '}
              <strong className="text-ink">{formatPrice(summary.totalCents)}</strong>.{' '}
            </>
          )}
          {summary?.email
            ? `A receipt is on its way to ${summary.email}.`
            : 'A receipt is on its way to your inbox.'}
        </p>
      ) : (
        <p className="text-ink-muted">
          If you completed checkout, your payment may still be processing. Your
          cart has been kept, so nothing is lost.
        </p>
      )}

      <Link
        href={paid ? '/products' : '/cart'}
        className="rounded-full bg-brand-500 px-8 py-3.5 font-bold text-white transition-colors hover:bg-brand-600"
      >
        {paid ? 'Keep shopping' : 'Back to cart'}
      </Link>
    </div>
  );
}

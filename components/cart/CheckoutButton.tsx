'use client';

import { useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { useCart } from './CartProvider';

const MESSAGES: Record<string, string> = {
  checkout_unavailable: 'Checkout is not configured on this deployment yet.',
  nothing_available: 'The items in your cart are no longer available.',
  stripe_error: 'The payment provider did not respond. Please try again.',
};
const FALLBACK = 'Something went wrong starting checkout. Please try again.';

/**
 * Sends only product ids and quantities — the server prices the order from
 * the catalogue — then hands the browser over to Stripe's hosted page.
 */
export default function CheckoutButton() {
  const { items } = useCart();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lines: items.map(({ product, quantity }) => ({
            productId: product.id,
            quantity,
          })),
        }),
      });
      const data: { url?: string; error?: string } = await response.json();
      if (response.ok && data.url) {
        // Keep the button disabled: the page is about to unload.
        window.location.assign(data.url);
        return;
      }
      setError(MESSAGES[data.error ?? ''] ?? FALLBACK);
    } catch {
      setError(FALLBACK);
    }
    setPending(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={startCheckout}
        disabled={pending || items.length === 0}
        aria-busy={pending}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3.5 font-bold text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Lock className="size-4" aria-hidden="true" />
        )}
        {pending ? 'Redirecting to payment…' : 'Checkout'}
      </button>
      <p role="alert" className="mt-2 min-h-4 text-center text-xs text-red-600">
        {error}
      </p>
      <p className="mt-1 text-center text-xs text-ink-muted">
        Secure payment by Stripe · test mode, use card 4242 4242 4242 4242
      </p>
    </>
  );
}

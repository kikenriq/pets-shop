import 'server-only';
import Stripe from 'stripe';

/**
 * Server-only Stripe client. `server-only` makes any import from a client
 * component a build error, so the secret key cannot end up in the browser.
 *
 * Created lazily so the site still builds and serves every other page when
 * the key is not configured (forks, previews, CI) — only checkout reports
 * that it is unavailable.
 */
let client: Stripe | null = null;

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  // Test mode only: a live key here would take real money from a demo store.
  if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
    throw new Error('STRIPE_SECRET_KEY must be a test-mode key (sk_test_…).');
  }
  client ??= new Stripe(key);
  return client;
}

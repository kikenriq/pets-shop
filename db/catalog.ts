import { products } from '@/data/catalog';
import { applyInventory } from '@/lib/orders';
import type { Product } from '@/lib/types';
import { getDb } from './client';
import { getInventory } from './queries';

/**
 * The catalogue with live price and stock, for anything that charges money.
 *
 * Without DATABASE_URL this is the static catalogue. With it, a failed query
 * throws instead of quietly falling back: selling from stale numbers is worse
 * than asking the customer to try again.
 */
export async function getLiveCatalogue(): Promise<Product[]> {
  const db = getDb();
  if (!db) return products;
  return applyInventory(products, await getInventory(await db));
}

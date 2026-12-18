/**
 * Applies pending migrations, then upserts the catalogue (prices follow the
 * code; existing stock is left alone). Safe to run on every deploy.
 *
 *   npm run db:setup              uses DATABASE_URL from the environment
 */
import { migrateDb, openDb } from '@/db/client';
import { seedProducts } from '@/db/queries';
import { products } from '@/data/catalog';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set — see .env.example.');
    process.exit(1);
  }
  const db = await openDb(url);
  await migrateDb(db, url);
  const count = await seedProducts(db, products);
  console.log(`Migrations applied; ${count} products upserted.`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

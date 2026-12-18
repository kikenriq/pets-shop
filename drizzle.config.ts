import { defineConfig } from 'drizzle-kit';

// Only used to generate SQL migrations from db/schema.ts (`npm run db:generate`).
// Applying them is done by scripts/db-migrate.ts, which also supports PGlite.
export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: './db/migrations',
});

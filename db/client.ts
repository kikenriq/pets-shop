import path from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/** Either driver below; both speak the same Drizzle API. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS_FOLDER = path.join(process.cwd(), 'db', 'migrations');

/**
 * Opens a database from a URL:
 *   postgres://… / postgresql://…   a real server (Neon, Supabase, local)
 *   pglite:./.data/pglite           embedded Postgres on disk, for local dev
 *   pglite:memory                   embedded and in-memory, for tests
 */
export async function openDb(url: string): Promise<Db> {
  if (url.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const target = url.slice('pglite:'.length);
    if (target === 'memory') {
      return drizzle(new PGlite(), { schema }) as unknown as Db;
    }
    // PGlite creates its own folder but not missing parents (e.g. `.data/`).
    const { mkdirSync } = await import('node:fs');
    mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
    const client = new PGlite(target);
    return drizzle(client, { schema }) as unknown as Db;
  }

  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  // Serverless functions are short-lived: keep the pool small and let a
  // pooled connection string (Neon/Supabase "pooler") do the heavy lifting.
  const pool = new Pool({ connectionString: url, max: 3 });
  return drizzle(pool, { schema }) as unknown as Db;
}

export async function migrateDb(db: Db, url: string): Promise<void> {
  if (url.startsWith('pglite:')) {
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: MIGRATIONS_FOLDER });
  } else {
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: MIGRATIONS_FOLDER });
  }
}

let shared: Promise<Db> | null = null;

/**
 * The app's connection, or null when DATABASE_URL is unset — previews, CI and
 * forks then fall back to the static catalogue and simply do not record
 * orders. Reused across requests within one server instance.
 */
export function getDb(): Promise<Db> | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  shared ??= openDb(url);
  return shared;
}

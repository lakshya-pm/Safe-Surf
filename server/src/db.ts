import { readdir, readFile } from 'node:fs/promises';
import type { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export type Row = Record<string, unknown>;
export type Query = <T = Row>(sql: string, params?: unknown[]) => Promise<T[]>;
export type Db = {
  query: Query;
  transaction: <T>(work: (query: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

/** Real Postgres when given an address, otherwise Postgres compiled to WebAssembly. */
export async function openDb(target: { url: string } | { directory: string | null }): Promise<Db> {
  const db = 'url' in target ? openPostgres(target.url) : await openEmbedded(target.directory);
  await migrate(db);
  return db;
}

function openPostgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  // Hosted databases drop idle connections; without a listener that would end the process.
  pool.on('error', (error) => console.error('Idle database connection dropped:', error.message));
  const run = (client: pg.Pool | pg.PoolClient): Query => async <T>(sql: string, params?: unknown[]) => (await client.query(sql, params)).rows as T[];
  return {
    query: run(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await work(run(client));
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function openEmbedded(directory: string | null): Promise<Db> {
  // Loaded only when used, because a hosted server never needs it.
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = directory ? await PGlite.create(directory) : await PGlite.create();
  const run = (client: Pick<PGlite, 'query'>): Query => async <T>(sql: string, params?: unknown[]) => (await client.query<T>(sql, params)).rows;
  return {
    query: run(lite),
    transaction: (work) => lite.transaction((tx) => work(run(tx as unknown as PGlite))) as ReturnType<typeof work>,
    close: () => lite.close(),
  };
}

async function migrate(db: Db) {
  await db.query('create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())');
  const folder = new URL('../migrations/', import.meta.url);
  const done = new Set((await db.query<{ name: string }>('select name from migrations')).map((row) => row.name));
  for (const name of (await readdir(folder)).filter((file) => file.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const sql = await readFile(new URL(name, folder), 'utf8');
    await db.transaction(async (query) => {
      // Two servers starting together take turns, and the second finds the work done.
      await query('select pg_advisory_xact_lock(7236)');
      if ((await query('select 1 from migrations where name = $1', [name])).length) return;
      const plain = sql.replace(/--.*$/gm, '');
      for (const statement of plain.split(';')) if (statement.trim()) await query(statement);
      await query('insert into migrations (name) values ($1)', [name]);
    });
  }
}

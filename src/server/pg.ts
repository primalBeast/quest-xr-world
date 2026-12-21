import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const Pool = pg.Pool ?? (pg as unknown as { default?: { Pool: typeof pg.Pool } }).default?.Pool;
const published = () => (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbPoolUrl?: string;
  dbLocal?: Promise<{ query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }> }>;
};

export function databaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim() ||
    ""
  );
}

export function usingPostgres(): boolean {
  return databaseUrl() !== "" || published();
}

function poolConfig(url: string): pg.PoolConfig {
  let hostname = "";
  let sslmode = "";
  try {
    const parsed = new URL(url);
    hostname = parsed.hostname;
    sslmode = parsed.searchParams.get("sslmode") ?? "";
  } catch {
    hostname = "";
  }
  const local = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  if (local || sslmode === "disable") {
    return { connectionString: url, max: 5 };
  }
  const cleaned = url.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "").replace("?&", "?");
  return {
    connectionString: cleaned,
    max: 5,
    ssl: { rejectUnauthorized: false },
  };
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const url = databaseUrl();
  if (url !== "") {
    if (!Pool) throw new Error("Postgres client is unavailable");
    if (!cache.dbPool || cache.dbPoolUrl !== url) {
      cache.dbPool = new Pool(poolConfig(url));
      cache.dbPoolUrl = url;
    }
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published() && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

async function startLocal(): Promise<{ query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }> }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

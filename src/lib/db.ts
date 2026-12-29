import "server-only";
import postgres from "postgres";

const globals = globalThis as { sql?: postgres.Sql };

/** The shared database connection. It opens on first use, not at build time. */
export function db(): postgres.Sql {
  if (globals.sql) return globals.sql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See README.md.");
  // Supabase's Transaction pooler doesn't support prepared statements.
  // Kept on globalThis so that reloads during `npm run dev` don't open more connections.
  globals.sql = postgres(url, { prepare: false, ssl: "require", max: 5, connect_timeout: 15 });
  return globals.sql;
}

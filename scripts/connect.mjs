import nextEnv from "@next/env";
import postgres from "postgres";

nextEnv.loadEnvConfig(process.cwd(), true);

/** Connects a script to the database in .env.local. */
export function connect() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is missing from .env.local.");
    process.exit(1);
  }
  // The Transaction pooler doesn't support prepared statements.
  return postgres(process.env.DATABASE_URL, { prepare: false, ssl: "require", max: 1 });
}

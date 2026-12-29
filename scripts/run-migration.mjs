// Runs one migration on the database in .env.local, all or nothing.
// Usage: node scripts/run-migration.mjs db/migrations/002_towns_and_approval.sql
import { readFileSync } from "node:fs";
import { connect } from "./connect.mjs";

const file = process.argv[2];
if (!file) {
  console.error("Say which migration to run.");
  process.exit(1);
}
const migration = readFileSync(file, "utf8");
const sql = connect();
try {
  await sql.begin((tx) => tx.unsafe(migration));
  console.log(`Applied ${file}.`);
} catch (error) {
  console.error("Nothing was changed:", error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}

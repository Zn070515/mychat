// Print gateway DB metrics for the soak sampler.

import Database from "better-sqlite3";
import { statSync } from "node:fs";

const path = process.argv[2];
if (!path) {
  console.error("usage: soak-db.mjs <db-path>");
  process.exit(2);
}

const db = new Database(path, { readonly: true });
const messages = db.prepare("select count(*) as c from messages").get().c;
const pending = db.prepare("select count(*) as c from outbox where state = 'pending'").get().c;
const size = statSync(path).size;
db.close();

console.log(JSON.stringify({ messages, pending, size }));

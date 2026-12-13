// Checks that every migration's ledger line carries the hash of the file above its marker.
// `node scripts/migration-hash.mjs --write` fills the hashes in after a migration changes.
// It reads only supabase/migrations/*.sql. It ignores everything below the marker except the
// one ledger insert, so a comment added under the marker does not change the hash.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "supabase/migrations";
const MARKER = "-- ledger: everything above this line is hashed";
const write = process.argv.includes("--write");
let bad = 0;

for (const f of readdirSync(DIR).filter((x) => x.endsWith(".sql")).sort()) {
  const path = join(DIR, f);
  const text = readFileSync(path, "utf8");
  const at = text.indexOf(MARKER);
  if (at < 0) {
    console.error(`${f}: no ledger marker`);
    bad++;
    continue;
  }
  const hash = createHash("sha256").update(text.slice(0, at)).digest("hex");
  const name = f.replace(/\.sql$/, "");
  const want = `insert into public.migration_ledger (name, sha256) values ('${name}', '${hash}');`;
  const tail = text.slice(at);
  const line = tail.split("\n").find((l) => l.startsWith("insert into public.migration_ledger"));
  if (line === want) continue;
  if (write) {
    writeFileSync(path, text.slice(0, at) + tail.replace(line ?? "\u0000", want));
    console.log(`${f}: hash written ${hash.slice(0, 12)}`);
  } else {
    console.error(`${f}: ledger hash is out of date (want ${hash.slice(0, 12)}). Run node scripts/migration-hash.mjs --write`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log("migration hashes ok");

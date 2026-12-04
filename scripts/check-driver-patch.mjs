// Run before every build. `db/index.ts` turns the driver's pipelining off, and
// the stock driver cannot open a transaction that way: a build on an install
// that skipped patches/postgres@*.patch would ship an app whose every
// transactional write fails. Better no deploy than that one.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// The package exports only its entry: cjs/src/index.js, two folders down.
const root = join(dirname(createRequire(import.meta.url).resolve("postgres")), "..", "..");
const reserve = "q.options.onexecute(connection)";
const pipeline = "sent.length < max_pipeline";

const unpatched = ["src/connection.js", "cjs/src/connection.js"].filter((file) => {
  const source = readFileSync(join(root, file), "utf8");
  const at = [source.indexOf(reserve), source.indexOf(pipeline)];
  return at.includes(-1) || at[0] > at[1];
});

if (unpatched.length > 0) {
  console.error(
    `postgres is not patched (${unpatched.join(", ")}): the transaction's connection must be ` +
      "reserved before the pipeline check. Run `pnpm install`; after a driver upgrade re-make " +
      "the patch (docs/TROUBLESHOOTING.md)."
  );
  process.exit(1);
}

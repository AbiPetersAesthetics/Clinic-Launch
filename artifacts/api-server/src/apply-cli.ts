// Applies one money fact the owner has confirmed in chat, the same way an approved card would
// (lib/appliers.ts), and prints what it was before and after. One fact per run (owner, 15 Nov 2026).
// Run: node --env-file=../../.env dist/apply-cli.mjs <spec.json>
import { readFileSync } from "node:fs";
import { applySpec, type ApplySpec } from "./lib/appliers";

const [file] = process.argv.slice(2);
if (!file) { console.error("Give the path to a spec JSON file"); process.exit(1); }
(async () => {
  const spec = JSON.parse(readFileSync(file, "utf8")) as ApplySpec;
  const out = await applySpec(1, spec);
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });

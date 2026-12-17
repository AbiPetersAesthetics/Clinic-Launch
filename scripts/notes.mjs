// Notes left in ALFRED for the runs (lib/work.ts in the api-server). Laptop runs use this; cloud runs
// use the connector's alfred_latest_snapshot("open-notes") and alfred_save_snapshot("note-replies").
// Usage, by full path from any folder:
//   node --env-file=<Clinic-Launch>/.env <Clinic-Launch>/scripts/notes.mjs open [kind]
//   node --env-file=<Clinic-Launch>/.env <Clinic-Launch>/scripts/notes.mjs reply <id> <done|open> "<what you did>" "<run name>"
// A reply with status open keeps the note waiting and tells David what is needed from him.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "..", "lib", "db", "package.json"));
const { Client } = require("pg");
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL missing: run with --env-file"); process.exit(1); }
const [cmd, a, b, c, by] = process.argv.slice(2);
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
if (cmd === "open") {
  const r = await client.query("SELECT data FROM board_snapshots WHERE project_id = 1 AND key = 'open-notes' ORDER BY id DESC LIMIT 1");
  const notes = (r.rows[0]?.data?.notes ?? []).filter((n) => !a || n.kind === a);
  console.log(JSON.stringify({ notes }, null, 1));
} else if (cmd === "reply") {
  if (!a || !c) { console.error("Give the note id, done or open, and the reply"); process.exit(1); }
  if (/[\u2013\u2014]/.test(c)) { console.error("Refused: the reply contains an em or en dash."); process.exit(1); }
  const data = { replies: [{ id: Number(a), status: b === "open" ? "open" : "done", reply: c, by: by || "A laptop run" }] };
  const r = await client.query("INSERT INTO board_snapshots (project_id, key, data) VALUES (1, 'note-replies', $1) RETURNING id", [data]);
  console.log(`Reply to note ${a} saved (snapshot ${r.rows[0].id}); ALFRED applies it within 15 minutes or on the next page load.`);
} else { console.error("Use: open [kind] | reply <id> <done|open> \"<text>\" \"<run>\""); process.exit(1); }
await client.end();

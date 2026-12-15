// Extra tools so the clinic's scheduled tasks can run in the cloud, without David's laptop
// (owner, 15 Dec 2026): the treatment plan app, rivals' public booking pages, and ALFRED.
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import pg from "pg";

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: typeof data === "string" ? data : JSON.stringify(data, null, 1) }] });
const bad = (msg: string) => ({ isError: true, content: [{ type: "text" as const, text: msg }] });
const DASH = /[\u2013\u2014]/;

// ---------------------------------------------------------------- plan app
const PLAN_BASE = "https://www.abipetersskinclinic.co.uk/treatment-plan";

async function planCall(method: string, path: string, body?: unknown) {
  const key = process.env.PLAN_APP_KEY ?? "";
  if (key.length < 32) throw new Error("PLAN_APP_KEY is not set on the connector.");
  if (!path.startsWith("/api/")) throw new Error("Plan app paths start with /api/.");
  const res = await fetch(PLAN_BASE + path, {
    method,
    headers: { "x-automation-key": key, accept: "application/json", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: unknown = text;
  try { json = JSON.parse(text); } catch { /* keep text */ }
  return { status: res.status, body: json };
}

// ---------------------------------------------------------------- rivals
// Public booking systems only, read only. One cookie jar per host, kept in memory, so a page's own
// session and cart carry into its availability requests the way they do in a browser.
const RIVAL_HOSTS = [
  /(^|\.)pabau\.com$/, /(^|\.)fresha\.com$/, /(^|\.)phorest\.com$/, /(^|\.)aesthetidocs\.app$/,
  /(^|\.)that-time\.co\.uk$/, /(^|\.)heygoldie\.com$/, /^portal\.aestheticnursesoftware\.com$/,
  /(^|\.)optimisemedical\.co\.uk$/,
];
const jars = new Map<string, Map<string, string>>();
let lastRival = 0;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

async function rivalFetch(url: string, method: string, headers: Record<string, string>, body?: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !RIVAL_HOSTS.some((r) => r.test(u.hostname))) throw new Error(`Not a rival booking host this tool may read: ${u.hostname}`);
  if (u.hostname === "portal.aestheticnursesoftware.com" && !/^\/(book-online|practitioners\/\d+\/sort-availability)/.test(u.pathname)) {
    throw new Error("Only the public ANS booking pages may be read with this tool.");
  }
  const wait = 1200 - (Date.now() - lastRival);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRival = Date.now();
  const jar = jars.get(u.hostname) ?? new Map<string, string>();
  jars.set(u.hostname, jar);
  const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await fetch(u, {
    method, redirect: "follow", body,
    headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9", ...(cookie ? { cookie } : {}), ...headers },
  });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  const text = await res.text();
  const blocked = res.status === 403 || /cf-chl|challenge-platform|Just a moment\.\.\./i.test(text.slice(0, 5000));
  return { status: res.status, blocked, finalUrl: res.url, contentType: res.headers.get("content-type"), body: text.length > 150000 ? text.slice(0, 150000) + "\n[cut at 150000 characters]" : text };
}

// ---------------------------------------------------------------- ALFRED
let pool: pg.Pool | null = null;
function db() {
  const url = process.env.ALFRED_DATABASE_URL ?? "";
  if (!url) throw new Error("ALFRED_DATABASE_URL is not set on the connector.");
  pool ??= new pg.Pool({ connectionString: url, max: 2 });
  return pool;
}

export function registerExtraTools(server: McpServer) {
  server.tool(
    "plan_api",
    "Call the treatment plan app's API as the clinic's automation (no browser). GET /api/automation/plans (every plan with patient email, phone, items with ids, status, token, views, outcome, lastEmailedAt); GET /api/automation/plans/{id}; GET /api/automation/catalogue?priceKey=winchester|winchesterFounders|bedhampton; POST /api/automation/plans with { planId? | patientId? | patient: {fullName,email,phone,ansClientRef}, priceKey, introNote, items: [{name, price?}] } writes a whole draft exactly as the builder would (derived title, aftercare, review date) and replies with checks and costs, or 422 listing unmatched names; POST /api/plans/{id}/issue issues it (the reply has the token: the patient link is https://www.abipetersskinclinic.co.uk/treatment-plan/p/{token}); POST /api/plans/{id}/outcome { outcome: converted|partial|declined|null, value, note, takenItemIds }; POST /api/plans/{id}/items/{itemId}/collected; GET /api/patients?q=<name or email>; GET /api/skincare, POST /api/skincare, PATCH /api/skincare/{id}. Saves straight away.",
    {
      method: z.enum(["GET", "POST", "PATCH"]),
      path: z.string().startsWith("/api/"),
      body: z.record(z.any()).optional(),
    },
    async ({ method, path, body }) => {
      try { return ok(await planCall(method, path, body)); } catch (e) { return bad(e instanceof Error ? e.message : "Plan app call failed."); }
    },
  );

  server.tool(
    "rival_fetch",
    "Read a rival clinic's PUBLIC online booking page or the JSON its own page script requests (Pabau, Fresha, Phorest, AesthetiDocs, That Time, Goldie, public ANS booking pages, Optimise Medical). Read only: never pick or hold a time, never book or submit details. Cookies are kept per site between calls, so a page's session and cart carry into its availability requests. One request every 1.2 seconds. 'blocked' is true when the site shows a bot check: then mark that clinic carried; never try to get round it.",
    {
      url: z.string().url(),
      method: z.enum(["GET", "POST"]).default("GET"),
      headers: z.record(z.string()).optional(),
      body: z.string().max(20000).optional(),
      reset_cookies: z.boolean().optional(),
    },
    async ({ url, method, headers, body, reset_cookies }) => {
      try {
        if (reset_cookies) jars.delete(new URL(url).hostname);
        return ok(await rivalFetch(url, method, headers ?? {}, body));
      } catch (e) { return bad(e instanceof Error ? e.message : "Fetch failed."); }
    },
  );

  server.tool(
    "alfred_save_snapshot",
    "Save a board's data into ALFRED as its latest snapshot (the same as scripts/push-board.mjs). key is the board, e.g. competitors. data is the whole JSON object.",
    { key: z.string().regex(/^[a-z0-9-]+$/), data: z.record(z.any()) },
    async ({ key, data }) => {
      try {
        if (DASH.test(JSON.stringify(data))) return bad("Refused: the data contains an em or en dash.");
        const r = await db().query("INSERT INTO board_snapshots (project_id, key, data) VALUES (1, $1, $2) RETURNING id, created_at", [key, data]);
        return ok(`ALFRED ${key} snapshot ${r.rows[0].id} saved at ${r.rows[0].created_at.toISOString()}`);
      } catch (e) { return bad(e instanceof Error ? e.message : "Save failed."); }
    },
  );

  server.tool(
    "alfred_latest_snapshot",
    "Read the latest snapshot ALFRED holds for a board (for example last week's competitors).",
    { key: z.string().regex(/^[a-z0-9-]+$/) },
    async ({ key }) => {
      try {
        const r = await db().query("SELECT id, data, created_at FROM board_snapshots WHERE project_id = 1 AND key = $1 ORDER BY created_at DESC LIMIT 1", [key]);
        return ok(r.rows[0] ?? `No ${key} snapshot yet.`);
      } catch (e) { return bad(e instanceof Error ? e.message : "Read failed."); }
    },
  );

  server.tool(
    "alfred_log_run",
    "Log one scheduled run in ALFRED's activity (the same as scripts/log-run.mjs). Always log, even when nothing changed.",
    {
      agent: z.string(), status: z.enum(["ok", "partial", "failed"]), summary: z.string(),
      read: z.array(z.object({ source: z.string(), to: z.string().optional() })).optional(),
      wrote: z.array(z.string()).optional(), proposed: z.number().int().optional(), alerts: z.number().int().optional(),
      started: z.string().optional(),
    },
    async (a) => {
      try {
        if (DASH.test(a.summary)) return bad("Refused: the summary contains an em or en dash.");
        const r = await db().query(
          `INSERT INTO activity (project_id, agent, status, summary, sources, wrote, proposed, alerts, started_at, finished_at)
           VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, NOW()) RETURNING id, finished_at`,
          [a.agent, a.status, a.summary, JSON.stringify(a.read ?? []), JSON.stringify(a.wrote ?? []), a.proposed ?? 0, a.alerts ?? 0, a.started ?? null]);
        return ok(`ALFRED activity ${r.rows[0].id}: ${a.agent} ${a.status}`);
      } catch (e) { return bad(e instanceof Error ? e.message : "Log failed."); }
    },
  );

  server.tool(
    "alfred_propose",
    "Raise a proposal on ALFRED's Today (the same checks as scripts/push-proposal.mjs: no dashes, no prescription-only medicine names, no percentage discounts, no guarantee words; refuses a title rejected in the last 30 days unless evidenceChanged).",
    {
      agent: z.string(), title: z.string(), area: z.enum(["money", "clinic", "ads", "growth"]),
      kind: z.enum(["budget", "pause", "publish", "content", "task", "general"]).default("task"),
      why: z.string().optional(), risk: z.string().optional(), onApproval: z.string().optional(), guard: z.string().optional(),
      expiresAt: z.string().optional(), evidence: z.any().optional(), evidenceChanged: z.boolean().optional(),
    },
    async (p) => {
      try {
        const text = [p.title, p.why, p.risk, p.onApproval, p.guard, JSON.stringify(p.evidence ?? "")].join(" ");
        const POM = /\b(botox|botulinum|azzalure|bocouture|dysport|xeomin|letybo|relfydess|alluzience|vistabel|lidocaine|hyaluronidase|hyalase|tretinoin|isotretinoin|semaglutide|tirzepatide|ozempic|wegovy|mounjaro|saxenda)\b/i;
        if (DASH.test(text) || POM.test(text) || /\b\d+\s?%\s?(off|discount|saving)\b|save\s+\d+\s?%/i.test(text) || /\b(guarantee[ds]?|perfect|flawless|erase[sd]?|pain[- ]free|turn back time)\b/i.test(text)) {
          return bad("Refused: the proposal breaks a copy rule (dash, medicine name, percentage discount or guarantee word).");
        }
        const rej = await db().query("SELECT updated_at FROM proposals WHERE project_id = 1 AND status = 'rejected' AND lower(title) = lower($1) AND updated_at > NOW() - INTERVAL '30 days'", [p.title]);
        if (rej.rows.length && !p.evidenceChanged) return bad(`Refused: "${p.title}" was rejected in the last 30 days.`);
        const r = await db().query(
          `INSERT INTO proposals (project_id, area, kind, agent, title, why, risk, on_approval, guard, sources, evidence, expires_at)
           VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, '[]', $9, $10) RETURNING id`,
          [p.area, p.kind, p.agent, p.title, p.why ?? null, p.risk ?? null, p.onApproval ?? null, p.guard ?? null, p.evidence === undefined ? null : JSON.stringify(p.evidence), p.expiresAt ?? null]);
        return ok(`ALFRED proposal ${r.rows[0].id} saved: "${p.title}"`);
      } catch (e) { return bad(e instanceof Error ? e.message : "Proposal failed."); }
    },
  );
}

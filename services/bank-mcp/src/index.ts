import express from "express";
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { EnableBanking, LinkStore, Link, readState } from "./eb.js";
import { registerTools } from "./tools.js";

const { EB_APP_ID, EB_PRIVATE_KEY, MCP_PATH_KEY, GCP_PROJECT, PUBLIC_URL, LINKS_SECRET = "bank-links", PORT = "8080" } = process.env;
if (!EB_APP_ID || !EB_PRIVATE_KEY || !MCP_PATH_KEY || MCP_PATH_KEY.length < 32 || !GCP_PROJECT || !PUBLIC_URL) {
  console.error("Missing EB_APP_ID, EB_PRIVATE_KEY, MCP_PATH_KEY (32+ characters), GCP_PROJECT or PUBLIC_URL.");
  process.exit(1);
}

const eb = new EnableBanking(EB_APP_ID, EB_PRIVATE_KEY);
const store = new LinkStore(GCP_PROJECT, LINKS_SECRET);
const callbackUrl = `${PUBLIC_URL.replace(/\/$/, "")}/linked`;

// The connector is only reachable at /mcp/<key>; the key is a long random secret in Secret Manager.
const keyOk = (k: string) => {
  const a = Buffer.from(k), b = Buffer.from(MCP_PATH_KEY);
  return a.length === b.length && timingSafeEqual(a, b);
};

const page = (title: string, body: string) => `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{margin:0;font:17px/1.5 system-ui,sans-serif;color:#1F2A44;background:#fff}main{max-width:520px;margin:0 auto;padding:40px 20px}h1{font-size:26px;margin:0 0 12px}li{margin:4px 0}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/", (_req, res) => res.status(404).end());

// Where the bank sends David back after he approves. The signed state proves the link was started
// by this connector; the one-time code becomes a session, saved to the linked banks list.
app.get("/linked", async (req, res) => {
  const st = readState<{ bank: string; psu_type: string }>(String(req.query.state ?? ""), MCP_PATH_KEY);
  if (!st) return res.status(400).send(page("Link not recognised", "<p>This link has expired or did not come from ALFRED. Ask Claude to start it again.</p>"));
  if (req.query.error || !req.query.code) return res.status(400).send(page("Not linked", `<p>The bank did not approve the link${req.query.error ? ` (${esc(req.query.error)})` : ""}. Nothing was saved.</p>`));
  try {
    const s = await eb.call<any>("POST", "/sessions", { code: String(req.query.code) });
    const link: Link = {
      session_id: s.session_id, bank: st.bank, psu_type: st.psu_type,
      valid_until: s.access?.valid_until, linked_at: new Date().toISOString(),
      accounts: (s.accounts || []).map((a: any) => ({ uid: a.uid, name: a.name || a.product || a.details, currency: a.currency, ref: a.account_id?.iban || a.account_id?.other?.identification })),
    };
    const links = (await store.all()).filter((l) => l.bank !== link.bank || l.psu_type !== link.psu_type);
    await store.save([...links, link]);
    const names = link.accounts.map((a) => `<li>${esc(a.name || "Account")}${a.ref ? ` ending ${esc(String(a.ref).slice(-4))}` : ""}</li>`).join("");
    res.send(page(`${esc(link.bank)} is linked`, `<p>ALFRED can now read these balances, read only:</p><ul>${names || "<li>No accounts returned</li>"}</ul><p>Consent ends ${esc(link.valid_until?.slice(0, 10))}. You can close this page.</p>`));
  } catch {
    console.error("Link exchange failed");
    res.status(502).send(page("Not linked", "<p>The bank approved, but saving the link failed. Ask Claude to try again.</p>"));
  }
});

app.all("/mcp/:key", async (req, res) => {
  if (!keyOk(req.params.key)) return res.status(404).end();
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").end();
  const server = new McpServer({ name: "bank", version: "1.0.0" });
  registerTools(server, eb, store, { stateKey: MCP_PATH_KEY, callbackUrl });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    // Log the fact, never the request or bank data.
    console.error("MCP request failed");
    if (!res.headersSent) res.status(500).end();
  }
});

app.listen(Number(PORT), () => console.log(`bank-mcp listening on ${PORT}`));

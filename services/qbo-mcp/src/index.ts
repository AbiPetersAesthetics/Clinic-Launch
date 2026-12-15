import express from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Qbo } from "./qbo.js";
import { registerTools } from "./tools.js";

const { QBO_CLIENT_ID, QBO_CLIENT_SECRET, MCP_PATH_KEY, PUBLIC_URL, GCP_PROJECT, PORT = "8080" } = process.env;
if (!QBO_CLIENT_ID || !QBO_CLIENT_SECRET || !MCP_PATH_KEY || MCP_PATH_KEY.length < 32 || !PUBLIC_URL || !GCP_PROJECT) {
  console.error("Missing QBO_CLIENT_ID, QBO_CLIENT_SECRET, MCP_PATH_KEY, PUBLIC_URL or GCP_PROJECT.");
  process.exit(1);
}

const qbo = new Qbo(GCP_PROJECT, QBO_CLIENT_ID, QBO_CLIENT_SECRET, `${PUBLIC_URL}/oauth/callback`);
const keyOk = (k: string) => { const a = Buffer.from(k), b = Buffer.from(MCP_PATH_KEY); return a.length === b.length && timingSafeEqual(a, b); };
const states = new Map<string, number>();

const app = express();
app.use(express.json({ limit: "2mb" }));
app.get("/", (_req, res) => res.status(404).end());

// One-off sign-in to QuickBooks: /connect/<key> sends you to Intuit, which comes back to /oauth/callback.
app.get("/connect/:key", (req, res) => {
  if (!keyOk(req.params.key)) return res.status(404).end();
  const state = randomBytes(16).toString("hex");
  states.set(state, Date.now() + 10 * 60 * 1000);
  res.redirect(qbo.authUrl(state));
});

app.get("/oauth/callback", async (req, res) => {
  const { code, state, realmId } = req.query as Record<string, string>;
  const exp = state ? states.get(state) : undefined;
  states.delete(state);
  if (!code || !realmId || !exp || exp < Date.now()) return res.status(400).send("This sign-in link has expired. Open the /connect link again.");
  try {
    await qbo.exchangeCode(code, realmId);
    res.send("<p style='font:16px system-ui;padding:24px'>QuickBooks is connected. You can close this tab.</p>");
  } catch {
    console.error("QuickBooks code exchange failed");
    res.status(500).send("QuickBooks sign-in failed. Try the /connect link again.");
  }
});

app.all("/mcp/:key", async (req, res) => {
  if (!keyOk(req.params.key)) return res.status(404).end();
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").end();
  const server = new McpServer({ name: "quickbooks", version: "1.0.0" });
  registerTools(server, qbo);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    console.error("MCP request failed");
    if (!res.headersSent) res.status(500).end();
  }
});

app.listen(Number(PORT), () => console.log(`qbo-mcp listening on ${PORT}`));

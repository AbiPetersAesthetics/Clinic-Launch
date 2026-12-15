import express from "express";
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { PlansClient } from "./plans.js";
import { registerTools } from "./tools.js";

const {
  PLANS_AGENT_TOKEN,
  MCP_PATH_KEY,
  PLANS_BASE_URL = "https://www.abipetersskinclinic.co.uk/treatment-plan",
  PORT = "8080",
} = process.env;
if (!PLANS_AGENT_TOKEN || PLANS_AGENT_TOKEN.length < 32 || !MCP_PATH_KEY || MCP_PATH_KEY.length < 32) {
  console.error("Missing PLANS_AGENT_TOKEN or MCP_PATH_KEY (32+ characters each).");
  process.exit(1);
}

const plans = new PlansClient(PLANS_BASE_URL.replace(/\/+$/, ""), PLANS_AGENT_TOKEN);

// Claude custom connectors take a URL. The connector is only reachable at /mcp/<key>, where the
// key is a long random secret held in Secret Manager. Anything else gets a plain 404.
const keyOk = (k: string) => {
  const a = Buffer.from(k), b = Buffer.from(MCP_PATH_KEY);
  return a.length === b.length && timingSafeEqual(a, b);
};

const app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/", (_req, res) => res.status(404).end());

app.all("/mcp/:key", async (req, res) => {
  if (!keyOk(req.params.key)) return res.status(404).end();
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").end();
  const server = new McpServer({ name: "plans", version: "1.0.0" });
  registerTools(server, plans);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    // Log the fact, never the request body (it can hold patient details).
    console.error("MCP request failed");
    if (!res.headersSent) res.status(500).end();
  }
});

app.listen(Number(PORT), () => console.log(`plans-mcp listening on ${PORT}`));

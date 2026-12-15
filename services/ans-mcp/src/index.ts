import express from "express";
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { AnsClient } from "./ans.js";
import { registerTools } from "./tools.js";
import { registerExtraTools } from "./extra.js";

const { ANS_EMAIL, ANS_PASSWORD, MCP_PATH_KEY, PORT = "8080" } = process.env;
if (!ANS_EMAIL || !ANS_PASSWORD || !MCP_PATH_KEY || MCP_PATH_KEY.length < 32) {
  console.error("Missing ANS_EMAIL, ANS_PASSWORD or MCP_PATH_KEY (32+ characters).");
  process.exit(1);
}

// One ANS session shared by every request, so the server signs in once, not per call.
const ans = new AnsClient(ANS_EMAIL, ANS_PASSWORD);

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
  const server = new McpServer({ name: "ans", version: "1.0.0" });
  registerTools(server, ans);
  registerExtraTools(server);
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

app.listen(Number(PORT), () => console.log(`ans-mcp listening on ${PORT}`));

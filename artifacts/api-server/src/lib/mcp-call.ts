// Calls a tool on one of the clinic's own remote MCP servers (the ANS connector and the Gmail
// connector for abi@) over streamable HTTP, the same way Claude's connectors do. The servers are
// stateless, so each call is one JSON-RPC request. The full URLs include their secret path key
// and live only in Render's environment: ANS_MCP_URL and GMAIL_ABI_MCP_URL.

export class McpUnavailable extends Error {}

export function mcpUrl(name: "ans" | "gmailAbi"): string | null {
  const v = name === "ans" ? process.env.ANS_MCP_URL : process.env.GMAIL_ABI_MCP_URL;
  return v && /^https:\/\//.test(v) ? v : null;
}

export async function callMcpTool(server: "ans" | "gmailAbi", tool: string, args: Record<string, unknown>): Promise<any> {
  const url = mcpUrl(server);
  if (!url) throw new McpUnavailable(server === "ans" ? "ANS_MCP_URL is not set on Render" : "GMAIL_ABI_MCP_URL is not set on Render");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name: tool, arguments: args } }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`${server} connector returned ${res.status}`);
  const raw = await res.text();
  // Streamable HTTP may answer as JSON or as an event stream with one "data:" line.
  const line = raw.trim().startsWith("{") ? raw : (raw.split("\n").filter((l) => l.startsWith("data:")).pop() ?? "").slice(5);
  const msg = JSON.parse(line);
  if (msg.error) throw new Error(msg.error.message ?? "connector error");
  const result = msg.result ?? {};
  const text = (result.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
  if (result.isError) throw new Error(text || "connector error");
  try { return JSON.parse(text); } catch { return text; }
}

import { XMLParser } from "fast-xml-parser";
import { fetchDocument } from "../security/documents";
export const nseUrls = [
  "https://mcp.nseindia.in/cmmkt/mcp",
  "https://mcp.nseindia.in/bhavcopy/cm/mcp",
];
export const sebi = "https://www.sebi.gov.in/sebirss.xml";
export async function discover(url: string) {
  if (!nseUrls.includes(url)) throw Error("Unknown MCP endpoint");
  try {
    return await openConnection(url);
  } catch (error) {
    const transient =
      error instanceof Error &&
      (["TimeoutError", "TypeError"].includes(error.name) ||
        /^MCP returned 5\d\d$/.test(error.message));
    if (!transient) throw error;
    return openConnection(url);
  }
}
async function openConnection(url: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  let nextId = 0;
  async function rpc(method: string, params: unknown) {
    const id = ++nextId;
    const r = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw Error("MCP returned " + r.status);
    const sid = r.headers.get("mcp-session-id");
    if (sid) headers["mcp-session-id"] = sid;
    const body = await r.text();
    const msg = JSON.parse(
      body.startsWith("event:") || body.startsWith("data:")
        ? body
            .split("\n")
            .find((s) => s.startsWith("data:"))!
            .slice(5)
        : body,
    );
    if (msg.id !== id || msg.error || !msg.result)
      throw Error("MCP protocol error");
    return msg.result;
  }
  await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "SignalCourt", version: "1.0" },
  });
  const initialized = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "notifications/initialized",
    }),
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!initialized.ok) throw Error("MCP returned " + initialized.status);
  await initialized.body?.cancel();
  const list = await rpc("tools/list", {});
  const tools = list.tools as {
    name: string;
    inputSchema: { properties: Record<string, unknown>; required: string[] };
  }[];
  async function readTool(name: string, args: Record<string, unknown>) {
    const allowed = [
      "get_stock_history",
      "get_index_history",
      "get_corporate_actions",
      "get_bulk_quote",
      "cm_get_data_status",
    ];
    const tool = tools.find((t) => t.name === name);
    if (
      !allowed.includes(name) ||
      !tool ||
      Object.keys(args).some((k) => !(k in tool.inputSchema.properties)) ||
      tool.inputSchema.required.some((k) => !(k in args))
    )
      throw Error("Read-only provider schema unavailable");
    const result = await rpc("tools/call", { name, arguments: args });
    if (
      result.isError ||
      !Array.isArray(result.content) ||
      !result.content.length
    )
      throw Error("NSE returned no usable content");
    return result.content as { type: string; text: string }[];
  }
  return {
    tools,
    readTool,
    async sample() {
      return readTool("get_bulk_quote", { symbols: ["RELIANCE"] });
    },
  };
}
export async function bulletin() {
  const { data } = await fetchDocument(sebi, [sebi]);
  const xml = new XMLParser({ processEntities: false }).parse(data.toString());
  const items = xml?.rss?.channel?.item ?? xml?.["rdf:RDF"]?.item;
  if (!Array.isArray(items) || !items.length)
    throw Error("RSS returned no entries");
  return items
    .slice(0, 8)
    .map((x: Record<string, string>) => ({
      title: String(x.title || "").slice(0, 220),
      url: String(x.link || ""),
      published: String(x.pubDate || x["dc:date"] || ""),
      provider: "SEBI RSS",
    }))
    .filter((x) => x.title && /^https:\/\/(www\.)?sebi\.gov\.in\//.test(x.url));
}

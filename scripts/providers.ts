import "dotenv/config";
import { discover, nseUrls, bulletin } from "../backend/src/providers/external";
let failed = false;
for (const url of nseUrls)
  try {
    const m = await discover(url);
    console.log(url, m.tools.length + " discovered tools");
    for (const t of m.tools.filter((t) =>
      [
        "get_corporate_actions",
        "get_index_history",
        "get_stock_history",
        "get_bulk_quote",
        "cm_get_data_status",
      ].includes(t.name),
    ))
      console.log(t.name, JSON.stringify(t.inputSchema));
    if (m.tools.some((t) => t.name === "get_bulk_quote")) {
      const sample = await m.sample();
      console.log(
        "Private read-only quote response verified:",
        sample.length,
        "content block(s). No quote values retained.",
      );
    }
  } catch (e) {
    failed = true;
    console.error(url, (e as Error).message);
  }
try {
  const entries = await bulletin();
  console.log("SEBI RSS", entries.length, "current linked headlines");
} catch (e) {
  failed = true;
  console.error("SEBI RSS", (e as Error).message);
}
if (failed) process.exitCode = 1;

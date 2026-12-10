import "dotenv/config";
import { readiness } from "../backend/src/services/readiness";
import { writeFile } from "node:fs/promises";
const result = await readiness();
await writeFile("docs/live-readiness.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.checks.some((c) => c.status === "FAILED") ? 1 : 0);

import "dotenv/config";
import {investigate} from "../backend/src/providers/investigation";
import {searchHealth} from "../backend/src/providers/tavily";
import {writeFile} from "node:fs/promises";
const r=await investigate("Infosys quarterly revenue results 2026","INFY");
const report={at:new Date().toISOString(),scope:"Search discovery and original safe-fetch only; no snippet used as proof",attempts:r.attempts,documents:r.documents.map(d=>({url:d.url,title:d.title,published:d.published,characters:d.text.length,hash:d.hash,threats:d.threats})),health:{lastSuccess:searchHealth.lastSuccess,lastError:searchHealth.lastError,requests:searchHealth.requests,ms:searchHealth.ms}};
await writeFile("docs/tavily-smoke.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));

import "dotenv/config";
import {writeFile,readFile} from "node:fs/promises";
import {snapshot} from "../backend/src/providers/market";
import {marketRouter} from "../backend/src/providers/commercial";
import {stats} from "../backend/src/quant/statistics";
import {seedEvidence} from "../backend/src/evidence/firewall";
import {fetchDocument} from "../backend/src/security/documents";
const s=await snapshot("INFY");
const report={at:new Date().toISOString(),mode:s.mode,provider:s.provider,symbol:s.symbol,sessions:s.rows.length,firstSession:s.rows[0].date,lastSession:s.rows.at(-1)!.date,last:s.rows.at(-1),identity:s.metadata,statistics:stats(s.rows),filings:s.documents.map(d=>({ref:d.ref,published:d.published,period:d.fact.period,passage:d.passage})),admission:seedEvidence(s).map(e=>({source:e.source,status:e.status,reasons:e.reasons})),router:marketRouter.status()};
await writeFile("docs/blocking-market-check.json",JSON.stringify(report,null,2));console.log(JSON.stringify({snapshotAccepted:true,provider:s.provider,sessions:s.rows.length,last:s.rows.at(-1),filings:s.documents.length}));
const old=JSON.parse(await readFile("docs/tavily-smoke.json","utf8"));
const urls=old.attempts.filter((s:string)=>s.startsWith("https://www.infosys.com/")).map((s:string)=>s.split(" · ")[0]);
const probes=[];
for(const url of urls){try{const r=await fetchDocument(url,[url]);probes.push({url,status:"RETRIEVED",pdf:r.pdf,bytes:r.data.length})}catch(e){probes.push({url,status:"FAILED",reason:(e as Error).message})}}
await writeFile("docs/blocking-source-diagnosis.json",JSON.stringify({at:new Date().toISOString(),probes},null,2));console.log(JSON.stringify(probes));
process.env.PORT="5187";process.env.HOST="127.0.0.1";process.env.COOKIE_SECURE="false";
await import("../backend/src/server");

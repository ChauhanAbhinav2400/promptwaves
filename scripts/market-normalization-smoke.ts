import "dotenv/config";
import {bharatSnapshot,indianData} from "../backend/src/providers/commercial";
import {validateSnapshot} from "../backend/src/providers/market-router";
import {writeFile} from "node:fs/promises";
const checks=[];
for(const symbol of ["INFY","RELIANCE"] as const){
 try{const s=await bharatSnapshot(symbol);let freshness="WORKING";try{validateSnapshot(s,symbol)}catch{freshness="STALE_OR_INCOMPLETE"}
 checks.push({provider:"bharatstock",symbol,status: freshenessFix(freshness),rows:s.rows.length,lastSession:s.rows.at(-1)?.date,identityVerified:!!s.metadata?.isin,convention:s.metadata?.convention,filings:s.documents.length,scope:"Internal adapter verification only; no permission flag changed or price values retained"})}
 catch(e){checks.push({provider:"bharatstock",symbol,status:"FAILED",category:(e as Error).name==="ZodError"?"SCHEMA_MISMATCH":(e as Error).message})}
}
try{const r=await indianData("RELIANCE");checks.push({provider:"indianapi",status:"PARTIAL",rows:r.history.length,capability:r.capability})}catch(e){checks.push({provider:"indianapi",status:"FAILED",category:(e as Error).name==="ZodError"?"SCHEMA_MISMATCH":(e as Error).message})}
function freshenessFix(s:string){return s}
await writeFile("docs/market-normalization-smoke.json",JSON.stringify({at:new Date().toISOString(),checks},null,2));console.log(JSON.stringify(checks));

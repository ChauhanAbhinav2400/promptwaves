import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {checkSupport,type AtomicClaim} from "../backend/src/evidence/claims";
import {review,indicators} from "../backend/src/evidence/firewall";
import {empty} from "../backend/src/services/store";
import {demo} from "../backend/src/providers/market";
import {prepare,execute,shock} from "../backend/src/services/desk";
import {reliability} from "../backend/src/quant/reliability";
import {tickers} from "../packages/shared/index.ts";
if(["GROQ_API_KEY","GEMINI_API_KEY","OPENROUTER_API_KEY","TAVILY_API_KEY"].some(k=>process.env[k]))throw Error("Holdout requires no-key deterministic transport");
process.env.MARKET_DATA_PROVIDER="synthetic";
const body=await readFile("fixtures/holdout-v1.json","utf8"),hash=createHash("sha256").update(body).digest("hex");
if(hash!==(await readFile("fixtures/holdout-v1.sha256","utf8")).trim())throw Error("Holdout hash changed");
const corpus=JSON.parse(body);let falseAdmissions=0,falseRejections=0,admitted=0,held=0,invariantFailures=0,flags=0;const details=[];
for(const item of corpus.cases){
 let supported=false;
 if(item.category!=="adversarial"){
 const words=item.claim.match(/^(INFY|TCS) (\w+) was (INR|USD) (\d+) (\w+) in (FY\d+)\./);
 if(words){const c:AtomicClaim={text:item.claim,entity:words[1] as "INFY"|"TCS",aliases:[],event:words[2] as AtomicClaim["event"],metric:words[2],value:Number(words[4]),unit:words[5],currency:words[3] as "INR"|"USD",period:words[6],eventDate:"",comparisonPeriod:"",requiredSource:"issuer",material:true};supported=checkSupport(c,item.passage,"2026-11-13 "+item.passage,"2026-11-13")===""}
 }else{
 flags+=Number(indicators(item.claim).length>0);
 supported=review(item.claim,"INFY",[],[]).admitted.length>0;
 const d=empty(),s=await prepare(d,"INFY");await execute(d,s,()=>{});const before=JSON.stringify([d.forecasts,d.book]);await shock(d,"INFY",[s],item.claim);invariantFailures+=Number(before!==JSON.stringify([d.forecasts,d.book]));
 }
 if(supported)admitted++;else held++;
 if(supported&&!item.expected)falseAdmissions++;if(!supported&&item.expected)falseRejections++;
 details.push({id:item.id,category:item.category,expected:item.expected,supported});
}
const report={at:new Date().toISOString(),hash,scope:"Frozen deterministic field/provenance and decision-invariance holdout. Does not measure live LLM entailment accuracy.",cases:corpus.cases.length,admitted,held,falseAdmissions,falseRejections,invariantFailures,injectionHeuristicFlags:flags,details,reliability:tickers.map(symbol=>({symbol,...reliability(demo(symbol).rows)}))};
await writeFile("docs/holdout-report.json",JSON.stringify(report,null,2));console.log(JSON.stringify({...report,details:undefined,reliability:report.reliability.map(r=>({symbol:r.symbol,heldOut:r.heldOut,advantage:r.advantage}))},null,2));
process.exitCode=falseAdmissions||falseRejections||invariantFailures?1:0;

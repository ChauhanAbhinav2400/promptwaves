import "dotenv/config";
import {z} from "zod";
import {generate,aiRouter} from "../backend/src/agents/adapters";
import {routingEvents,type ProviderId} from "../backend/src/agents/router";
import {writeFile} from "node:fs/promises";
const checks=[];
for(const provider of ["groq","gemini","openrouter"] as ProviderId[]){
 const start=Date.now();
 try{const r=await generate({role:"Connectivity",system:'Return JSON with status "ready".',input:{check:"structured output"},schema:z.object({status:z.literal("ready")}).strict(),providers:[provider],cache:false,maxTokens:512});checks.push({provider,status:"WORKING",audit:r.audit,ms:Date.now()-start})}
 catch(e){checks.push({provider,status:"FAILED",error:(e as Error).message,ms:Date.now()-start})}
}
const report={at:new Date().toISOString(),checks,health:aiRouter.health(),events:routingEvents};
await writeFile("docs/ai-provider-smoke.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));

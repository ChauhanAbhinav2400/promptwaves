import "dotenv/config";
import {writeFile} from "node:fs/promises";
import {adapters} from "../backend/src/agents/adapters";
import {choiceSchema} from "../backend/src/agents/court";
const checks=[];
for(const a of adapters.filter(a=>a.id!=="groq")){
 const t=Date.now();
 try{
 const r=await a.generate({role:"Contract compatibility",system:'Return only JSON. Choose evidence E-1, key revenue, qualification disclosure, sufficient true. Do not invent any identifiers.',input:{evidence:[{id:"E-1",key:"revenue",passage:"Synthetic training observation only."}]},schema:choiceSchema,maxTokens:2048},AbortSignal.timeout(45000));
 const parsed=(()=>{try{return choiceSchema.safeParse(JSON.parse(r.content)).success}catch{return false}})();
 checks.push({provider:a.id,model:r.model,tokens:r.tokens,characters:r.content.length,valid:parsed,ms:Date.now()-t,requestId:r.requestId});
 }catch(e){const x=e as {name?:string;status?:number;code?:number;cause?:{name?:string};kind?:string};checks.push({provider:a.id,error:{name:x.name,status:x.status,code:x.code,cause:x.cause?.name,kind:x.kind},ms:Date.now()-t})}
}
await writeFile("docs/backup-contract-smoke.json",JSON.stringify({at:new Date().toISOString(),checks},null,2));console.log(JSON.stringify(checks));

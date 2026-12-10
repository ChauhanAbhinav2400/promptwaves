import 'dotenv/config';import fs from 'node:fs';import {adapters} from '../backend/src/agents/adapters';import {choiceSchema} from '../backend/src/agents/court';
process.env.OPENROUTER_MODEL='nvidia/nemotron-3.5-super-vl:free';
const report=JSON.parse(fs.readFileSync('docs/final-live-ICICIBANK.json','utf8'));const evidence=report.view.desk.evidence.filter((e:any)=>e.symbol==='ICICIBANK'&&e.eligible&&e.fact);
const task={role:'Forensic',system:'Return only JSON {id,key,qualification:"disclosure",sufficient:true}. Select one supplied evidence ID and its exact fact key. No additional fields.',input:{evidence:evidence.map((e:any)=>({id:e.id,fact:e.fact}))},schema:choiceSchema,maxTokens:1024};
const wire=await adapters.find(a=>a.id==='openrouter')!.generate(task,AbortSignal.timeout(35000));
let result:any;try{const parsed=choiceSchema.parse(JSON.parse(wire.content));result={valid:evidence.some((e:any)=>e.id===parsed.id&&e.fact.key===parsed.key),choice:parsed};}catch{result={valid:false,shape:wire.content.length===0?'empty':wire.content.startsWith('```')?'markdown-fenced':wire.content.startsWith('{')?'object-like':'other',characters:wire.content.length}}
fs.writeFileSync('docs/final-openrouter-contract.json',JSON.stringify({model:wire.model,tokens:wire.tokens,result},null,2));console.log(JSON.stringify({model:wire.model,tokens:wire.tokens,result}));

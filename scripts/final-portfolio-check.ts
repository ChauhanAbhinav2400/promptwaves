import "dotenv/config";
import {request} from "@playwright/test";
import {writeFile} from "node:fs/promises";
const api=await request.newContext({baseURL:"http://127.0.0.1:5188",storageState:".data/final-browser.json",extraHTTPHeaders:{"X-Judge-Code":process.env.JUDGE_ACCESS_CODE!,"X-Research-Context":"market"}});
async function get(path:string){const r=await api.get('/api/'+path);if(!r.ok())throw Error(path+': '+r.status());return r.json()}
async function post(path:string,data:unknown){const r=await api.post('/api/'+path,{data});if(!r.ok())throw Error(path+': '+r.status());return r.json()}
const before=await get('portfolio');
const allocations=[];
for(const symbol of ['INFY','HDFCBANK','ICICIBANK'])allocations.push({symbol,auto:await post('portfolio/allocate',{symbol,target:'auto'}),oversized:await post('portfolio/allocate',{symbol,target:0.5})});
const stress=[];
for(const scope of ['market','sector','rates'])stress.push({scope,result:await post('portfolio/stress',{scope,target:'Financials',shock:-0.2})});
const after=await get('portfolio');
const desk=await get('desk/INFY');
const routing=await get('providers/routing');
await writeFile('docs/final-portfolio-check.json',JSON.stringify({before,allocations,stress,after,integrity:desk.integrity},null,2));
await writeFile('.data/final-routing-after.json',JSON.stringify(routing,null,2));
await writeFile('.data/final-persistence-before.json',JSON.stringify(desk.desk));
console.log(JSON.stringify({allocations,stress,integrity:desk.integrity,marketRequests:routing.marketRequests.length}));
await api.dispose();

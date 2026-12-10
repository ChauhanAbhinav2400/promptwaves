import "dotenv/config";
import {writeFile} from "node:fs/promises";
const checks:unknown[]=[];
function shape(x:unknown,depth=0):unknown{
 if(depth>4)return Array.isArray(x)?"array":typeof x;
 if(Array.isArray(x))return {count:x.length,item:x.length?shape(x[0],depth+1):null};
 if(x&&typeof x==="object")return Object.fromEntries(Object.entries(x).slice(0,60).map(([k,v])=>[k,shape(v,depth+1)]));
 return typeof x;
}
const requests=[
 ["indianapi","https://stock.indianapi.in/stock?name=RELIANCE",process.env.INDIAN_API_KEY],
 ["indianapi","https://stock.indianapi.in/historical_data?stock_name=RELIANCE&period=1yr&filter=price",process.env.INDIAN_API_KEY],
 ["indianapi","https://stock.indianapi.in/historical_data?symbol=RELIANCE&period=1yr&filter=price",process.env.INDIAN_API_KEY],
 ["bharatstock","https://bharatstockapi.com/v1/stocks/RELIANCE",process.env.BHARATSTOCK_API_KEY],
 ["bharatstock","https://bharatstockapi.com/v1/stocks/RELIANCE/prices?page_size=2",process.env.BHARATSTOCK_API_KEY],
 ["bharatstock","https://bharatstockapi.com/v1/indices/NIFTY%2050/prices?page_size=2",process.env.BHARATSTOCK_API_KEY]
];
for(const [provider,url,key] of requests){const start=Date.now();
 if(!key){checks.push({provider,url,status:"UNCONFIGURED"});continue}
 try{const r=await fetch(url!,{headers:{"X-API-Key":key},signal:AbortSignal.timeout(15000),redirect:"error"}),j=await r.json();
 checks.push({provider,url,status:r.status,ms:Date.now()-start,shape:shape(j),hasError:!!(j.error||j.detail||j.message),quotaHeaders:Object.fromEntries([...r.headers].filter(([k])=>/ratelimit|retry-after/.test(k)))});
 }catch{checks.push({provider,url,status:"NETWORK_OR_FORMAT_FAILURE",ms:Date.now()-start})}
}
const report={at:new Date().toISOString(),scope:"Private capability smoke only; no price values retained; deployment permissions unchanged",checks};
await writeFile("docs/market-provider-smoke.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));

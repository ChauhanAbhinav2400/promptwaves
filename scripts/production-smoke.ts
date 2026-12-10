import {spawn} from "node:child_process";
import {writeFile} from "node:fs/promises";
const code="isolated-production-smoke",port=5189;
const child=spawn(process.execPath,["--import","tsx","backend/src/server.ts","--production"],{windowsHide:true,env:{...process.env,NODE_ENV:"production",HOST:"127.0.0.1",PORT:String(port),MARKET_DATA_PROVIDER:"synthetic",GROQ_API_KEY:"",GEMINI_API_KEY:"",OPENROUTER_API_KEY:"",TAVILY_API_KEY:"",MONGODB_URI:"",JUDGE_ACCESS_CODE:code,COOKIE_SECURE:"true"},stdio:["ignore","pipe","pipe"]});
const checks:Record<string,boolean>={};
try{
 await new Promise<void>((ok,fail)=>{const t=setTimeout(()=>fail(Error("Startup timed out")),15000);child.stdout.on("data",b=>{if(String(b).includes("listening")){clearTimeout(t);ok()}});child.once("exit",()=>{clearTimeout(t);fail(Error("Server exited"))})});
 const base="http://127.0.0.1:"+port;
 checks.health=(await fetch(base+"/api/health")).ok;
 checks.assets=(await (await fetch(base)).text()).includes('<div id="root">');
 checks.accessGate=(await fetch(base+"/api/watchlist")).status===401;
 const r=await fetch(base+"/api/watchlist",{headers:{"x-judge-code":code}});
 checks.authorizedAccess=r.ok;checks.secureCookie=/; Secure/i.test(r.headers.get("set-cookie")||"");checks.httpOnlyCookie=/; HttpOnly/i.test(r.headers.get("set-cookie")||"");
 const result={at:new Date().toISOString(),scope:"Actual npm-start entry module; synthetic/no-key; loopback bind (Render 0.0.0.0 configuration inspected separately) and explicit port; HTTP request verifies secure-cookie attribute, not hosted TLS",checks};
 await writeFile("docs/production-smoke.json",JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 if(Object.values(checks).some(v=>!v))process.exitCode=1;
}finally{child.kill()}


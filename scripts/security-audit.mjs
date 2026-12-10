import {readFile,readdir,writeFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {parse} from "dotenv";
const local=parse(await readFile(".env")),secrets=Object.entries(local).filter(([k,v])=>/KEY$|URI$|TOKEN$|ACCESS_CODE$/.test(k)&&v.length>=8).map(([k,v])=>({key:k,value:v}));
const findings=[];let count=0;
async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){const path=dir+"/"+e.name;if(["node_modules",".git",".data","test-results","playwright-report",".env"].includes(e.name))continue;if(e.isDirectory())await walk(path);else if(/\.(?:ts|tsx|js|mjs|json|md|yaml|yml|html|css|example|txt)$/.test(path)||["Dockerfile",".gitignore",".dockerignore"].includes(e.name)){const s=await readFile(path,"utf8");count++;for(const k of secrets)if(s.includes(k.value))findings.push({file:path,credential:k.key})}}}
await walk(".");
const h=spawnSync("git",["-c","safe.directory="+process.cwd().replaceAll("\\","/"),"log","-p","--all","--"],{encoding:"utf8",maxBuffer:20*1024*1024,windowsHide:true});
const historyFindings=secrets.filter(k=>h.stdout?.includes(k.value)).map(k=>k.key);
const patterns=[/gsk_[A-Za-z0-9]{30,}/g,/sk-or-v1-[A-Za-z0-9]{30,}/g,/mongodb\+srv:\/\/[^:\s]+:[^@\s]+@/g];
const historicalPatterns=patterns.map(p=>(h.stdout?.match(p)||[]).length);
const report={at:new Date().toISOString(),filesScanned:count,scope:"Exact configured credential comparison in source, docs, tests and built client; Git text history plus common credential patterns. No secret values logged.",findings,historyScanned:h.status===0,historyFindings,historicalPatternMatches:historicalPatterns,rotation:"Cannot prove provider-side rotation. Earlier exposed credentials still require revocation/rotation if not already completed."};
await writeFile("docs/security-audit.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));process.exitCode=findings.length||historyFindings.length||historicalPatterns.some(Boolean)?1:0;

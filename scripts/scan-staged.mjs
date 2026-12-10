import fs from 'node:fs';import {execFileSync} from 'node:child_process';import {parse} from 'dotenv';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:30000000,windowsHide:true});
const secrets=Object.entries(parse(fs.readFileSync('.env'))).filter(([k,v])=>/KEY$|URI$|TOKEN$|ACCESS_CODE$/.test(k)&&v.length>=8);
const files=git('diff','--cached','--name-only','--diff-filter=ACMR').trim().split('\n').filter(Boolean);const hits=[];
for(const p of files){if(/(^|\/)(\.env|\.data|node_modules)(\/|$)|docs\/screenshots\/live-|docs\/demo\.webm/.test(p))hits.push({file:p,kind:'private path'});const t=git('show',':'+p);for(const [k,v] of secrets)if(t.includes(v))hits.push({file:p,kind:k});for(const re of [/gsk_[A-Za-z0-9]{30,}/,/sk-or-v1-[A-Za-z0-9]{30,}/,/mongodb\+srv:\/\/[^\s:]+:[^\s@]+@/])if(re.test(t))hits.push({file:p,kind:'credential pattern'});}
console.log(JSON.stringify({stagedFiles:files.length,findings:hits}));if(hits.length)process.exitCode=1;

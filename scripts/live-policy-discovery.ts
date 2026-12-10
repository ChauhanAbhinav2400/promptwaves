import 'dotenv/config';import {investigate} from '../backend/src/providers/investigation';import {writeFile} from 'node:fs/promises';
const r=await investigate('RBI repo rate December 2026','INFY');await writeFile('.data/judging-policy.json',JSON.stringify(r,null,2));console.log(JSON.stringify({documents:r.documents.map(d=>({url:d.url,title:d.title,chars:d.text.length})),attempts:r.attempts}));

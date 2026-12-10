import 'dotenv/config';
import {writeFile} from 'node:fs/promises';
import {investigate} from '../backend/src/providers/investigation';
const r=await investigate('https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64162','INFY');
await writeFile('.data/judging-regulatory-document.json',JSON.stringify(r,null,2));
console.log(JSON.stringify({documents:r.documents.map(d=>({url:d.url,title:d.title,published:d.published,chars:d.text.length,threats:d.threats})),attempts:r.attempts}));
process.env.PORT='5187';process.env.HOST='127.0.0.1';process.env.COOKIE_SECURE='false';
await import('../backend/src/server');

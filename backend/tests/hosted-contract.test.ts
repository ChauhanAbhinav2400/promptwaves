import {it,expect,vi,afterEach} from 'vitest';
import request from 'supertest';
import {selectionSchema,resolveSelection,bankingMetrics} from '../src/agents/court';
import {seedEvidence} from '../src/evidence/firewall';
import {demo} from '../src/providers/market';
import {createApp} from '../src/routes/api';
import {AIRouter,ProviderError,researchRun} from '../src/agents/router';
import {z} from 'zod';
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks()});
const ev=seedEvidence(demo('INFY')).filter(e=>e.eligible),cutoff=new Date().toISOString();
const choice=(id:string)=>({id,qualification:'sample' as const,sufficient:true});
it('resolves canonical Infosys and banking keys without asking the model for a key',()=>{
 for(const key of ['revenue',...bankingMetrics] as const){const e={...ev[0],fact:{...ev[0].fact!,key}};const schema=selectionSchema([e]);expect(schema.parse(choice(e.id))).not.toHaveProperty('key');expect(resolveSelection(choice(e.id),[e],cutoff).key).toBe(key);expect(schema.safeParse({...choice(e.id),key}).success).toBe(false)}
});
it('rejects unknown, excluded, tampered, late records and invalid qualifications',()=>{
 expect(()=>resolveSelection(choice('unknown'),ev,cutoff)).toThrow('Unknown');
 for(const patch of [{eligible:false},{status:'QUARANTINED'},{passage:'changed'},{retrieved:'9999-01-01'}])expect(()=>resolveSelection(choice(ev[0].id),[{...ev[0],...patch} as typeof ev[0]],cutoff)).toThrow();
 expect(()=>resolveSelection({...choice(ev[0].id),qualification:'invented' as any},ev,cutoff)).toThrow();
});
it('restricts Judge selection and accepted IDs to cited supplied evidence',()=>{
 const supplied=[ev[0]],schema=selectionSchema(supplied,true);
 expect(schema.safeParse({...choice(ev[1].id),accepted:[ev[1].id]}).success).toBe(false);
 expect(()=>resolveSelection({...choice(ev[0].id),accepted:[ev[1].id]},supplied,cutoff,true)).toThrow();
 expect(resolveSelection({...choice(ev[0].id),accepted:[ev[0].id]},supplied,cutoff,true).key).toBe(ev[0].fact!.key);
});
it('logs sanitized schema failures and keeps HTTP status and run correlation',async()=>{
 const log=vi.spyOn(console,'info').mockImplementation(()=>{});let calls=0;
 const r=new AIRouter([{id:'groq',model:()=> 'test',configured:()=>true,freeEligible:()=>true,generate:async()=>({content:++calls===1?'"do-not-log-this-response"':'{"ok":true}',model:'test',requestId:'request',tokens:1})}]);
 await researchRun.run('run-123',()=>r.generate({role:'Bull',input:{},system:'',schema:z.object({ok:z.boolean()}).strict()}));
 const lines=log.mock.calls.map(x=>x[0]).join('');expect(lines).toContain('run-123');expect(lines).toContain('SCHEMA_OR_EVIDENCE');expect(lines).not.toContain('do-not-log-this-response');
 const auth=new AIRouter([{id:'openrouter',model:()=> 'test',configured:()=>true,freeEligible:()=>true,generate:async()=>{throw new ProviderError('AUTH',0,401,'INVALID_OR_MISSING_CREDENTIAL')}}]);
 await expect(auth.generate({role:'Bear',input:{},system:'',schema:z.object({})})).rejects.toThrow();expect(log.mock.calls.map(x=>x[0]).join('')).toContain('"httpStatus":401');
});
it('bounds Render proxy trust and ignores spoofed leftmost entries; local defaults unchanged',async()=>{
 vi.stubEnv('RENDER','true');const app=createApp();app.get('/proxy-test',(q,r)=>r.json({ip:q.ip}));expect(app.get('trust proxy')).toBe(1);
 const r=await request(app).get('/proxy-test').set('X-Forwarded-For','1.2.3.4, 203.0.113.9');expect(r.body.ip).toBe('203.0.113.9');
 vi.stubEnv('RENDER','');expect(createApp().get('trust proxy')).toBe(false);
});

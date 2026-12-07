import express from 'express'; import cors from 'cors'; import dotenv from 'dotenv'; import { fileURLToPath } from 'node:url';
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
import { MemoryStore, MySqlStore } from './store.js'; import { DIRECTIONS, MODES, createJunctionState, ingestTelemetry, requestDirection, scoreDirection, tickTransition } from './domain.js';
const app=express(); app.use(cors()); app.use(express.json());
const useMemory=process.env.USE_IN_MEMORY !== 'false'; const store=useMemory ? new MemoryStore() : new MySqlStore({host:process.env.MYSQL_HOST,port:process.env.MYSQL_PORT,database:process.env.MYSQL_DATABASE,user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD,ssl:{rejectUnauthorized:true} });
const locks=new Map(); const withLock=(id, fn)=>{ const prior=locks.get(id)||Promise.resolve(); const current=prior.then(fn,fn); locks.set(id,current.catch(()=>{})); return current; };
const autoAckTimers = new Map();
const audit=async(s,eventType,details={})=>store.addAudit({junctionId:s.id,eventType,direction:s.activeDirection,mode:s.mode,details});
function scheduleAutomaticAck(state) {
  if (!['AUTOMATIC', 'EMERGENCY'].includes(state.mode) || state.controllerStatus !== 'ONLINE') return;
  if (Object.keys(state.desiredSignals).every(direction => state.desiredSignals[direction] === state.actualSignals[direction])) return;
  if (autoAckTimers.has(state.id)) return;
  const timer = setTimeout(async () => {
    autoAckTimers.delete(state.id);
    await withLock(state.id, async () => {
      const latest = await store.getJunction(state.id);
      if (!latest || !['AUTOMATIC', 'EMERGENCY'].includes(latest.mode) || latest.controllerStatus !== 'ONLINE') return;
      if (Object.keys(latest.desiredSignals).every(direction => latest.desiredSignals[direction] === latest.actualSignals[direction])) return;
      const next = { ...latest, actualSignals: { ...latest.desiredSignals }, updatedAt: new Date().toISOString() };
      await store.saveJunction(next);
      await audit(next, 'CONTROLLER_AUTO_ACK', { simulator: true });
    });
  }, 250);
  autoAckTimers.set(state.id, timer);
}
async function evolve(s){
  let next = s;
  const previousTransition = s.transition;
  if (next.mode === 'MANUAL' && next.manualExpiresAt && Date.now() >= new Date(next.manualExpiresAt).getTime()) {
    next = { ...next, mode: 'AUTOMATIC', manualExpiresAt: null };
    await store.saveJunction(next);
    await audit(next, 'MANUAL_OVERRIDE_EXPIRED');
  }
  next = tickTransition(next);
  if (next.queues) {
    next = { ...next, waits: Object.fromEntries(DIRECTIONS.map(direction => [direction, next.queues[direction] > 0 ? (next.waits[direction] || 0) + 0.5 : 0])) };
  }
  if (next.mode === 'AUTOMATIC' && !next.transition && next.controllerStatus === 'ONLINE') {
    const candidate = [...DIRECTIONS]
      .filter(direction => next.queues[direction] > 0)
      .sort((left, right) => scoreDirection(next, right) - scoreDirection(next, left))[0];
    if (candidate && candidate !== next.activeDirection) {
      next = requestDirection(next, candidate, { mode: 'AUTOMATIC' });
      await audit(next, 'AUTOMATIC_PHASE_REQUESTED', { direction: candidate, score: scoreDirection(next, candidate) });
    }
  }
  if(next!==s){
    await store.saveJunction(next);
    const stageChanged = next.transition?.stage !== previousTransition?.stage || (!next.transition && previousTransition);
    if (stageChanged) await audit(next, `TRANSITION_${next.transition?.stage || 'GREEN'}`);
  }
  scheduleAutomaticAck(next);
  return next;
}
app.get('/api/health',(req,res)=>res.json({ok:true, persistence:useMemory?'memory':'mysql'}));
app.get('/api/junctions',async(req,res)=>res.json(await store.listJunctions()));
app.post('/api/junctions',async(req,res)=>{ const id=String(req.body.id||'').toLowerCase().replace(/[^a-z0-9-]/g,'-'); if(!id||!req.body.name) return res.status(400).json({error:'id and name are required'}); if(await store.getJunction(id)) return res.status(409).json({error:'junction already exists'}); const s=createJunctionState(id,req.body.name); await store.saveJunction(s); await audit(s,'JUNCTION_CREATED'); res.status(201).json(s); });
app.get('/api/junctions/:id',async(req,res)=>{const s=await store.getJunction(req.params.id); if(!s)return res.status(404).json({error:'junction not found'}); res.json(await evolve(s));});
app.post('/api/telemetry/events',async(req,res)=>{const e=req.body; const required=['event_id','vehicle_id','vehicle_type','direction','sequence_no','timestamp','junction_id']; if(required.some(k=>e[k]===undefined)||!['VEHICLE_ARRIVED','VEHICLE_CLEARED'].includes(e.event_type)||!DIRECTIONS.includes(e.direction)||!['EMERGENCY','TRUCK','FORKLIFT','EMPLOYEE_VEHICLE'].includes(e.vehicle_type)||!Number.isInteger(e.sequence_no))return res.status(400).json({error:'malformed telemetry payload'}); const s=await store.getJunction(e.junction_id); if(!s)return res.status(404).json({error:'junction not found'}); const result=await withLock(s.id,async()=>{if(await store.hasEvent(e.event_id))return {duplicate:true,state:s}; const ing=ingestTelemetry(s,e); await store.saveEvent(e); if(!ing.accepted){await audit(s,'TELEMETRY_OUT_OF_ORDER',{event:e});return {duplicate:false,outOfOrder:true,state:s};} let next=ing.state; if(e.vehicle_type==='EMERGENCY'&&e.event_type==='VEHICLE_ARRIVED'){next=requestDirection(next,e.direction,{mode:'EMERGENCY',emergency:true});} await store.saveJunction(next); await audit(next,e.event_type,{event:e}); return {state:next};}); res.status(result.duplicate?200:201).json({accepted:!result.duplicate&&!result.outOfOrder,duplicate:!!result.duplicate,outOfOrder:!!result.outOfOrder,state:result.state}); });
app.post('/api/junctions/:id/commands',async(req,res)=>{const s=await store.getJunction(req.params.id); if(!s)return res.status(404).json({error:'junction not found'}); const {command,direction,expiresInMinutes=30}=req.body; try{const next=await withLock(s.id,async()=>{let n=s; if(command==='MANUAL_GREEN_REQUEST'){if(!DIRECTIONS.includes(direction))throw Error('direction required'); n=requestDirection({...s,mode:'MANUAL',manualExpiresAt:new Date(Date.now()+expiresInMinutes*60000).toISOString()},direction,{mode:'MANUAL'});} else if(command==='RETURN_TO_AUTOMATIC'){n={...s,mode:'AUTOMATIC',manualExpiresAt:null};} else throw Error('unsupported command'); await store.saveJunction(n); await audit(n,command,{direction}); return n;}); res.json(next);}catch(err){res.status(400).json({error:err.message});}});
app.post('/api/controller/ack',async(req,res)=>{const s=await store.getJunction(req.body.junction_id); if(!s)return res.status(404).json({error:'junction not found'}); const delayMs=Math.max(0,Math.min(Number(req.body.delayMs)||0,10000)); if(delayMs) await new Promise(resolve=>setTimeout(resolve,delayMs)); const result=await withLock(s.id,async()=>{let n={...s}; const status=req.body.status; if(!['ACK','NACK','OFFLINE'].includes(status))throw Error('status must be ACK, NACK, or OFFLINE'); n.controllerStatus=status==='ACK'?'ONLINE':status; if(status==='ACK')n.actualSignals={...n.desiredSignals}; if(status==='NACK'||status==='OFFLINE'){n.mode='FAIL_SAFE';n.actualSignals=Object.fromEntries(DIRECTIONS.map(d=>[d,'RED']));} await store.saveJunction(n); await audit(n,`CONTROLLER_${status}`,{delayMs}); return n;}); res.json(result);});
app.get('/api/junctions/:id/history',async(req,res)=>res.json(await store.history(req.params.id,req.query)));
export default app;

const start = async () => {
  await store.init();

  if (process.env.VERCEL) return;

  setInterval(async () => {
    for (const s of await store.listJunctions()) {
      await withLock(s.id, async () => evolve(await store.getJunction(s.id)));
    }
  }, 500);

  app.listen(process.env.PORT || 4000, () => {
    console.log(`Bay Interlock API listening on ${process.env.PORT || 4000}`);
  });
};

start().catch(err => {
  console.error(err);
  if (!process.env.VERCEL) process.exit(1);
});

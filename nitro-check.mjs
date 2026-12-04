import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import * as physics from './physics.mjs';
import * as courses from './courses.mjs';
import * as sync from './driver-sync.mjs';
import {copySnapshot} from './snapshot.mjs';

const {newRun,inputStep,tick,NITRO_CAPACITY_MS,CURRENT_PHYSICS_VERSION}=physics;
const config=[0,0,0,0],spec=[1,3,5];
const car=(type='gt',version=7)=>newRun(0,'00ff','测试',config,spec,version,type);
for(const [version,hash] of [[3,'d419470192d649ed25c4ff6cd43b0dda9e7823c6e46cd7f3d8ac2432dbd75d32'],
 [4,'dfc8ff9872ef7210f0fcdab3bef766f2551d28370456280068f73ae1076ae7d0']]){
 const old=car('gt',version);old.keys=[1,0,0];
 while(!old.done&&old.t<240)tick(old,inputStep(old));
 assert.equal(createHash('sha256').update(JSON.stringify(old.trace)).digest('hex'),hash);
}
for(const [type,hash] of [['gt','a5afa3c45d8d63bb47b4429e7c1a541a62dc7404c611ff9cb338f087c778a167'],
 ['rally','59fe79e00082acc60195f8f3ffbb9750d3c37a2dcec095c226ecec51096d3945']]){
 for(const version of [5,7]){
  const unchanged=car(type,version);unchanged.keys=[1,0,0,1];
  while(!unchanged.done&&unchanged.t<240)tick(unchanged,inputStep(unchanged));
  assert.equal(createHash('sha256').update(JSON.stringify(unchanged.trace)).digest('hex'),hash);
 }
}
for(const type of ['classic','prototype'])assert.throws(()=>car(type,5),/车型无效/);

const measurements=[];
for(const type of ['gt','rally']){
 const straight=car(type);Object.assign(straight,{bots:[],d:2000,keys:[1,0,0,0]});
 while(!straight.done)tick(straight);
 const corner=car(type);Object.assign(corner,{bots:[],d:320,v:28,gear:4,keys:[1,0,1,0]});
 for(let i=0;i<35;i++)tick(corner,.01);
 measurements.push({type,straightKmh:straight.v*3.6,wetYawRate:corner.yawRate,wetLateralAccel:corner.lateralAccel});
}
assert(measurements[0].straightKmh>measurements[1].straightKmh+8);
assert(measurements[1].wetYawRate>measurements[0].wetYawRate*1.10);
assert(measurements[1].wetLateralAccel>measurements[0].wetLateralAccel*1.10);
const handling={};
for(const type of ['gt','classic','prototype']){
 const maneuver=(v,d,keys)=>Object.assign(car(type),{d,v,keys,gear:4,bots:[]});
 const brake=maneuver(43,2100,[0,1,0,0]);
 while(brake.v>22)tick(brake,.01);
 const dryCorner=maneuver(44,2100,[1,0,1,0]);
 for(let i=0;i<35;i++)tick(dryCorner,.01);
 const turn=maneuver(28,400,[1,0,1,0]);
 for(let i=0;i<10;i++)tick(turn,.01);
 const initialLock=turn.steer;
 for(let i=0;i<10;i++)tick(turn,.01);
 handling[type]={brakingMetres:brake.d-2100,cornerLateralAccel:dryCorner.lateralAccel,initialLock,nextLock:turn.steer-initialLock};
}
assert(handling.classic.initialLock<handling.gt.initialLock*.8);
assert(handling.classic.nextLock>handling.classic.initialLock*1.08);
assert(handling.prototype.brakingMetres<handling.gt.brakingMetres*.85);
assert(handling.prototype.cornerLateralAccel>handling.gt.cornerLateralAccel*1.3);

const referee=car('rally'),coasting=car('rally');sync.enableControls(referee);
const predictor=sync.makePrediction(sync.raceFrame(referee),0,0);
for(const [ms,keys] of [[0,[0,0,0,1]],[500,[0,1,0,1]],[1000,[0,0,0,0]],[1500,[1,0,0,1]]]){
 predictor.controls(keys,ms);
 const packet=predictor.packet();sync.receiveControls(referee,packet,ms);sync.receiveControls(referee,packet,ms);
 sync.advanceRun(referee,ms+360);sync.advanceRun(coasting,ms);
 const predicted=predictor.display(ms);
 assert.equal(predicted.nitroMs,referee.nitroMs);
 assert.equal(predicted.d,referee.d);
 predictor.accept(sync.raceFrame(referee,true),ms);
 if(ms===500){assert(referee.v>coasting.v+.5);assert.equal(referee.nitroMs,4500)}
 if(ms===1500)assert.equal(referee.nitroMs,4500);
}
const grouped=structuredClone(referee);
for(let i=0;i<100;i++)tick(grouped);
sync.advanceRun(referee,6860);
assert.equal(referee.nitroMs,0);assert.equal(referee.nitroActive,false);
assert.equal(referee.d,grouped.d);assert.equal(referee.nitroMs,grouped.nitroMs);

function checkReplay(record,replay){
 assert.equal(record.carType,replay.carType);assert.ok([7,CURRENT_PHYSICS_VERSION].includes(replay.physicsVersion));
 const sim=newRun(0,record.id,record.driver,record.config,record.spec,replay.physicsVersion,replay.carType,replay.courseId,replay.grades);
 let index=0;
 while(!sim.done&&sim.t<240){
  while(index<replay.inputs.length&&replay.inputs[index][0]<=sim.t)sim.keys=replay.inputs[index++].slice(1);
  tick(sim,inputStep(sim));
 }
 assert.equal(sim.sectors[1],record.total);
 assert.equal(JSON.stringify(sim.trace),JSON.stringify(replay.trace));
 assert.equal(physics.rank(sim),record.rank);
 assert(replay.inputs.some(e=>e.length===5&&e[4]===1));
 assert(replay.trace.some(p=>p[10]<NITRO_CAPACITY_MS&&p[11]===1));
}

const adapter=fs.readFileSync(new URL('./practice.js',import.meta.url),'utf8');
// This retired practice adapter uses the historical v7 five-second tank.
const dependencies={...physics,...sync,...courses,CURRENT_PHYSICS_VERSION:7},storage=new Map();
const localStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
let wall=Date.now();
class PracticeDate extends Date {static now(){return wall}}
const loadPractice=new Function(...Object.keys(dependencies),'Date','localStorage',adapter+';return makePractice()');
const openPractice=()=>loadPractice(...Object.values(dependencies),PracticeDate,localStorage);
let practice=openPractice();
const request=(route,body)=>practice(route,{wallet:'A',...body});
await assert.rejects(request('start',{car:1,carType:'unknown'}),/车型无效/);
const opening=await request('start',{car:1,carType:'classic',controlStream:true});
assert.equal(opening.carType,'classic');assert.equal(opening.nitroMs,NITRO_CAPACITY_MS);
await request('drive',{id:opening.id,changes:[[1,0,1,0,0,1]]});
wall=opening.ms+2000;
const moving=await request('drive',{id:opening.id,changes:[]});
assert.equal(moving.nitroMs,3360);
practice=openPractice();
const resumed=await request('start',{car:0,carType:'gt',controlStream:true});
assert.equal(resumed.id,opening.id);assert.equal(resumed.carType,'classic');assert.equal(resumed.nitroMs,3360);
wall=opening.ms+150000;
await request('drive',{id:opening.id,changes:[]});
const practiceRecord=await request('finish',{id:opening.id});
practice=openPractice();
checkReplay(practiceRecord,await request('replay',{id:opening.id}));
console.log(JSON.stringify({measurements,handling,practiceSeconds:practiceRecord.total,legacyTracesVerified:[3,4,5]}));

// Optional wall-clock integration through the HTTP referee and a fresh Ganache copy.
if(process.argv.includes('--evm')){
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-nitro-'));
 copySnapshot(fileURLToPath(new URL('./demo-seed/',import.meta.url)),data);
 const socket=net.createServer();
 await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
 const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 Object.assign(process.env,{RAINPORT_LEDGER:'evm',RAINPORT_DATA:data,PORT:String(port),RPC_PORT:'0',UWS_USE_FALLBACK:'1'});
 const {launch}=await import('./server.mjs');const game=await launch({showcase:false});
 try{
  async function post(wallet,route,body){
   const reply=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({wallet,...body})});
   const result=await reply.json();if(!reply.ok)throw Error(result.error);return result;
  }
  async function enter(wallet,car,carType){
   const start=await post(wallet,'start',{car,carType,controlStream:true});
   const {id}=start;assert.equal(start.carType,carType);assert.equal(start.nitroMs,0);
   await post(wallet,'drive',{id,changes:[[1,0,1,0,0,0]]});
   return {wallet,id,carType};
  }
  await assert.rejects(post('A','start',{car:1,carType:'unknown'}),/车型无效/);
  const entries=await Promise.all([enter('A',1,'classic'),enter('B',0,'prototype')]);
  await delay(15600);
  await Promise.all(entries.map(async({wallet,id,carType})=>{
   const primed=await post(wallet,'drive',{id,changes:[]});
   assert.equal(primed.nitroMs,NITRO_CAPACITY_MS);
   await post(wallet,'drive',{id,changes:[[2,primed.t,1,0,0,1]]});await delay(900);
   const moving=await post(wallet,'drive',{id,changes:[]});
   assert(moving.nitroActive&&moving.nitroMs>0&&moving.nitroMs<NITRO_CAPACITY_MS);
   const retry=await post(wallet,'start',{car:0,carType:'gt',controlStream:true});
   assert.equal(retry.id,id);assert.equal(retry.carType,carType);
   for(let polls=0;polls<125;polls++){
    await delay(1000);if((await post(wallet,'drive',{id,changes:[]})).done)break;
   }
   const record=await post(wallet,'finish',{id});checkReplay(record,await post(wallet,'replay',{id}));
   console.log(JSON.stringify({wallet,carType,id,seconds:record.total,rank:record.rank,replayHash:record.replayHash}));
  }));
 }finally{await game.stop()}
}

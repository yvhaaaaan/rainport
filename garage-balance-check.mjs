import assert from 'node:assert/strict';
import fs from 'node:fs';
import {advanceDuel,createDuelWorld,startingLanes} from './duel-verifier.mjs';
import {newRun,tick,gradedPart} from './physics.mjs';

function car(type,version=8,spec=[2,4,5],grades=[0,0,0,0]){
  return Object.assign(newRun(0,'0001','test',[1,2,3,4],spec,version,type,'rainport',grades),
    {bots:[],rivalDelay:[],d:1821,keys:[1,0,0,0]});
}
function steps(r,n){for(let i=0;i<n;i++)tick(r,.01);}
const report={test:'雨港服务端固定 10 ms 步长，动力与转向单车对照',speed:[],handling:[],nitro:{}};
for(const type of ['gt','rally','classic','prototype']){
  const measured=[];
  for(const g of [0,1,2,3]){
    const r=car(type,8,[2,4,5],[g,g,g,g]);
    while(!r.done)tick(r,.01);
    measured.push(+(r.v*3.6).toFixed(1));
  }
  assert(measured.every((x,i)=>i===0||x>measured[i-1]));
  assert(measured[3]>245&&measured[3]<255);
  report.speed.push({type,highSpeedEngineKmh:measured});
  const beforeAndAfter=[7,8].map(version=>{
    const r=Object.assign(car(type,version),{v:28,gear:4,d:360,keys:[1,0,1,0]});
    steps(r,10);const turnIn=r.steer;
    steps(r,25);const lateral=r.lateralAccel;
    r.keys[2]=0;steps(r,20);assert.equal(r.steer,0);
    return {initialSteer:+turnIn.toFixed(3),lateralAccel:+lateral.toFixed(2)};
  });
  if(type!=='prototype')assert(beforeAndAfter[1].lateralAccel>beforeAndAfter[0].lateralAccel);
  report.handling.push({type,old:beforeAndAfter[0],new:beforeAndAfter[1]});
}
for(const g of [1,2,3]){
  assert(gradedPart(0,g).weightReduction>gradedPart(0,g-1).weightReduction);
  assert(gradedPart(1,g).peakTorque>gradedPart(1,g-1).peakTorque);
  assert(gradedPart(4,g).wetFriction>gradedPart(4,g-1).wetFriction);
  assert(gradedPart(6,g).downforce>gradedPart(6,g-1).downforce);
  assert(gradedPart(6,g).drag<gradedPart(6,g-1).drag);
}
// Upgrade one slot at a time on the same GT with a high-downforce wing.
report.singleSlot=[];
for(const slot of ['baseline','frame','engine','tire','wing']){
 const grades=['frame','engine','tire','wing'].map(name=>name===slot?3:0);
 const straight=car('gt',8,[2,4,6],grades);
 const bend=Object.assign(car('gt',8,[2,4,6],grades),{d:360,v:28,gear:4,keys:[1,0,1,0]});
 steps(straight,600);steps(bend,35);
 report.singleSlot.push({slot,speedAfterSixSeconds:+(straight.v*3.6).toFixed(1),wetLateralAccel:+bend.lateralAccel.toFixed(2)});
}
const [standard,frame,engine,tire,wing]=report.singleSlot;
assert(frame.speedAfterSixSeconds>standard.speedAfterSixSeconds);
assert(engine.speedAfterSixSeconds>standard.speedAfterSixSeconds+10);
assert(tire.wetLateralAccel>standard.wetLateralAccel);
assert(wing.wetLateralAccel>standard.wetLateralAccel);
const r=car('gt');
r.keys[3]=1;steps(r,1200);
assert.equal(r.nitroActive,false);assert.equal(r.nitroCooldownMs,0);
r.keys[3]=0;steps(r,1);
const control=structuredClone(r);
r.keys[3]=1;steps(r,1);r.keys[3]=0;steps(r,299);steps(control,300);
assert.equal(r.nitroBurstMs,0);assert.equal(r.nitroCooldownMs,12000);
const boostDelta=(r.v-control.v)*3.6;
assert(boostDelta>22);
report.nitro={seconds:3,cooldownSeconds:12,boostKmh:+(r.v*3.6).toFixed(1),controlKmh:+(control.v*3.6).toFixed(1),gainKmh:+boostDelta.toFixed(1)};
r.keys[3]=1;steps(r,1200);assert.equal(r.nitroActive,false);assert.equal(r.nitroCooldownMs,0);
r.keys[3]=0;steps(r,1);r.keys[3]=1;steps(r,10);assert.equal(r.nitroActive,true);
r.keys[1]=1;steps(r,1);assert.equal(r.nitroActive,false);assert.equal(r.nitroCooldownMs,12000);
const manifest={id:'0x'+'1'.repeat(64),seed:1,courseId:'rainport',verifierHash:'a'.repeat(64),physicsVersion:8,stepMs:10,finishPolicy:'individual-v1',
 initial:{step:0,lanes:startingLanes(2)},players:['A','B'].map(id=>({id,config:[0,0,0,0],spec:[1,3,5],grades:[0,0,0,0],carType:'gt'}))};
const world=createDuelWorld(manifest);
advanceDuel(world,[[],[]],1200);
advanceDuel(world,[[[1,1200,1,0,0,1],[2,1200,1,0,0,0]],[]],1201);
assert.equal(world.cars[0].nitroActive,true);assert.equal(world.cars[0].keys[3],0);
report.nitro.tapInSingleNetworkBatch=true;
const base=car('gt',8,[1,3,5]);while(!base.done)tick(base,.01);
report.baseKmh=+(base.v*3.6).toFixed(1);
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));

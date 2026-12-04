import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as physics from './physics.mjs';
import * as sync from './driver-sync.mjs';
import * as courses from './courses.mjs';

const dependencies={...physics,...sync,...courses};
const source=fs.readFileSync(new URL('./practice.js',import.meta.url),'utf8');
const load=new Function(...Object.keys(dependencies),'Date','Math','localStorage',source+';return makePractice()');
const store=new Map(), storage={
  getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)
};
let now=Date.now();
class Clock extends Date {static now(){return now}}
const random=Object.create(Math);
random.random=()=>.995; // A nonempty draw at every rank exercises actual asset minting.
const open=()=>load(...Object.values(dependencies),Clock,random,storage);
let practice=open();
const call=(route,body={})=>practice(route,{wallet:'A',...body});
assert.deepEqual((await call('state')).courseIds,Object.keys(courses.COURSES));
await assert.rejects(call('start',{courseId:'closed'}),/赛道/);
for(const id of ['quarry','alpine']){
  const course=courses.courseById(id);
  const opening=await call('start',{car:1,carType:'rally',courseId:id});
  let frame=opening;
  for(let i=0;!frame.done&&i<2400;i++){
    now+=100;
    frame=await call('drive',{id:opening.id,keys:physics.botPilot(frame)});
    if(i===80){
      practice=open();
      const resumed=await call('start',{courseId:'rainport'});
      assert.equal(resumed.id,opening.id);assert.equal(resumed.courseId,id);assert.ok(resumed.d>0);
      frame=resumed;
    }
  }
  assert.equal(frame.d,course.length);assert.ok(frame.done);
  const record=await call('finish',{id:opening.id,courseId:'rainport'});
  assert.equal(record.courseId,id);assert.equal(record.pool,course.poolVersion);
  const state=await call('state'),asset=state.assets.find(a=>a.id===record.prize);
  assert.equal(asset.owner,state.address);assert.equal(asset.origin,opening.id);
  assert.ok(course.pools[asset.edition].includes(asset.model));
  const replay=await call('replay',{id:opening.id});
  assert.equal(replay.courseId,id);assert.equal(replay.trace.at(-1)[1],course.length);
  practice=open();
  assert.deepEqual(await call('finish',{id:opening.id}),record);
  assert.equal((await call('state')).assets.length,state.assets.length);
  console.log(course.name,record.total+'s',physics.models[asset.model]+' #'+asset.id);
}

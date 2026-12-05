import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Contract,ZeroAddress} from 'ethers';
import {COURSES,racePoolVersion} from './courses.mjs';
import {botPilot,drop,input,newRun,rank,sample,PAINT_CASE_MODEL,STICKER_CASE_MODEL} from './physics.mjs';
import {copySnapshot} from './snapshot.mjs';

// Each deployment has its own on-disk node. Accelerate only its test clocks;
// the production driver input, classification, contract mint and replay paths run normally.
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-course-contract-'));
const originalData=process.env.RAINPORT_DATA;
const originalLedger=process.env.RAINPORT_LEDGER;
process.env.RAINPORT_LEDGER='evm';
async function open(data){
  process.env.RAINPORT_DATA=data;
  const source=new URL('./server.mjs',import.meta.url);
  source.searchParams.set('data',data);
  const {launch}=await import(source.href);
  return launch({listen:false,showcase:false});
}
async function driveCourse(h,courseId){
  const wallet='A',address=h.wallets[wallet];
  const grid=await h.api('start',{wallet,car:1,carType:'prototype',courseId});
  assert.equal(grid.courseId,courseId);
  const other=h.courseIds.find(id=>id!==courseId);
  if(other)await assert.rejects(h.api('start',{wallet,car:1,courseId:other}),/当前比赛/);
  assert.equal((await h.api('start',{wallet,car:1})).id,grid.id);
  const onChain=await h.race(grid.id,address);
  const pool=racePoolVersion(courseId,h.network);
  assert.equal(Number(onChain.pool),pool);
  const clock=Date.now;
  let time=grid.ms, frame=grid;
  try{
    Date.now=()=>time;
    while(!frame.done && time-grid.ms<=240000){
      const keys=botPilot(h.runs[wallet]);
      frame=h.drive(wallet,grid.id,[...keys,Number(frame.t>=1 && frame.t<5)]);
      time+=100;
    }
  }finally{Date.now=clock}
  assert.equal(frame.done,true);
  assert.equal(frame.d,COURSES[courseId].length);
  await h.node.provider.request({method:'evm_increaseTime',params:[Math.ceil(frame.t)+3]});
  const record=await h.api('finish',{wallet,id:grid.id});
  assert.deepEqual([record.courseId,record.pool,record.rank],[courseId,pool,frame.rank]);
  const replay=await h.api('replay',{wallet,id:grid.id});
  assert.equal(replay.courseId,courseId);
  assert.equal(replay.physicsVersion,grid.physicsVersion);
  assert.equal(replay.trace.at(-1)[1],frame.d);
  const sim=newRun(0,grid.id,wallet,record.config,record.spec,replay.physicsVersion,replay.carType,replay.courseId,replay.grades);
  for(const [at,...keys] of replay.inputs)input(sim,keys,at*1000);
  sample(sim,240000);
  // JSON is also the signed replay encoding and writes both 0 and -0 as 0.
  assert.equal(JSON.stringify(sim.trace),JSON.stringify(replay.trace));
  assert.deepEqual([sim.sectors[1],rank(sim)],[record.total,record.rank]);
  const rng=new Contract(h.meta.LocalMockRandom,['function word(bytes32,address) view returns(uint256)'],h.provider);
  const word=await rng.word(grid.id,address);
  const expected=drop(frame.rank,Number(word%10000n),word/10000n,courseId,record.pool);
  if(pool>=10)assert.equal(await h.arc.paintCasePrize(await h.arc.entry(grid.id,address)),expected?.model===PAINT_CASE_MODEL);
  if(pool>=13)assert.equal(await h.arc.stickerCasePrize(await h.arc.entry(grid.id,address)),expected?.model===STICKER_CASE_MODEL);
  if(expected?.model===PAINT_CASE_MODEL||expected?.model===STICKER_CASE_MODEL){assert.equal(record.prize,0);return null}
  if(!expected){assert.equal(record.prize,0);return null}
  const asset=await h.asset(record.prize);
  assert.deepEqual([asset.owner,asset.origin,asset.originCourseId,asset.model,asset.edition],
    [address,grid.id,courseId,expected.model,expected.edition]);
  assert.deepEqual(await h.api('finish',{wallet,id:grid.id}),record);
  assert.equal((await h.op(wallet,'draw',[grid.id,address])).status,1);
  const rewards=await h.arc.queryFilter(h.arc.filters.Reward(grid.id,address));
  const mints=await h.arc.queryFilter(h.arc.filters.Transfer(ZeroAddress,address,asset.id));
  assert.deepEqual(rewards.map(event=>event.transactionHash),[record.tx.at(-1)]);
  assert.deepEqual(mints.map(event=>event.transactionHash),[record.tx.at(-1)]);
  assert.equal((await h.receipt(record.tx.at(-1))).status,'0x1');
  return {courseId,meters:frame.d,rank:frame.rank,prize:record.prize,model:asset.model,edition:asset.edition,tx:record.tx.at(-1)};
}

try{
  const fresh=await open(path.join(parent,'new'));
  try{
    assert.deepEqual((await fresh.state('A')).courseIds,Object.keys(COURSES));
    await assert.rejects(fresh.api('start',{wallet:'A',car:1,courseId:'unknown'}),/奖池/);
    for(const c of Object.values(COURSES)){
      for(const [edition,models] of c.pools.entries()){
        for(const [i,model] of models.entries())assert.equal(Number(await fresh.arc.rewardModel(c.poolVersion,edition,i)),model);
      }
      let minted;
      for(let round=0;round<32 && !minted;round++)minted=await driveCourse(fresh,c.id);
      assert(minted,'no reward across 32 actual races on '+c.id);
      console.log(JSON.stringify(minted));
    }
  }finally{await fresh.stop()}
  const oldDir=path.join(parent,'old');
  copySnapshot(fileURLToPath(new URL('./demo-seed/',import.meta.url)),oldDir);
  const old=await open(oldDir);
  try{
    const state=await old.state('A');
    assert.deepEqual(state.courseIds,['rainport']);
    for(const courseId of ['quarry','alpine'])await assert.rejects(old.api('start',{wallet:'A',car:1,courseId}),/奖池/);
    assert(state.records.length);
    for(const historic of state.records){
      const replay=await old.replay(historic.id);
      assert.equal(replay.courseId,undefined);
      assert.equal(historic.pool,1);
      assert.equal(replay.trace.at(-1)[1],COURSES.rainport.length);
    }
    assert(await driveCourse(old,'rainport') || old.records.at(-1).courseId==='rainport');
    console.log('Legacy Archive: original signed replay and a fresh Rainport classification verified.');
  }finally{await old.stop()}
}finally{
  if(originalData===undefined)delete process.env.RAINPORT_DATA;else process.env.RAINPORT_DATA=originalData;
  if(originalLedger===undefined)delete process.env.RAINPORT_LEDGER;else process.env.RAINPORT_LEDGER=originalLedger;
  // Let native LevelDB finish releasing Windows file handles between retries.
  await fs.promises.rm(parent,{recursive:true,force:true,maxRetries:10,retryDelay:250});
}

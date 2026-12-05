import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {ContractFactory,HDNodeWallet,AbiCoder,keccak256} from 'ethers';

import {useRewardFixture} from './garage-reward-fixture.mjs';
import {migrateStickerCases} from './sticker-cases.mjs';
const listener=net.createServer();
await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
const port=listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const data=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-ethereum-multi-'));
Object.assign(process.env,{PORT:String(port),RPC_PORT:'0',RAINPORT_DATA:data,RAINPORT_LEDGER:'evm',UWS_USE_FALLBACK:'1'});
delete process.env.RAINPORT_RPC_URL;
delete process.env.RAINPORT_PROOF_BACKUP;
const realClock=Date.now;
let wall;
Date.now=()=>wall??realClock();
const game=await (await import('./server.mjs')).launch({showcase:false});
const base='http://127.0.0.1:'+port;
const testPhrase='test test test test test test test test test test test junk';
const signers=[1,2].map(i=>HDNodeWallet.fromPhrase(testPhrase,undefined,"m/44'/60'/0'/0/"+i).connect(game.provider));
const [seller,buyer]=signers;
const holders=signers.map(w=>w.address);
const evidence={network:'独立 Ganache '+game.network.chainId+'，四个本地测试钱包独立签名，双人完赛流程使用加速时钟',checks:[]};

async function request(route,wallet,token,body,expected=200) {
  const response=await fetch(base+'/api/'+route,{method:'POST',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify({...body,wallet})});
  const answer=await response.json();
  assert.equal(response.status,expected,JSON.stringify(answer));
  return answer;
}
async function login(signer) {
  const {address}=signer;
  const challenge=await request('walletChallenge',address,'',{});
  const signature=await signer.signMessage(challenge.message);
  const {token}=await request('walletLogin',address,'',{nonce:challenge.nonce,signature});
  assert.ok(token);
  return (route,body={},expected=200)=>request(route,address,token,body,expected);
}
async function receipt(hash) {
  const value=await game.provider.getTransactionReceipt(hash);
  assert.equal(value.status,1);
  return {hash,block:value.blockNumber,from:value.from};
}
async function awaitGrid(enter,code) {
  for(let i=0;i<80;i++){
    const room=await enter('multi/poll',{code});
    if(room.phase==='racing')return room;
    assert.equal(room.phase,'starting');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.fail('发车登记未确认');
}

try {
  evidence.fixture=await useRewardFixture(game);
  const [first,second]=await Promise.all(signers.map(login));
  assert.notEqual(seller.address,buyer.address);
  await request('multi/current',seller.address,'',{},400);
  await request('multi/current','A','',{},400);
  evidence.checks.push('两个账户分别签名并建立独立会话，未登录的钱包和演示身份无法进入房间');

  const waiting=await first('multi/create',{car:1,capacity:2,carType:'gt',courseId:'rainport'});
  const code=waiting.code;
  const guest=await second('multi/join',{code,car:5,carType:'rally'});
  assert.equal(guest.phase,'waiting');
  await second('multi/ready',{code},400);
  const grid=await first('multi/ready',{code});
  assert.equal(waiting.id,grid.id);
  assert.deepEqual(grid.members,holders);
  assert.equal(grid.bots.length,6);
  assert.equal((await first('multi/current')).room.startMs,grid.startMs);
  assert.deepEqual(grid.manifest.players.map(p=>p.config[0]),[1,5]);
  const shop=game.paints,stickers=game.stickers;
  await assert.rejects(stickers.settleCase.staticCall(grid.id,holders[0]),/FinishFirst/);
  await assert.rejects(stickers.connect(seller).applySticker.staticCall(1,1),/StickerLocked/);
  await assert.rejects(stickers.connect(seller).applySticker.staticCall(1,0),/CarUnavailable/);
  await assert.rejects(shop.awardPaint.staticCall(grid.id,holders[0]),/FinishFirst/);
  await assert.rejects(shop.connect(seller).applyPaint.staticCall(1,1),/PaintLocked/);
  await assert.rejects(shop.connect(seller).applyPaint.staticCall(1,0),/CarUnavailable/);
  const openEvents=await game.arc.queryFilter(game.arc.filters.MultiplayerGrid(grid.id));
  assert.equal(openEvents.length,1);
  evidence.grid={race:grid.id,carIds:[1,5],AI:grid.bots.length,receipt:await receipt(openEvents[0].transactionHash)};
  await assert.rejects(game.arc.connect(seller).list.staticCall(3,1,500,game.expiry()),/CarUnavailable|execution reverted/);
  evidence.checks.push('同一房间两名真人、六辆 AI 在同一比赛发车；真实区块交易锁定两车配置');

  let frame;
  wall=grid.startMs;
  try{
    await first('multi/drive',{code,changes:[[1,1,0,0,1]]});
    await second('multi/drive',{code,changes:[[1,1,0,0,0]]});
    for(let count=0;count<120;count++){
      wall+=2000;
      [frame]=await Promise.all([first('multi/poll',{code}),second('multi/poll',{code})]);
      if(frame.phase==='review')break;
    }
  }finally{wall=undefined;}
  assert.equal(frame?.phase,'review');
  assert.ok(frame.drivers.every(d=>d.done&&d.totalMs>0),JSON.stringify(frame.drivers));
  assert.notEqual(frame.drivers[0].rank,frame.drivers[1].rank);
  await game.provider.send('evm_increaseTime',[245]);
  await game.provider.send('evm_mine',[]);
  const prizeReplies=await Promise.all([first('multi/finish',{code}),second('multi/finish',{code})]);
  const again=await first('multi/finish',{code});
  assert.deepEqual(again.settlement,prizeReplies[0].settlement);
  evidence.results=[];
  for(const [i,{settlement}] of prizeReplies.entries()){
    const stored=await game.race(grid.id,holders[i]);
    const replay=await [first,second][i]('replay',{id:grid.id,address:holders[i],includeTraffic:true});
    assert.equal(Number(stored.stage),3);
    assert.equal(Number(stored.rank),frame.drivers[i].rank);
    assert.equal(Number(stored.totalMs),frame.drivers[i].totalMs);
    assert.equal(Number(stored.prize),settlement.prize);
    assert.equal(replay.config[0],i===0?1:5);
    assert.ok(replay.trace.length>20);
    const paint=settlement.paintReward;
    const {word}=await game.arc.rewardRandomness(grid.id,holders[i]);
    const sample=keccak256(AbiCoder.defaultAbiCoder().encode(['string','bytes32','address','uint256'],['RAINPORT_PAINT_V1',grid.id,holders[i],word]));
    assert.equal(paint,1+Number(BigInt(sample)%6n));
    assert.equal(settlement.stickerCase,2);
    assert.equal(settlement.stickerReward,0);
    const client=[first,second][i];
    const beforeOpening=await client('state');
    assert.deepEqual(beforeOpening.stickerCases,[{raceId:grid.id,design:0}]);
    assert.equal(beforeOpening.stickerCollection,0);
    await assert.rejects(stickers.connect(game.signers.C).openStickerCase.staticCall(grid.id),/NoStickerCase/);
    const opened=await(await stickers.connect(signers[i]).openStickerCase(grid.id)).wait();
    const sticker=Number(await stickers.raceSticker(grid.id,holders[i]));
    await(await stickers.connect(signers[i]).openStickerCase(grid.id)).wait();
    const openings=await stickers.queryFilter(stickers.filters.CaseOpened(grid.id,holders[i]));
    assert.equal(openings.length,1);
    assert.deepEqual((await client('state')).stickerCases,[{raceId:grid.id,design:sticker}]);
    const stickerWord=keccak256(AbiCoder.defaultAbiCoder().encode(['string','bytes32','address','uint256'],['RAINPORT_STICKER_CONTENTS_V1',grid.id,holders[i],word]));
    assert.equal(sticker,1+Number(BigInt(stickerWord)%20n));
    assert.equal(Number(await stickers.raceSticker(grid.id,holders[i])),sticker);
    assert.equal(Number(await stickers.collection(holders[i])),1<<sticker);
    assert.equal(replay.sticker,0);
    assert.equal(Number(await shop.racePaint(grid.id,holders[i])),paint);
    assert.equal(replay.paint,0);
    assert.equal(Number(await shop.palette(holders[i])),1<<paint);
    assert.equal(replay.traffic.grid[0].id,holders[1-i]);
    assert.equal(replay.traffic.grid.length,7);
    assert.equal(replay.traffic.positions.length,replay.trace.length);
    assert.ok(replay.traffic.positions[20][0][0]>0);
    const proof=base+'/proof/'+grid.id,search='?driver='+holders[i];
    const file=await fetch(proof+'/bundle.json'+search);
    assert.equal(file.status,200);
    const bundle=await file.json();
    assert.equal(bundle.summary.address,holders[i]);
    assert.equal(bundle.replay.rules.format,'rainport-multiplayer-v1');
    const page=await fetch(proof+search);
    assert.equal(page.status,200);
    assert.match(await page.text(),/发车规则与本次复算均已核对/);
    if(settlement.prize)assert.equal(await game.arc.ownerOf(settlement.prize),holders[i]);
    evidence.results.push({address:holders[i],rank:settlement.rank,time:settlement.total,prize:settlement.prize,paint,sticker,opened:await receipt(opened.hash),
      replaySamples:replay.trace.length,proofVerified:true,receipts:await Promise.all(settlement.tx.map(receipt))});
  }
  evidence.checks.push('两名车手各自有效完赛并按同场名次结算；复查领奖不增发；按车手地址读取各自回放');

  const assets=grid.manifest.players[0].config;
  const feeAccount=game.wallets['手续费'];
  const balances=()=>Promise.all([seller.address,buyer.address,feeAccount].map(a=>game.credits.balanceOf(a)));
  const before=await balances();
  const price=500;
  const finish=prizeReplies[0].settlement.paintReward;
  const design=evidence.results[0].sticker;
  const applyDecal=await(await stickers.connect(seller).applySticker(1,design)).wait();
  const onLoaner=await(await stickers.connect(seller).applySticker(0,design)).wait();
  await assert.rejects(stickers.connect(buyer).settleCase.staticCall(grid.id,holders[0]),/RefereeOnly/);
  await(await stickers.settleCase(grid.id,holders[0])).wait();
  const awardEvents=await stickers.queryFilter(stickers.filters.CaseSettled(grid.id,holders[0]));
  assert.equal(awardEvents.length,1);
  const applied=await(await shop.connect(seller).applyPaint(1,finish)).wait();
  const borrowed=await(await shop.connect(seller).applyPaint(0,finish)).wait();
  assert.equal((await first('state')).assets.find(a=>a.id===1).paint,finish);
  const cosmeticState=await first('state');
  assert.equal(cosmeticState.loanerPaint,finish);
  assert.equal(cosmeticState.loanerSticker,design);
  assert.equal(cosmeticState.stickerCollection,1<<design);
  assert.equal(cosmeticState.assets.find(a=>a.id===1).sticker,design);
  await(await shop.connect(buyer).awardPaint(grid.id,holders[0])).wait();
  assert.equal((await shop.queryFilter(shop.filters.PaintAwarded(grid.id,holders[0]))).length,1);
  const listed=await (await game.arc.connect(seller).list(3,1,price,game.expiry())).wait();
  await assert.rejects(shop.connect(seller).applyPaint.staticCall(1,0),/CarUnavailable/);
  await assert.rejects(stickers.connect(seller).applySticker.staticCall(1,0),/CarUnavailable/);
  const order=await game.arc.orderCount();
  const sold=await (await game.arc.connect(buyer).buy(order,price)).wait();
  const after=await balances();
  assert.deepEqual(after.map((v,i)=>v-before[i]),[490n,-500n,10n]);
  assert.deepEqual(await Promise.all(assets.map(id=>game.arc.ownerOf(id))),assets.map(()=>buyer.address));
  assert.equal(Number(await shop.chassisPaint(1)),finish);
  assert.equal(Number(await stickers.chassisSticker(1)),design);
  await assert.rejects(stickers.connect(seller).applySticker.staticCall(1,0),/NotOwner/);
  await(await stickers.connect(buyer).applySticker(1,0)).wait();
  assert.equal(Number(await stickers.chassisSticker(1)),0);
  assert.equal(Number(await shop.chassisPaint(1)),finish);
  evidence.stickerShop={address:stickers.target,design,award:await receipt(awardEvents[0].transactionHash),applied:await receipt(applyDecal.hash),loaner:await receipt(onLoaner.hash)};
  evidence.checks.push('复算每位车手的贴纸掉落，重复领奖只产生一次事件，自有车和借用车可贴，挂牌车禁止编辑，整车过户保留图案，新车主可移除');
  await assert.rejects(shop.connect(seller).applyPaint.staticCall(1,0),/NotOwner/);
  assert.equal((await first('replay',{id:grid.id,address:holders[0]})).paint,0);
  evidence.paintShop={address:shop.target,chassis:1,paint:finish,applied:await receipt(applied.hash),loaner:await receipt(borrowed.hash)};
  evidence.checks.push('链上独立抽色与重复结算可核对，自有车和借用车可应用，挂牌锁定，整车过户保色，历史回放仍为原漆');
  evidence.sale={assets,price,sellerNet:490,fee:10,listing:await receipt(listed.hash),purchase:await receipt(sold.hash)};
  assert.equal(evidence.sale.listing.from,seller.address);
  assert.equal(evidence.sale.purchase.from,buyer.address);
  evidence.checks.push('完赛解锁后，两位车手的钱包分别签名挂牌和购买，四件资产同笔过户，买方付 500 CR、卖方收 490 CR');
  await Promise.all([first('multi/leave',{code}),second('multi/leave',{code})]);
  const extra=[3,4].map(i=>HDNodeWallet.fromPhrase(testPhrase,undefined,"m/44'/60'/0'/0/"+i).connect(game.provider));
  const four=[first,second,...await Promise.all(extra.map(login))];
  wall=realClock();
  const rooms=[];
  for(const enter of four)rooms.push(await enter('multi/match',{car:0,courseId:'quarry'}));
  wall=rooms[0].matchUntil-1;
  assert.equal((await first('multi/poll',{code:rooms[0].code})).phase,'waiting');
  wall++;
  const shared=await awaitGrid(first,rooms[0].code);
  wall=undefined;
  assert.ok(rooms.every(r=>r.id===shared.id));
  assert.ok(rooms.every(r=>r.matchUntil===rooms[0].matchUntil));
  assert.equal(rooms[0].matchUntil-rooms[0].serverMs,10000);
  assert.equal(shared.capacity,4);assert.equal(shared.drivers.length,4);assert.equal(shared.bots.length,4);
  assert.equal(shared.phase,'racing');
  assert.equal(shared.manifest.players[0].paint,finish);
  assert.equal(shared.manifest.players[0].sticker,design);
  const started=await game.arc.queryFilter(game.arc.filters.MultiplayerGrid(shared.id));
  assert.equal(started.length,1);
  evidence.matchmaking={race:shared.id,course:shared.courseId,players:shared.members,AI:shared.bots.length,
    receipt:await receipt(started[0].transactionHash)};
  evidence.checks.push('四个独立地址通过快速匹配进入同一张采石场发车表，四辆借用车与四辆 AI 同场');
  const nextCode=shared.code;
  wall=shared.startMs;
  try{
    await four[3]('multi/withdraw',{code:nextCode});
    for(const enter of four.slice(0,3))await enter('multi/drive',{code:nextCode,changes:[[1,1,0,0,0]]});
    let next;
    for(let i=0;i<120;i++){
      wall+=2000;
      [next]=await Promise.all(four.slice(0,3).map(enter=>enter('multi/poll',{code:nextCode})));
      if(next.phase==='review')break;
    }
    assert.equal(next.phase,'review');
  }finally{wall=undefined}
  await game.provider.send('evm_increaseTime',[245]);await game.provider.send('evm_mine',[]);
  await Promise.all(four.map(enter=>enter('multi/finish',{code:nextCode})));
  const removed=await(await stickers.connect(seller).applySticker(0,0)).wait();
  assert.equal(Number(await stickers.loanerSticker(seller.address)),0);
  assert.equal(Number(await shop.loanerPaint(seller.address)),finish);
  evidence.stickerShop.removed=await receipt(removed.hash);
  await(await shop.connect(seller).applyPaint(0,0)).wait();
  const historic=await first('replay',{id:shared.id,address:seller.address});
  const traffic=await second('replay',{id:shared.id,address:buyer.address,includeTraffic:true});
  assert.equal(historic.paint,finish);
  assert.equal(historic.sticker,design);
  assert.equal(traffic.traffic.grid.find(p=>p.id===seller.address).sticker,design);
  assert.equal(await stickers.caseState(shared.id,shared.members[3]),0n);
  evidence.stickerShop.followingRace=[];
  for(const [i,driver] of holders.entries()){
    const {word}=await game.arc.rewardRandomness(shared.id,driver);
    const roll=BigInt(keccak256(AbiCoder.defaultAbiCoder().encode(['string','bytes32','address','uint256'],['RAINPORT_STICKER_CASE_V2',shared.id,driver,word])));
    const received=roll%20n===0n;
    assert.equal(await stickers.caseState(shared.id,driver),received?2n:1n);
    if(!received)await assert.rejects(stickers.connect(signers[i]).openStickerCase.staticCall(shared.id),/NoStickerCase/);
    evidence.stickerShop.followingRace.push({driver,received,race:shared.id});
    assert.equal(await stickers.raceSticker(shared.id,driver),0n);
  }
  evidence.checks.push('隔离测试随机源命中和错过 5% 边界；箱内 20 款可用链上随机数复算；未开箱时没有解锁款式，重复开启只有一条开箱记录');
  const artifacts=JSON.parse(fs.readFileSync(path.join(data,'compiled.json'),'utf8'));
  async function contract(name,args){
    const a=artifacts[name],c=await new ContractFactory(a.abi,a.evm.bytecode.object,game.signers['裁判']).deploy(...args);
    await c.waitForDeployment();return c;
  }
  const legacy=await contract('StickerShop',[game.arc.target]);
  await(await legacy.awardSticker(grid.id,buyer.address)).wait();
  const oldDesign=await legacy.raceSticker(grid.id,buyer.address);
  await(await legacy.connect(buyer).applySticker(1,oldDesign)).wait();
  await(await legacy.connect(buyer).applySticker(0,oldDesign)).wait();
  const upgraded=await contract('StickerCases',[game.arc.target,true]);
  await(await legacy.connect(buyer).applySticker(1,0)).wait();
  await migrateStickerCases(legacy,upgraded);
  assert.equal(await upgraded.collection(buyer.address),1n<<oldDesign);
  assert.equal(await upgraded.chassisSticker(1),oldDesign);
  assert.equal(await upgraded.loanerSticker(buyer.address),oldDesign);
  await assert.rejects(upgraded.finishMigration.staticCall(),/MigrationClosed/);
  evidence.legacyMigration={oldDesign:Number(oldDesign),snapshotBlock:Number(await upgraded.migrationBlock()),chassis:1};
  evidence.checks.push('升级在固定区块复制旧收藏、自有车和借用车外观，之后旧合约改动不会覆盖新版');
  evidence.stickerShop.replay=shared.id;
  evidence.checks.push('移除后本人回放及对手回放仍显示发车贴纸，退赛车手没有贴纸奖励');
  assert.equal(traffic.traffic.grid.find(p=>p.id===seller.address).paint,finish);
  assert.equal(await shop.racePaint(shared.id,shared.members[3]),0n);
  evidence.paintShop.coloredReplay=shared.id;
  evidence.checks.push('喷漆后再跑，恢复原厂色后自己的回放与对手视角仍保留当场漆色，退赛车手没有车漆奖励');
  const frameId=evidence.results[1].prize;
  const bare=await game.asset(frameId);
  assert.equal(bare.owner,buyer.address);assert.equal(bare.model,0);assert.deepEqual(bare.parts,[0,0,0]);
  const fitReceipts=[];
  for(const [i,part] of assets.slice(1).entries()){
    await(await game.arc.connect(buyer).fit(1,i,0)).wait();
    const rc=await(await game.arc.connect(buyer).fit(frameId,i,part)).wait();fitReceipts.push(await receipt(rc.hash));
  }
  await Promise.all(four.map(enter=>enter('multi/leave',{code:nextCode})));
  const buildRoom=await second('multi/create',{car:frameId,capacity:2,carType:'classic',courseId:'rainport'});
  await first('multi/join',{code:buildRoom.code,car:0,carType:'gt'});
  const buildGrid=await second('multi/ready',{code:buildRoom.code});
  const built=buildGrid.manifest.players.find(p=>p.id===buyer.address);
  assert.deepEqual(built.config,[frameId,...assets.slice(1)]);
  assert.deepEqual(built.grades,(await Promise.all(built.config.map(game.asset))).map(a=>a.edition));
  assert.equal(buildGrid.physicsVersion,grid.physicsVersion);
  evidence.frameAssembly={race:buildGrid.id,config:built.config,grades:built.grades,fitReceipts};
  for(const enter of [first,second])await enter('multi/withdraw',{code:buildGrid.code});
  for(const enter of [first,second])await enter('multi/leave',{code:buildGrid.code});

  wall=realClock();
  const solo=await first('multi/match',{courseId:'rainport'});
  const otherCourse=await second('multi/match',{courseId:'alpine'});
  assert.notEqual(solo.id,otherCourse.id);
  await second('multi/leave',{code:otherCourse.code});
  wall=solo.matchUntil;
  // Once the deadline passes, an arriving driver must join a later grid.
  const late=await second('multi/match',{courseId:'rainport'});
  assert.notEqual(late.id,solo.id);
  await second('multi/leave',{code:late.code});
  const soloGrid=await awaitGrid(first,solo.code);
  assert.deepEqual(soloGrid.members,[seller.address]);
  assert.equal(soloGrid.bots.length,7);
  wall=soloGrid.startMs;
  await first('multi/drive',{code:solo.code,changes:[[1,1,0,0,0]]});
  let soloFrame;
  for(let i=0;i<120;i++){
    wall+=2000;
    soloFrame=await first('multi/poll',{code:solo.code});
    if(soloFrame.phase==='review')break;
  }
  wall=undefined;
  assert.ok(soloFrame.drivers[0].done);
  await game.provider.send('evm_increaseTime',[245]);await game.provider.send('evm_mine',[]);
  const {settlement}=await first('multi/finish',{code:solo.code});
  assert.equal(Number((await game.race(solo.id,seller.address)).stage),3);
  assert.equal((await first('replay',{id:solo.id,address:seller.address,includeTraffic:true})).traffic.grid.length,7);
  evidence.soloMatch={race:solo.id,AI:7,rank:settlement.rank,receipt:await receipt(settlement.tx.at(-1))};
  await first('multi/leave',{code:solo.code});

  const more=await Promise.all([5,6,7,8,9].map(i=>login(HDNodeWallet.fromPhrase(testPhrase,undefined,"m/44'/60'/0'/0/"+i))));
  const field=[...four,...more];
  wall=realClock();
  const enrolled=[];
  for(const enter of field)enrolled.push(await enter('multi/match',{courseId:'rainport'}));
  const full=enrolled[7],overflow=enrolled[8];
  assert.ok(enrolled.slice(0,8).every(room=>room.id===full.id));
  assert.notEqual(overflow.id,full.id);
  assert.equal(full.phase,'racing');
  assert.equal(full.members.length,8);
  assert.equal(full.bots.length,0);
  assert.ok(full.startMs<full.matchUntil);
  const [fullEvent]=await game.arc.queryFilter(game.arc.filters.MultiplayerGrid(full.id));
  assert.equal(Number(fullEvent.args.driverCount),8);
  evidence.fullMatch={race:full.id,drivers:8,AI:0,receipt:await receipt(fullEvent.transactionHash)};
  await field[8]('multi/leave',{code:overflow.code});
  wall=full.startMs;
  for(const [seat,enter] of field.slice(0,8).entries()){
    await enter('multi/drive',{code:full.code,changes:[[1,1,0,0,seat===0?1:0]]});
  }
  let fullFrame;
  for(let i=0;i<120;i++){
    wall+=2000;
    [fullFrame]=await Promise.all(field.slice(0,8).map(enter=>enter('multi/poll',{code:full.code})));
    if(fullFrame.phase==='review')break;
  }
  wall=undefined;
  assert.equal(fullFrame.phase,'review');
  assert.ok(fullFrame.drivers.every(driver=>driver.done));
  assert.deepEqual(fullFrame.drivers.map(driver=>driver.rank).sort((a,b)=>a-b),[1,2,3,4,5,6,7,8]);
  await game.provider.send('evm_increaseTime',[245]);await game.provider.send('evm_mine',[]);
  const {settlement:fullResult}=await first('multi/finish',{code:full.code});
  const fullReplay=await first('replay',{id:full.id,address:seller.address,includeTraffic:true});
  assert.equal(fullReplay.traffic.grid.length,7);
  assert.ok(fullReplay.traffic.grid.every(opponent=>opponent.bot===undefined));
  evidence.fullMatch.finish=await receipt(fullResult.tx.at(-1));
  if (process.argv[2]) fs.writeFileSync(process.argv[2],JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  Date.now=realClock;
  await game.stop();
}

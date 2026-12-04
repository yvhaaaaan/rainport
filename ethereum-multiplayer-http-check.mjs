import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {HDNodeWallet} from 'ethers';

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
const evidence={network:'独立 Ganache 31337，四个本地测试钱包独立签名，双人完赛流程使用加速时钟',checks:[]};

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

try {
  const [first,second]=await Promise.all(signers.map(login));
  assert.notEqual(seller.address,buyer.address);
  await request('multi/current',seller.address,'',{},400);
  await request('multi/current','A','',{},400);
  evidence.checks.push('两个账户分别签名并建立独立会话，未登录的钱包和演示身份无法进入房间');

  const waiting=await first('multi/create',{car:1,capacity:2,carType:'gt',courseId:'rainport'});
  const code=waiting.code;
  const grid=await second('multi/join',{code,car:5,carType:'rally'});
  assert.equal(waiting.id,grid.id);
  assert.deepEqual(grid.members,holders);
  assert.equal(grid.bots.length,6);
  assert.equal((await first('multi/current')).room.startMs,grid.startMs);
  assert.deepEqual(grid.manifest.players.map(p=>p.config[0]),[1,5]);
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
    evidence.results.push({address:holders[i],rank:settlement.rank,time:settlement.total,prize:settlement.prize,
      replaySamples:replay.trace.length,proofVerified:true,receipts:await Promise.all(settlement.tx.map(receipt))});
  }
  evidence.checks.push('两名车手各自有效完赛并按同场名次结算；复查领奖不增发；按车手地址读取各自回放');

  const assets=grid.manifest.players[0].config;
  const feeAccount=game.wallets['手续费'];
  const balances=()=>Promise.all([seller.address,buyer.address,feeAccount].map(a=>game.credits.balanceOf(a)));
  const before=await balances();
  const price=500;
  const listed=await (await game.arc.connect(seller).list(3,1,price,game.expiry())).wait();
  const order=await game.arc.orderCount();
  const sold=await (await game.arc.connect(buyer).buy(order,price)).wait();
  const after=await balances();
  assert.deepEqual(after.map((v,i)=>v-before[i]),[490n,-500n,10n]);
  assert.deepEqual(await Promise.all(assets.map(id=>game.arc.ownerOf(id))),assets.map(()=>buyer.address));
  evidence.sale={assets,price,sellerNet:490,fee:10,listing:await receipt(listed.hash),purchase:await receipt(sold.hash)};
  assert.equal(evidence.sale.listing.from,seller.address);
  assert.equal(evidence.sale.purchase.from,buyer.address);
  evidence.checks.push('完赛解锁后，两位车手的钱包分别签名挂牌和购买，四件资产同笔过户，买方付 500 CR、卖方收 490 CR');
  await Promise.all([first('multi/leave',{code}),second('multi/leave',{code})]);
  const extra=[3,4].map(i=>HDNodeWallet.fromPhrase(testPhrase,undefined,"m/44'/60'/0'/0/"+i).connect(game.provider));
  const four=[first,second,...await Promise.all(extra.map(login))];
  const rooms=[];
  for(const enter of four)rooms.push(await enter('multi/match',{capacity:4,car:0,courseId:'quarry'}));
  const shared=rooms.at(-1);
  assert.ok(rooms.every(r=>r.id===shared.id));
  assert.equal(shared.capacity,4);assert.equal(shared.drivers.length,4);assert.equal(shared.bots.length,4);
  assert.equal(shared.phase,'racing');
  const started=await game.arc.queryFilter(game.arc.filters.MultiplayerGrid(shared.id));
  assert.equal(started.length,1);
  evidence.matchmaking={race:shared.id,course:shared.courseId,players:shared.members,AI:shared.bots.length,
    receipt:await receipt(started[0].transactionHash)};
  evidence.checks.push('四个独立地址通过快速匹配进入同一张采石场发车表，四辆借用车与四辆 AI 同场');
  if (process.argv[2]) fs.writeFileSync(process.argv[2],JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  Date.now=realClock;
  await game.stop();
}

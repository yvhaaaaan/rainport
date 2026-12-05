import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {id as digest, ZeroAddress} from 'ethers';

// The test advances time and repeatedly trades a fixture. Use a new local chain.
process.env.RAINPORT_LEDGER='evm';
delete process.env.RAINPORT_RPC_URL;
process.env.RAINPORT_DATA=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-price-book-'));
const {launch}=await import('./server.mjs');
const game=await launch({listen:false,showcase:false,seedMarket:'parts'});
const {arc,credits,wallets}=game;
const report={chainId:Number((await game.provider.getNetwork()).chainId),archive:await arc.getAddress(),
  credits:await credits.getAddress(),checks:[],historyGas:[]};
const account=role=>arc.connect(game.signers[role]);
const assetOwner=token=>arc.ownerOf(token);
const expiry=game.expiry();
const lastId=async()=>Number(await arc.orderCount());
const send=async(role,name,args)=>{
  const tx=await account(role)[name](...args,{gasLimit:2000000n});
  const receipt=await tx.wait();
  assert.equal(receipt.status,1);
  return {hash:receipt.hash,block:receipt.blockNumber,blockHash:receipt.blockHash,status:receipt.status,gas:Number(receipt.gasUsed)};
};
const readData=(uri,mime)=>{
  const prefix='data:'+mime+';base64,';
  assert.ok(uri.startsWith(prefix));
  return Buffer.from(uri.slice(prefix.length),'base64').toString('utf8');
};
async function metadata(token){
  const data=JSON.parse(readData(await arc.tokenURI(token),'application/json'));
  const svg=readData(data.image,'image/svg+xml');
  assert.match(svg,/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(svg.includes(data.name));
  return {name:data.name,attributes:Object.fromEntries(data.attributes.map(a=>[a.trait_type,a.value]))};
}
try{
  const genesis=await metadata(19);
  assert.equal(genesis.attributes['型号'],'W3 高下压力尾翼');
  assert.equal(genesis.name,'W3 高下压力尾翼 #019');
  assert.equal(genesis.attributes['发行版'],'精良');
  assert.equal(genesis.attributes['来源'],'初始发行');
  assert.equal(genesis.attributes['获得者'],wallets.A.toLowerCase());
  await assert.rejects(()=>arc.tokenURI(1000000));
  const race=digest('rainport:metadata-case');
  await send('裁判','start',[race,wallets.A,0]);
  await send('裁判','confirm',[race,wallets.A,1,1,digest('summary'),digest('replay')]);
  const minted=await send('A','draw',[race,wallets.A]);
  const prize=Number((await arc.race(race,wallets.A)).prize);
  assert.ok(prize>0);
  const before=await arc.tokenURI(prize),label=await metadata(prize);
  assert.equal(label.attributes['获得名次'],1);
  assert.equal(label.attributes['来源'],race);
  assert.equal(label.attributes['获得者'],wallets.A.toLowerCase());
  const moved=await send('A','transferFrom',[wallets.A,wallets.B,prize]);
  assert.equal(await arc.tokenURI(prize),before);
  assert.equal(await assetOwner(prize),wallets.B);
  report.checks.push({check:'外部钱包可解码中文元数据和自包含 SVG，掉落来源与原车手在转手后保持一致',genesis,prize,label,minted,moved});

  // Remove the three initial, auto-matchable R2 entries so rankings are unambiguous.
  for(const [role,order] of [['港务车队',1],['港务车队',2],['C',6]])await send(role,'close',[order]);
  await send('A','fit',[1,1,0]);
  // Four assets, three sellers, and prices on separate levels of the 256-way index.
  const listings=[];
  for(const [role,token,price] of [['港务车队',14,65537],['A',7,16777217],['C',20,255],['港务车队',15,65537]]){
    await send(role,'list',[1,token,price,expiry]);
    listings.push({id:await lastId(),token,price,role});
  }
  const checkAsks=async()=>{
    for(const role of ['A','B','C','港务车队']){
      for(const limit of [254,255,65537,1000000000]){
        const expected=listings.filter(o=>!o.closed&&o.role!==role&&o.price<=limit)
          .sort((a,b)=>a.price-b.price||a.id-b.id)[0];
        assert.equal(Number(await arc.best(1,16,limit,wallets[role])),expected?.id??0);
      }
    }
  };
  await checkAsks();
  for(const i of [2,0,3,1]){
    const order=listings[i];await send(order.role,'close',[order.id]);order.closed=true;await checkAsks();
  }
  let latest=await game.provider.getBlock('latest');
  const timed=await send('A','bid',[16,80,latest.timestamp+12]);
  const shortId=await lastId();
  await send('B','bid',[16,70,expiry]);const nextId=await lastId();
  assert.equal(Number(await arc.best(4,16,1,wallets.A)),nextId);
  assert.equal(Number(await arc.best(4,16,1,wallets.C)),shortId);
  await game.node.provider.request({method:'evm_increaseTime',params:[15]});
  await game.node.provider.request({method:'evm_mine',params:[]});
  assert.equal(Number(await arc.best(4,16,1,wallets.C)),nextId);
  assert.equal(Number(await arc.best(4,16,1,wallets.B)),0);
  const balance=await credits.balanceOf(wallets.A);
  const released=await send('C','close',[shortId]);
  assert.equal(await credits.balanceOf(wallets.A)-balance,80n);
  await send('B','close',[nextId]);
  report.checks.push({check:'跨价格层、同价先挂、排除自己的订单，跳过到期订单并允许第三方解锁托管',listings,timed,released});

  // Keep token, price, sellers, side, and number of resting orders identical.
  // A warm-up sale makes both the treasury and recipients have nonzero balances.
  const key=25,price=100;
  async function measure(){
    const bid=await send('B','bid',[key,price,expiry]);
    const match=await send('A','list',[1,19,price,expiry]);
    assert.equal(await assetOwner(19),wallets.B);
    assert.equal(await arc.best(4,key,1,ZeroAddress),0n);
    await send('B','transferFrom',[wallets.B,wallets.A,19]);
    return {bid,match};
  }
  await measure();
  let cancelled=0;
  for(const target of [0,32,128]){
    while(cancelled<target){
      await send('B','bid',[key,1,expiry]);await send('B','close',[await lastId()]);cancelled++;
    }
    report.historyGas.push({cancelled,orderCountBefore:await lastId(),...await measure()});
  }
  for(const stage of report.historyGas){
    // EVM calldata byte pricing can differ slightly as order IDs gain bytes.
    assert.ok(Math.abs(stage.match.gas-report.historyGas[0].match.gas)<1500);
    assert.ok(Math.abs(stage.bid.gas-report.historyGas[0].bid.gas)<1500);
  }
  report.checks.push({check:'同规格新增 128 张已撤订单后，挂求购与撮合的 Gas 对比差值小于 1500'});
  const dest=fileURLToPath(new URL('./evidence/ethereum-market-metadata.json',import.meta.url));
  fs.writeFileSync(dest,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({checks:report.checks.map(c=>c.check),historyGas:report.historyGas,dest},null,2));
}finally{await game.stop();}

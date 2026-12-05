import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ganache from 'ganache';
import solc from 'solc';
import {BrowserProvider,ContractFactory,ZeroAddress,ZeroHash,id} from 'ethers';

const require=createRequire(import.meta.url);
const source=fs.readFileSync(new URL('./Archive.sol',import.meta.url),'utf8');
const compiled=JSON.parse(solc.compile(JSON.stringify({
  language:'Solidity',sources:{'Archive.sol':{content:source}},
  settings:{evmVersion:'shanghai',viaIR:true,optimizer:{enabled:true,runs:150},
    outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}
}),{import:specifier=>({contents:fs.readFileSync(require.resolve(specifier),'utf8')})}));
assert.deepEqual(compiled.errors?.filter(error=>error.severity==='error')??[],[]);
const artifacts=compiled.contracts['Archive.sol'];
assert(artifacts.Archive.evm.deployedBytecode.object.length/2<=24576,'EVM runtime bytecode exceeds EIP-170');
const rpc=ganache.provider({chain:{chainId:31337,hardfork:'shanghai'},logging:{quiet:true},wallet:{deterministic:true}});
const provider=new BrowserProvider(rpc,undefined,{cacheTimeout:-1});
provider.pollingInterval=50;
const [referee,driverA,driverB,driverC]=await Promise.all(Array.from({length:4},(_,i)=>provider.getSigner(i)));
const drivers=await Promise.all([driverA,driverB,driverC].map(signer=>signer.getAddress()));
const report={network:'隔离 Ganache 31337，模拟随机源',checks:[],receipts:{}};

async function confirmed(label,transaction){
  const receipt=await (await transaction).wait();
  assert.equal(receipt.status,1);
  if(label) report.receipts[label]={hash:receipt.hash,block:receipt.blockNumber,status:receipt.status};
  return receipt;
}
async function deploy(name,args=[]){
  const artifact=artifacts[name];
  const contract=await new ContractFactory(artifact.abi,artifact.evm.bytecode.object,referee).deploy(...args);
  await confirmed(name,contract.deploymentTransaction());
  return contract;
}

try{
  const credits=await deploy('Credits',[drivers]);
  const rng=await deploy('LocalMockRandom');
  const archive=await deploy('Archive',[credits.target,await referee.getAddress(),rng.target]);
  for(const [offset,driver] of [driverA,driverB].entries()){
    for(const model of [0,1,4,5])await confirmed(null,archive.seed(drivers[offset],model,0));
    const car=1+4*offset;
    for(let slot=0;slot<3;slot++)await confirmed(null,archive.connect(driver).fit(car,slot,car+slot+1));
  }
  const race=id('three-car rainport grid test');
  const manifest=id('course 2; three drivers and five AI; deterministic rules');
  const configs=[[1,2,3,4],[5,6,7,8],[0,0,0,0]];
  const pool=2;
  await assert.rejects(archive.connect(driverA).startMultiplayer.staticCall(race,drivers,configs,pool,manifest),/RefereeOnly/);
  await assert.rejects(archive.startMultiplayer.staticCall(race,[drivers[0],drivers[0]],[[1,2,3,4],[0,0,0,0]],pool,manifest),/AlreadyStarted/);
  await archive.startMultiplayer.staticCall(race,[drivers[0]],[[1,2,3,4]],pool,manifest);
  await assert.rejects(archive.startMultiplayer.staticCall(race,[],[],pool,manifest),/InvalidGrid/);
  await assert.rejects(archive.startMultiplayer.staticCall(race,Array(9).fill(drivers[0]),Array(9).fill(configs[0]),pool,manifest),/InvalidGrid/);
  const staleConfig=[configs[0],[5,6,7,99],configs[2]];
  await assert.rejects(archive.startMultiplayer.staticCall(race,drivers,staleConfig,pool,manifest),/GridChanged/);
  await assert.rejects(async()=>{
    const tx=await archive.startMultiplayer(race,drivers,staleConfig,pool,manifest,{gasLimit:1000000n});
    await tx.wait();
  },error=>{
    assert.equal(error.receipt?.status,0);
    report.receipts.rejectedGrid={hash:error.receipt.hash,block:error.receipt.blockNumber,status:0};
    return true;
  });
  assert.equal(await archive.multiplayerManifest(race),ZeroHash);
  assert.equal(await archive.busyUntil(1),0n);
  assert.equal((await archive.race(race,drivers[0])).stage,0n);
  const gridReceipt=await confirmed('grid',archive.startMultiplayer(race,drivers,configs,pool,manifest));
  const grid=await Promise.all(drivers.map(driver=>archive.race(race,driver)));
  assert.equal(await archive.multiplayerManifest(race),manifest);
  for(const [i,slot] of grid.entries()){
    assert.equal(slot.stage,1n);
    assert.equal(slot.pool,BigInt(pool));
    assert.equal(slot.startTime,grid[0].startTime);
    assert.deepEqual(slot.config.map(Number),configs[i]);
    assert.equal(await archive.raceRules(await archive.entry(race,drivers[i])),manifest);
  }
  const gridEvents=await archive.queryFilter(archive.filters.Grid(race),gridReceipt.blockNumber,gridReceipt.blockNumber);
  assert.deepEqual(gridEvents.map(e=>e.transactionHash),drivers.map(()=>gridReceipt.hash));
  await assert.rejects(archive.startMultiplayer.staticCall(race,drivers,configs,pool,manifest),/RaceAlreadyReserved/);
  await assert.rejects(archive.start.staticCall(race,await referee.getAddress(),0),/RaceAlreadyReserved/);
  await assert.rejects(archive.connect(driverA).fit.staticCall(1,0,0),/CarRacing/);
  await assert.rejects(archive.connect(driverB).fit.staticCall(5,0,0),/CarRacing/);
  report.checks.push('一个链上交易锁定同场三位玩家的车辆和规则摘要；配置已变化时整笔回退');

  const summary=id('summary A'),replay=id('replay A');
  await assert.rejects(archive.confirm.staticCall(race,drivers[0],1,82000,summary,replay),/InvalidClock/);
  await provider.send('evm_increaseTime',[110]);
  await provider.send('evm_mine',[]);
  await confirmed('classifiedA',archive.confirm(race,drivers[0],1,82000,summary,replay));
  assert.equal(await archive.busyUntil(1),0n);
  assert((await archive.busyUntil(5))>0n);
  await assert.rejects(archive.confirm.staticCall(race,drivers[1],1,83000,id('summary B'),id('replay B')),/RankAlreadyClassified/);
  assert.equal((await archive.race(race,drivers[1])).stage,1n);
  await confirmed('quitC',archive.abandon(race,drivers[2]));
  await assert.rejects(archive.draw.staticCall(race,drivers[2]),/ConfirmFirst/);
  await provider.send('evm_increaseTime',[220]);
  await provider.send('evm_mine',[]);
  await confirmed('classifiedB',archive.confirm(race,drivers[1],4,83000,id('summary B'),id('replay B')));
  assert.equal((await archive.race(race,drivers[1])).rank,4n);
  assert.equal((await archive.race(race,drivers[2])).stage,4n);
  assert.equal(await archive.busyUntil(5),0n);
  report.checks.push('拒绝重复真人名次，允许 AI 占据间隔名次；退出、解锁与恢复结算按钱包独立');

  await confirmed('settledB',archive.connect(driverB).draw(race,drivers[1]));
  assert.equal((await archive.race(race,drivers[0])).stage,2n);
  const drawA=await confirmed('settledA',archive.connect(driverA).draw(race,drivers[0]));
  const prize=(await archive.race(race,drivers[0])).prize;
  assert(prize>0n,'rank one must receive an NFT');
  assert.equal(await archive.ownerOf(prize),drivers[0]);
  assert.equal((await archive.asset(prize)).origin,race);
  assert.equal((await archive.asset(prize)).originRank,1n);
  assert.equal((await archive.asset(prize)).first,drivers[0]);
  const after=await archive.tokenCount();
  await confirmed('retryA',archive.connect(driverC).draw(race,drivers[0]));
  assert.equal(await archive.tokenCount(),after);
  const rewards=await archive.queryFilter(archive.filters.Reward(race));
  assert.equal(rewards.length,2);
  assert.equal(rewards.find(e=>e.args.driver===drivers[0]).transactionHash,drawA.hash);
  const minted=await archive.queryFilter(archive.filters.Transfer(ZeroAddress,drivers[0],prize));
  assert.equal(minted.length,1);
  report.checks.push('同一场比赛的两位完赛车手可分开结算，奖励归原参赛钱包，重复调用只读已结算的奖品');
  report.race=race;
  report.wallets=drivers;
  report.winnerPrize=Number(prize);
  if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{
  provider.destroy();
  await rpc.disconnect();
}

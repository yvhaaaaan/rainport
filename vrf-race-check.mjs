import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {Contract,ContractFactory,id as digest} from 'ethers';
import solc from 'solc';
import {botPilot} from './physics.mjs';
import {runInputs} from './evm-rules.mjs';

const root=fileURLToPath(new URL('.',import.meta.url));
const data=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-vrf-race-'));
const reserve=net.createServer();
await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));
const port=reserve.address().port;
await new Promise(resolve=>reserve.close(resolve));
delete process.env.RAINPORT_RPC_URL;
process.env.RAINPORT_LEDGER='evm';
process.env.RAINPORT_DATA=data;
process.env.PORT=String(port);
process.env.RPC_PORT='0';
process.env.UWS_USE_FALLBACK='1';
const {launch}=await import('./server.mjs');
const fixtures=['RainportVRF.sol','test-contracts/LocalVRFCoordinator.sol'];
const sources=Object.fromEntries(fixtures.map(name=>[name,{content:fs.readFileSync(path.join(root,name),'utf8')}]));
const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{
  evmVersion:'shanghai',optimizer:{enabled:true,runs:150},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}},
}})));
assert.deepEqual(compiled.errors?.filter(error=>error.severity==='error')??[],[]);
const evidence={network:'独立 Ganache 节点与本地异步协调器',course:'alpine',checks:[],receipts:{}};
async function receipt(name,pending){
  const transaction=await pending;
  const mined=await transaction.wait();
  assert.equal(mined.status,1);
  evidence.receipts[name]={hash:mined.hash,block:mined.blockNumber};
  return mined;
}
let game=await launch({listen:false,showcase:false});
const wallet='A',driver=game.wallets[wallet];
const checkBrowser=process.argv.includes('--browser');
async function openRewardBookmark(race){
  const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const profile=fs.mkdtempSync(path.join(data,'browser-'));
  const {stdout}=await promisify(execFile)(chrome,['--headless=new','--no-first-run','--disable-gpu','--dump-dom',
    '--virtual-time-budget=5000','--user-data-dir='+profile,'http://127.0.0.1:'+port+'/#reward='+race],
    {windowsHide:true,maxBuffer:3*1024*1024,timeout:25000});
  return stdout;
}
const httpApi=async(route,body)=>{
  const response=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({wallet,...body})});
  const json=await response.json();assert.equal(response.status,200,JSON.stringify(json));return json;
};
async function deploy(file,name,args=[]){
  const artifact=compiled.contracts[file][name];
  const instance=await new ContractFactory(artifact.abi,artifact.evm.bytecode.object,game.signers['裁判']).deploy(...args);
  await receipt(name,instance.deploymentTransaction());return instance;
}
try{
  let coordinator=await deploy(fixtures[1],'LocalVRFCoordinator');
  const adapter=await deploy(fixtures[0],'RainportVRF',[coordinator.target,7,digest('local fixture gas lane'),3,true]);
  await receipt('select-local-fixture',game.arc.setRandomSource(adapter.target));
  await receipt('bind',adapter.bindArchive(game.meta.Archive));
  await receipt('subscribe',coordinator.addConsumer(7,adapter.target));
  const initialCount=await game.arc.tokenCount();
  const grid=await game.api('start',{wallet,car:1,carType:'prototype',courseId:evidence.course});
  evidence.race=grid.id;
  const originalClock=Date.now;
  let time=grid.ms,frame=grid;
  try{
    Date.now=()=>time;
    while(!frame.done&&time-grid.ms<=240000){
      const controls=botPilot(game.runs[wallet]);
      frame=game.drive(wallet,grid.id,[...controls,Number(frame.t>=2&&frame.t<6)]);
      time+=100;
    }
  }finally{Date.now=originalClock;}
  assert.equal(frame.done,true);
  await game.node.provider.request({method:'evm_increaseTime',params:[Math.ceil(frame.t)+3]});
  const pending=await game.api('finish',{wallet,id:grid.id});
  assert.deepEqual([pending.pendingRandomness,pending.randomSource,pending.rank],[true,adapter.target,frame.rank]);
  assert.equal(Object.hasOwn(pending,'prize'),false);
  const startedAt=await game.provider.getBlockNumber();
  assert.equal((await game.api('finish',{wallet,id:grid.id})).requestId,pending.requestId);
  assert.equal(await game.provider.getBlockNumber(),startedAt);
  assert.equal(await game.arc.tokenCount(),initialCount);
  evidence.requestId=pending.requestId;
  evidence.checks.push('云岭山道真实规则复算通过，首次完赛返回待回传，重复查询未产生新区块或奖品');

  // Restart both node and website on the isolated saved world while the request is pending.
  const coordinatorAddress=coordinator.target;
  await game.stop();game=null;
  game=await launch({listen:true,showcase:false});
  const connectCoordinator=()=>new Contract(coordinatorAddress,
    compiled.contracts[fixtures[1]].LocalVRFCoordinator.abi,game.signers['裁判']);
  coordinator=connectCoordinator();
  const restored=await httpApi('state',{});
  assert.equal(restored.active?.id,grid.id);
  assert.equal(restored.active?.pendingRandomness,true);
  assert(!restored.records.some(item=>item.id===grid.id));
  const retry=await httpApi('finish',{id:grid.id});
  assert.deepEqual([retry.requestId,retry.pendingRandomness],[pending.requestId,true]);
  assert.equal(await coordinator.nextId(),1n);
  assert.equal(await game.provider.getBlockNumber(),startedAt);
  evidence.checks.push('重启节点与网页后，由实时 HTTP 接口恢复原待开奖比赛，库存与历史记录均未提前发奖');
  if(checkBrowser){
    const pendingPage=await openRewardBookmark(grid.id);
    assert.match(pendingPage,/<h2>等待可验证随机数<\/h2>/);
    assert.match(pendingPage,/随机请求编号/);
    assert(!pendingPage.includes('data-reward-stage="sealed"'));
  }

  // The website and its steward can be unavailable when the callback arrives.
  // Let a different signer finalize before bringing the site back.
  await game.stop();game=null;
  game=await launch({listen:false,showcase:false});
  coordinator=connectCoordinator();
  // Choose a word in the legendary interval for every possible classification.
  await receipt('verified-callback-fixture',coordinator.fulfill(pending.requestId,9999));
  await receipt('finalized-by-independent-wallet',game.arc.connect(game.signers.C).draw(grid.id,driver));
  await game.stop();game=null;
  game=await launch({listen:true,showcase:false});
  const settled=await httpApi('finish',{id:grid.id});
  assert.equal(settled.prize,Number(initialCount)+1);
  assert.equal((await game.arc.asset(settled.prize)).edition,3n);
  assert.equal(await game.arc.ownerOf(settled.prize),driver);
  assert.equal((await game.race(grid.id,driver)).stage,3n);
  const replay=await httpApi('replay',{id:grid.id});
  evidence.verified=runInputs(settled,replay);
  const finalState=await httpApi('state',{});
  assert.equal(finalState.active,null);
  assert.equal(finalState.records.filter(item=>item.id===grid.id).length,1);
  assert.deepEqual(await httpApi('finish',{id:grid.id}),settled);
  assert.equal(await game.arc.tokenCount(),initialCount+1n);
  const requests=await game.arc.queryFilter(game.arc.filters.RewardRequested(grid.id,driver));
  const draws=await game.arc.queryFilter(game.arc.filters.Reward(grid.id,driver));
  assert.equal(requests.length,1);assert.equal(draws.length,1);
  assert.equal(draws[0].transactionHash,evidence.receipts['finalized-by-independent-wallet'].hash);
  assert(settled.tx.includes(draws[0].transactionHash),'record must include the actual third-party mint receipt');
  evidence.receipts.request={hash:requests[0].transactionHash,block:requests[0].blockNumber};
  evidence.prize=settled.prize;
  evidence.checks.push('协调器回传后钱包 C 可为 A 完成唯一铸造；HTTP 结算、藏品归属与独立重演一致');
  if(checkBrowser){
    const resultPage=await openRewardBookmark(grid.id);
    assert.match(resultPage,/data-reward-stage="sealed"/);
    assert(!resultPage.includes('<h2>等待可验证随机数</h2>'));
    evidence.checks.push('Chrome 两次打开同一领奖书签，回传前显示等待与请求编号，领奖交易确认后显示链上奖箱');
  }
  const output=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
  if(output)fs.writeFileSync(path.resolve(output),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{if(game)await game.stop();}

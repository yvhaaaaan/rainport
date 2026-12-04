import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ganache from 'ganache';
import solc from 'solc';
import {AbiCoder,BrowserProvider,ContractFactory,concat,id as digest} from 'ethers';

const root=fileURLToPath(new URL('.',import.meta.url));
const require=createRequire(import.meta.url);
const names=['Archive.sol','RainportVRF.sol','test-contracts/LocalVRFCoordinator.sol'];
const sources=Object.fromEntries(names.map(name=>[name,{content:fs.readFileSync(path.join(root,name),'utf8')}]));
const build=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{
  evmVersion:'shanghai',viaIR:true,optimizer:{enabled:true,runs:150},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}},
}}),{import(name){return {contents:fs.readFileSync(require.resolve(name.startsWith('@')?name:path.resolve(root,name)),'utf8')};}}));
assert.deepEqual(build.errors?.filter(message=>message.severity==='error').map(message=>message.formattedMessage)??[],[]);
const rpc=ganache.provider({chain:{chainId:31337,hardfork:'shanghai'},logging:{quiet:true},wallet:{deterministic:true}});
const provider=new BrowserProvider(rpc,undefined,{cacheTimeout:-1});
provider.pollingInterval=50;
const [referee,driverA,driverB,relayer]=await Promise.all([0,1,2,3].map(i=>provider.getSigner(i)));
const [a,b]=await Promise.all([driverA.getAddress(),driverB.getAddress()]);
const evidence={network:'isolated Ganache 31337',randomSource:'本地协调器固定输入，验证 VRF 请求和回调协议',checks:[],receipts:{}};
const save=async(label,tx)=>{
  const receipt=await(await tx).wait();
  assert.equal(receipt.status,1);
  evidence.receipts[label]={hash:receipt.hash,block:receipt.blockNumber};
  return receipt;
};
async function deploy(source,name,args=[]){
  const artifact=build.contracts[source][name];
  const instance=await new ContractFactory(artifact.abi,artifact.evm.bytecode.object,referee).deploy(...args);
  await save(name,instance.deploymentTransaction());
  return instance;
}
try{
  const keyHash=digest('fixture Sepolia gas lane');
  const coordinator=await deploy(names[2],'LocalVRFCoordinator');
  const adapter=await deploy(names[1],'RainportVRF',[coordinator.target,7,keyHash,5,false]);
  const credits=await deploy(names[0],'Credits',[[a,b]]);
  const archive=await deploy(names[0],'Archive',[credits.target,await referee.getAddress(),adapter.target]);
  const sameRace=digest('two drivers in one verified race');
  await assert.rejects(adapter.connect(driverA).bindArchive.staticCall(archive.target),/ArchiveBindingClosed/);
  await save('bind',adapter.bindArchive(archive.target));
  await assert.rejects(adapter.bindArchive.staticCall(archive.target),/ArchiveBindingClosed/);
  await assert.rejects(adapter.connect(driverA).request.staticCall(sameRace,a),/ArchiveOnly/);
  for(const [driver,rank] of [[a,1],[b,8]]){
    await save('grid-'+rank,archive.start(sameRace,driver,0));
    await assert.rejects(archive.draw.staticCall(sameRace,driver),/ConfirmFirst/);
    await save('confirmed-'+rank,archive.confirm(sameRace,driver,rank,1,digest('result'+rank),digest('inputs'+rank)));
  }
  assert.equal(await coordinator.nextId(),0n);
  await assert.rejects(archive.draw.staticCall(sameRace,a),/UnknownConsumer/);
  assert.equal((await archive.rewardRandomness(sameRace,a)).requestId,0n);
  await save('addConsumer',coordinator.addConsumer(7,adapter.target));
  evidence.checks.push('成绩确认后才可请求；订阅未授权时保留成绩，修复订阅后可重试');

  const request=await save('request-A',archive.connect(relayer).draw(sameRace,a));
  const event=request.logs.map(log=>{try{return coordinator.interface.parseLog(log);}catch{return null;}})
    .find(log=>log?.name==='RequestParameters');
  const args=event.args;
  assert.equal(args.keyHash,keyHash);
  assert.deepEqual([args.subId,args.confirmations,args.gasLimit,args.numWords],[7n,5n,120000n,1n]);
  assert.equal(args.extraArgs,concat([digest('VRF ExtraArgsV1').slice(0,10),AbiCoder.defaultAbiCoder().encode(['bool'],[false])]));
  await save('request-B',archive.connect(driverB).draw(sameRace,b));
  const pending=await archive.rewardRandomness(sameRace,a);
  assert.equal(pending.ready,false);
  assert.equal(pending.sourceAddress,adapter.target);
  assert.equal((await archive.race(sameRace,a)).stage,2n);
  await save('repeat-pending',archive.draw(sameRace,a));
  assert.equal(await coordinator.nextId(),2n);
  assert.equal(await adapter.requestIdFor(sameRace,a),1n);
  assert.equal(await adapter.requestIdFor(sameRace,b),2n);
  await assert.rejects(archive.confirm.staticCall(sameRace,a,2,1,digest('revised'),digest('inputs')),/InvalidResult/);
  await assert.rejects(archive.abandon.staticCall(sameRace,a));
  await assert.rejects(adapter.connect(driverA).rawFulfillRandomWords.staticCall(1,[444]),/CoordinatorOnly/);
  evidence.checks.push('每场每人唯一请求；重复提交保持待回调，只有部署时绑定的协调器有权回传');

  await save('reply-B',coordinator.fulfill(2,0)); // A zero random word is legitimate.
  assert.equal((await archive.rewardRandomness(sameRace,b)).ready,true);
  assert.equal((await archive.rewardRandomness(sameRace,a)).ready,false);
  await save('reply-A',coordinator.fulfill(1,9850));
  await save('duplicate-callback',coordinator.fulfill(1,0));
  assert.equal((await archive.rewardRandomness(sameRace,a)).word,9850n);
  assert.equal(await archive.tokenCount(),0n);
  assert.equal((await archive.race(sameRace,a)).stage,2n);
  await save('final-A',archive.connect(driverB).draw(sameRace,a));
  await save('final-B',archive.connect(relayer).draw(sameRace,b));
  const prize=(await archive.race(sameRace,a)).prize;
  assert.equal(await archive.ownerOf(prize),a);
  assert.equal((await archive.asset(prize)).edition,3n);
  assert.deepEqual([(await archive.race(sameRace,b)).prize,(await archive.race(sameRace,b)).stage],[0n,3n]);
  await save('repeat-final-A',archive.connect(relayer).draw(sameRace,a));
  await save('repeat-final-B',archive.connect(driverA).draw(sameRace,b));
  assert.equal(await archive.tokenCount(),1n);
  for(const driver of [a,b]){
    assert.equal((await archive.queryFilter(archive.filters.RewardRequested(sameRace,driver))).length,1);
    assert.equal((await archive.queryFilter(archive.filters.Reward(sameRace,driver))).length,1);
  }
  evidence.checks.push('交叉顺序回传、随机数为零和重复回调均可处理；第三方可继续同一笔领奖，传奇和未掉落都只结算一次');
  evidence.addresses={archive:archive.target,adapter:adapter.target,localCoordinator:coordinator.target};
  if(process.argv[2])fs.writeFileSync(path.resolve(process.argv[2]),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}finally{
  provider.destroy();
  await rpc.disconnect();
}

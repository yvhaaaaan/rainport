import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import ganache from 'ganache';
import {Contract,JsonRpcProvider,Wallet,id as digest,parseEther} from 'ethers';
import solc from 'solc';

const root=fileURLToPath(new URL('.',import.meta.url));
const out=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-public-deploy-rehearsal-'));
const coordinator='0x9DdfaCa8183c41ad55329BdeeD9F6A8d53168B1B';
const keyHash='0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae';
const id=7n, chainId=11155111;
// Bytecode is installed directly into this local node at the coordinator's
// address. This small fixture models the subscription ABI and never verifies a VRF proof.
const fixture=`// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;
import "RainportVRF.sol";
contract SubscriptionFixture is ISubscriptionCoordinator {
    address owner;address[] consumers;uint64 count;
    function initialize() external {require(owner==address(0));owner=msg.sender;}
    function getSubscription(uint256 sub) external view returns(uint96,uint96,uint64,address,address[] memory){
        require(sub==7);return (1 ether,0,count,owner,consumers);
    }
    function addConsumer(uint256 sub,address user) external {require(sub==7&&msg.sender==owner);consumers.push(user);}
    function requestRandomWords(RandomWordsRequest calldata req) external returns(uint256){
        require(consumers.length==1&&msg.sender==consumers[0]&&req.subId==7);return ++count;
    }
}`;
const sources={'SubscriptionFixture.sol':{content:fixture},'RainportVRF.sol':{content:fs.readFileSync(path.join(root,'RainportVRF.sol'),'utf8')}};
const built=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{evmVersion:'shanghai',
  outputSelection:{'*':{'*':['abi','evm.deployedBytecode.object']}}}})));
assert.deepEqual(built.errors?.filter(error=>error.severity==='error')??[],[]);
const artifact=built.contracts['SubscriptionFixture.sol'].SubscriptionFixture;
const wallets=Array.from({length:4},()=>Wallet.createRandom());
const node=ganache.server({chain:{chainId,hardfork:'shanghai'},miner:{blockTime:1},logging:{quiet:true},
  wallet:{accounts:wallets.map(w=>({secretKey:w.privateKey,balance:'0x'+parseEther('100').toString(16)}))}});
await node.listen(0,'127.0.0.1');
const rpc='http://127.0.0.1:'+node.address().port;
const provider=new JsonRpcProvider(rpc,undefined,{cacheTimeout:-1});
provider.pollingInterval=120;
const [referee,first,second,treasury]=wallets.map(w=>w.connect(provider));
const dir=path.join(out,'deployment');
const env={...process.env,RAINPORT_RPC_URL:rpc,RAINPORT_REFEREE_KEY:referee.privateKey,RAINPORT_VRF_SUB_ID:String(id),
  RAINPORT_RECIPIENTS:[first.address,second.address].join(','),RAINPORT_TREASURY:treasury.address};
const run=async(environment)=>promisify(execFile)(process.execPath,['deploy-sepolia.mjs','--broadcast',dir],
  {cwd:root,env:environment,windowsHide:true,maxBuffer:2*1024*1024,timeout:240000}).then(value=>value.stdout);
const report={network:'隔离 Ganache，链 ID 11155111；本机模拟订阅协调器，未向公共网络广播',checks:[]};
let game;
try{
  await provider.send('evm_setAccountCode',[coordinator,'0x'+artifact.evm.deployedBytecode.object]);
  const subscription=new Contract(coordinator,artifact.abi,referee);
  await(await subscription.initialize()).wait();
  const initialNonce=await provider.getTransactionCount(referee.address);
  const noKey={...env};delete noKey.RAINPORT_REFEREE_KEY;
  await assert.rejects(run(noKey),error=>error.stderr.includes('RAINPORT_REFEREE_KEY'));
  assert.equal(await provider.getTransactionCount(referee.address),initialNonce);
  report.checks.push('缺少专用签名密钥时部署被拒绝，未消耗部署者交易序号');

  await run(env);
  const manifestFile=path.join(dir,'deployment.json');
  const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  const hashes=Object.values(manifest.transactions);
  assert.equal(manifest.chainId,chainId);assert.equal(manifest.coordinator,coordinator);assert.equal(manifest.keyHash,keyHash);
  assert.deepEqual(manifest.recipients,[first.address,second.address]);assert.equal(manifest.treasury,treasury.address);
  const vrf=new Contract(manifest.RainportVRF,built.contracts['RainportVRF.sol'].RainportVRF.abi,provider);
  const arc=new Contract(manifest.Archive,[
    'function source() view returns(address)','function setRandomSource(address)','function referee() view returns(address)','function treasury() view returns(address)',
    'function ownerOf(uint256) view returns(address)','function tokenCount() view returns(uint256)','function genesisClosed() view returns(bool)',
    'function start(bytes32,address,uint256)','function confirm(bytes32,address,uint8,uint256,bytes32,bytes32)','function draw(bytes32,address)',
    'function rewardRandomness(bytes32,address) view returns(address,uint256,bool,uint256)',
  ],referee);
  const credits=new Contract(manifest.Credits,['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)'],provider);
  assert.equal(await arc.genesisClosed(),true);assert.equal(await arc.tokenCount(),8n);
  assert.equal(await arc.source(),vrf.target);assert.equal(await arc.referee(),referee.address);assert.equal(await arc.treasury(),treasury.address);
  await assert.rejects(arc.setRandomSource.staticCall(coordinator),/SourceFixed/);
  assert.equal(await vrf.archive(),arc.target);assert.equal(await vrf.coordinator(),coordinator);
  assert.equal(await vrf.subscriptionId(),id);assert.equal(await vrf.nativePayment(),false);
  assert.deepEqual(Array.from((await subscription.getSubscription(id))[4]),[vrf.target]);
  for(const [n,w] of [first,second].entries()){
    for(let asset=1;asset<=4;asset++)assert.equal(await arc.ownerOf(n*4+asset),w.address);
    assert.equal(await credits.balanceOf(w.address),10000n);assert.equal(await credits.allowance(w.address,arc.target),0n);
  }
  const receipts=await Promise.all(hashes.map(hash=>provider.getTransactionReceipt(hash)));
  const paints=new Contract(manifest.PaintShop,['function archive() view returns(address)','function COLORS() view returns(uint8)'],provider);
  assert.equal(await paints.archive(),manifest.Archive);
  assert.equal(await paints.COLORS(),6n);
  const stickers=new Contract(manifest.StickerCases,['function archive() view returns(address)','function DESIGNS() view returns(uint8)'],provider);
  assert.equal(await stickers.archive(),manifest.Archive);assert.equal(await stickers.DESIGNS(),20n);
  assert.equal(hashes.length,16);
  assert(receipts.every(tx=>tx?.status===1));
  report.contracts={Archive:manifest.Archive,Credits:manifest.Credits,RainportVRF:manifest.RainportVRF,PaintShop:manifest.PaintShop,StickerCases:manifest.StickerCases};
  report.receipts=Object.fromEntries(Object.entries(manifest.transactions).map(([label,hash],index)=>[label,{hash,block:receipts[index].blockNumber}]));
  report.checks.push('隔离节点实跑部署和绑定五份合约，车漆和贴纸合约绑定原资产合约，两位收件人各获 10,000 CR 与四个 NFT');
  const after=await provider.getTransactionCount(referee.address);
  await run(env);
  assert.equal(await provider.getTransactionCount(referee.address),after);
  assert.deepEqual(JSON.parse(fs.readFileSync(manifestFile,'utf8')),manifest);
  assert.equal((await subscription.getSubscription(id))[4].length,1);
  report.checks.push('相同目录与参数再次 --broadcast 从回执恢复，未发生新部署、重复加订阅或重复发放');

  const race=digest('subscription rehearsal grid');
  await(await arc.start(race,first.address,0)).wait();
  await(await arc.confirm(race,first.address,2,1,digest('test result'),digest('test replay'))).wait();
  const draw=await(await arc.connect(second).draw(race,first.address)).wait();
  const waiting=await arc.rewardRandomness(race,first.address);
  assert.deepEqual([waiting[0],waiting[1],waiting[2]],[vrf.target,1n,false]);
  report.receipts.request={hash:draw.hash,block:draw.blockNumber};
  report.checks.push('部署后的实际 Archive.draw 经已注册适配器请求订阅，链上返回请求编号 1 与待回调状态');

  Object.assign(process.env,{RAINPORT_LEDGER:'evm',RAINPORT_RPC_URL:rpc,RAINPORT_ETH_CHAIN_ID:String(chainId),
    RAINPORT_DEPLOYMENT:manifestFile,RAINPORT_DATA:path.join(out,'read-only-service')});
  delete process.env.RAINPORT_REFEREE_KEY;
  const {launch}=await import('./server.mjs');
  game=await launch({listen:false,showcase:false});
  const state=await game.api('state',{wallet:'A'});
  assert.equal(state.network.external,true);assert.equal(state.network.refereeAvailable,false);
  assert.equal(state.assets.length,8);
  await assert.rejects(game.api('tx',{wallet:'A',fn:'buy',args:[1,200]}));
  report.checks.push('外部 RPC 模式可用部署清单只读查看 8 件资产，未配置裁判私钥时无法通过演示账户代签');
  if(process.argv[2])fs.writeFileSync(path.resolve(process.argv[2]),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{
  if(game)await game.stop();
  provider.destroy();
  await node.close();
}

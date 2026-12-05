import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {ethers} from 'ethers';
import {useRewardFixture} from './garage-reward-fixture.mjs';
import {paymentAllowance,selectPersonalWallet,sendWalletAction,signRaceLogin} from './ethereum-wallet.mjs';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-personal-wallet-'));
async function freePort(){
 const server=net.createServer();
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=server.address().port;await new Promise(ok=>server.close(ok));return port;
}
process.env.RAINPORT_DATA=path.join(dir,'ledger');process.env.RAINPORT_LEDGER='evm';
process.env.RAINPORT_PREFER_METAMASK='1';
delete process.env.RAINPORT_RPC_URL;delete process.env.RAINPORT_PUBLIC_ORIGIN;
process.env.RPC_PORT=String(await freePort());process.env.PORT=String(await freePort());
const {launch}=await import('./server.mjs');
const game=await launch({showcase:false});
let remote;
const wallets=[ethers.Wallet.createRandom().connect(game.provider),ethers.Wallet.createRandom().connect(game.provider)];
const [seller,buyer]=wallets;
const network=game.network,contracts=game.meta,receipts={};
const origin='http://127.0.0.1:'+process.env.PORT;
function testProvider(signer){
 let reject=false;
 return {rejectOnce(){reject=true},async request({method,params}){
  if(method==='eth_accounts'||method==='eth_requestAccounts')return [signer.address];
  if(method==='personal_sign')return signer.signMessage(ethers.getBytes(params[0]));
  if(method==='eth_sendTransaction'){
   if(reject){reject=false;throw Object.assign(Error('user rejected'),{code:4001})}
   const tx=params[0];assert.equal(tx.from,signer.address);
   return (await signer.sendTransaction(tx)).hash;
  }
  return game.provider.send(method,params);
 }};
}
async function inspect(hash){
 const rc=await game.receipt(hash);
 assert.equal(Number(rc.status),1);
 return {hash:rc.transactionHash,from:rc.from,block:Number(rc.blockNumber)};
}
try{
 for(const person of wallets)await(await game.signers.A.sendTransaction({to:person.address,value:ethers.parseEther('1')})).wait();
 await(await game.credits.connect(game.signers.B).transfer(buyer.address,200)).wait();
 await game.op('A','transferFrom',[game.wallets.A,seller.address,19]);
 const s=testProvider(seller),b=testProvider(buyer);
 assert.equal(await selectPersonalWallet(s,network),seller.address);
 const unenrolled={async request({method,params}){
  if(method==='eth_requestAccounts')return [seller.address];
  if(method==='eth_chainId')return '0x1';
  assert.equal(method,'wallet_switchEthereumChain');
  assert.deepEqual(params,[{chainId:'0x'+network.chainId.toString(16)}]);
  throw Object.assign(Error('Unrecognized chain'),{code:4902});
 }};
 await assert.rejects(selectPersonalWallet(unenrolled,network),error=>
  error.code==='RAINPORT_UNKNOWN_NETWORK'&&error.message.includes(String(network.chainId))&&error.message.includes(network.localRpcUrl));
 // An existing local network can have another display symbol. Re-adding it would fail in MetaMask.
 const setupCalls=[];
 const enrolled={async request(req){
  setupCalls.push(req.method);
  if(req.method==='wallet_switchEthereumChain'){assert.deepEqual(req.params,[{chainId:'0x'+network.chainId.toString(16)}]);return null}
  assert.notEqual(req.method,'wallet_addEthereumChain');
  return s.request(req);
 }};
 assert.equal(await selectPersonalWallet(enrolled,network,{configureLocal:true}),seller.address);
 assert.equal(setupCalls[0],'eth_chainId');
 assert(!setupCalls.includes('wallet_switchEthereumChain'));
 assert(!setupCalls.includes('eth_requestAccounts'));
 const {default:ganache}=await import('ganache');
 const other=ganache.provider({chain:{chainId:network.chainId,time:new Date('2024-01-01T00:00:00Z')},logging:{quiet:true}});
 let broadcast=false;
 const wrong={request:async ({method,params})=>{
  if(method==='eth_requestAccounts'||method==='eth_accounts')return [seller.address];
  if(method==='eth_sendTransaction')broadcast=true;
  return other.request({method,params});
 }};
 try{
  await assert.rejects(selectPersonalWallet(wrong,network),{code:'RAINPORT_LEDGER_MISMATCH'});
  await assert.rejects(sendWalletAction(wrong,network,contracts,seller.address,'list',[2,19,100,game.expiry()]),{code:'RAINPORT_LEDGER_MISMATCH'});
  assert.equal(broadcast,false);
 }finally{await other.disconnect()}
 await assert.rejects(game.api('tx',{wallet:seller.address,fn:'list',args:[2,19,100,game.expiry()]}),/个人钱包/);
 await assert.rejects(game.api('multi/current',{wallet:seller.address}),/签名登录/);
 const challenge=await game.api('walletChallenge',{wallet:seller.address},'',origin);
 const signature=await signRaceLogin(s,network,seller.address,challenge.message);
 await assert.rejects(game.api('walletLogin',{wallet:seller.address,...challenge,signature},'','http://localhost:1'),/过期|无效/);
 const login=await game.api('walletLogin',{wallet:seller.address,...challenge,signature},'',origin);
 await assert.rejects(game.api('walletLogin',{wallet:seller.address,...challenge,signature},'',origin),/过期|无效/);
 await assert.rejects(game.api('multi/current',{wallet:buyer.address},login.token,origin),/签名登录/);
 const run=await game.api('multi/create',{wallet:seller.address,car:0},login.token,origin);
 assert.equal(run.phase,'waiting');
 await game.api('multi/leave',{wallet:seller.address,code:run.code},login.token,origin);
 const offer=await sendWalletAction(s,network,contracts,seller.address,'list',[2,19,100,game.expiry()]);
 receipts.list=await inspect(offer);
 const id=Number(await game.arc.orderCount());
 assert.equal(await paymentAllowance(b,network,contracts,buyer.address),0n);
 receipts.approve=await inspect(await sendWalletAction(b,network,contracts,buyer.address,'approveCR',[100]));
 const before=await game.credits.balanceOf(buyer.address);
 b.rejectOnce();await assert.rejects(sendWalletAction(b,network,contracts,buyer.address,'buy',[id,100]),/取消签名/);
 assert.equal(await game.credits.balanceOf(buyer.address),before);
 assert.equal(await game.arc.ownerOf(19),seller.address);
 receipts.buy=await inspect(await sendWalletAction(b,network,contracts,buyer.address,'buy',[id,100]));
 assert.equal(await game.arc.ownerOf(19),buyer.address);
 assert.equal(await game.credits.balanceOf(buyer.address),before-100n);
 assert.equal(await game.credits.balanceOf(seller.address),98n);
 const state=await game.api('state',{wallet:buyer.address});
 assert.equal(state.assets.find(t=>t.id===19).owner,buyer.address);
 assert(state.orders.find(o=>o.id===id).hashes.includes(receipts.buy.hash));
 assert.equal(await paymentAllowance(b,network,contracts,buyer.address),0n);
 const bundle=[1,...(await game.asset(1)).parts];
 for(let slot=0;slot<3;slot++)await game.op('A','fit',[1,slot,0]);
 for(const token of bundle)await game.op('A','transferFrom',[game.wallets.A,seller.address,token]);
 for(let i=0;i<3;i++)await inspect(await sendWalletAction(s,network,contracts,seller.address,'fit',[1,i,bundle[i+1]]));
 receipts.listCar=await inspect(await sendWalletAction(s,network,contracts,seller.address,'list',[3,1,500,game.expiry()]));
 const carOrder=Number(await game.arc.orderCount());
 await(await game.credits.connect(game.signers.B).transfer(buyer.address,500)).wait();
 receipts.carApproval=await inspect(await sendWalletAction(b,network,contracts,buyer.address,'approveCR',[500]));
 const balances=()=>Promise.all([buyer.address,seller.address,game.wallets['手续费']].map(address=>game.credits.balanceOf(address)));
 const beforeBundle=await balances();
 receipts.buyCar=await inspect(await sendWalletAction(b,network,contracts,buyer.address,'buy',[carOrder,500]));
 const transfers=(await balances()).map((v,i)=>Number(v-beforeBundle[i]));
 assert.deepEqual(transfers,[-500,490,10]);
 for(const id of bundle)assert.equal(await game.arc.ownerOf(id),buyer.address);
 assert.deepEqual((await game.asset(1)).parts,bundle.slice(1));
 const manifest=path.join(dir,'deployment.json');
 fs.writeFileSync(manifest,JSON.stringify({...contracts,chainId:network.chainId,deploymentBlock:0}));
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const env={...process.env,PORT:String(port),RAINPORT_DATA:path.join(dir,'remote'),RAINPORT_DEPLOYMENT:manifest,
  RAINPORT_RPC_URL:'http://127.0.0.1:'+process.env.RPC_PORT,RAINPORT_ETH_CHAIN_ID:String(network.chainId)};
 fs.mkdirSync(env.RAINPORT_DATA);
 for(const name of ['compiled.json','build-key.json'])fs.copyFileSync(path.join(process.env.RAINPORT_DATA,name),path.join(env.RAINPORT_DATA,name));
 delete env.RAINPORT_REFEREE_KEY;
 remote=spawn(process.execPath,['server.mjs'],{cwd:new URL('.',import.meta.url),env,stdio:['ignore','pipe','pipe'],windowsHide:true});
 let log='';for(const stream of [remote.stdout,remote.stderr])stream.on('data',d=>{log+=String(d)});
 const end=Date.now()+70000;
 while(true){
  try{if((await fetch(base)).ok)break}catch{}
  if(remote.exitCode!==null||Date.now()>end)throw Error('Remote RPC server did not launch: '+log);
  await delay(200);
 }
 const api=async(k,body)=>(await fetch(base+'/api/'+k,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
 const remoteState=await api('state',{wallet:buyer.address});
 assert.equal(remoteState.network.external,true);
 assert.equal(remoteState.network.refereeAvailable,false);
 assert.equal(remoteState.balance,100);
 assert.match((await api('state',{wallet:'A'})).error,/MetaMask/);
 for(const route of ['tx','start']){
  const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({wallet:'A'})});
  assert.equal(response.status,404);
 }
 assert.equal((await api('receipt',{wallet:'访客',hash:receipts.buy.hash})).transactionHash,receipts.buy.hash);
 const student=ethers.Wallet.createRandom().address;
 const fund=async webPort=>JSON.parse((await promisify(execFile)(process.execPath,['fund-local.mjs',student,String(webPort)],
  {cwd:new URL('.',import.meta.url),windowsHide:true})).stdout);
 const funding=await fund(process.env.PORT);
 assert.equal(funding.from,game.wallets['港务车队']);
 assert.equal(funding.transfers.length,2);
 assert.equal(await game.provider.getBalance(student),ethers.parseEther('0.05'));
 assert.equal(await game.credits.balanceOf(student),500n);
 for(const tx of funding.transfers){
  const rc=await inspect(tx.hash);assert.equal(ethers.getAddress(rc.from),funding.from);assert.equal(rc.block,tx.block);
 }
 const second=await fund(process.env.PORT);
 assert.deepEqual(second.transfers,[]);
 await assert.rejects(fund(port),error=>error.code===1&&error.stderr.includes('只支持本机 Ganache 开发链'));
 let browserChecks,multiplayerScreens,stickerPreviews;
 if(process.argv.includes('--browser')){
  const {checkWalletScreen,checkMultiplayerScreens,checkStickerPreviews}=await import('./ethereum-wallet-browser-check.mjs');
  await inspect(await sendWalletAction(b,network,contracts,buyer.address,'approveCR',[3]));
  browserChecks=await checkWalletScreen({url:origin,profile:path.join(dir,'chrome'),provider:b,address:buyer.address,
   allowance:()=>paymentAllowance(b,network,contracts,buyer.address),rpcUrl:network.localRpcUrl,chainId:network.chainId});
  stickerPreviews=await checkStickerPreviews({url:origin,profile:path.join(dir,'preview'),provider:b});
  await useRewardFixture(game);
  multiplayerScreens=await checkMultiplayerScreens({url:origin,dir,providers:[s,b],addresses:[seller.address,buyer.address]});
  for(const driver of multiplayerScreens.drivers){
   const raceId=new URLSearchParams(driver.race.slice(1)).get('result');
   assert.equal(Number(await game.paints.racePaint(raceId,driver.address)),driver.paintApplied);
   assert.equal(Number(await game.paints.loanerPaint(driver.address)),driver.paintApplied);
   const applied=await game.paints.queryFilter(game.paints.filters.Painted(driver.address,0));
   assert.equal(applied.length,1);
   assert.equal(Number(applied[0].args.color),driver.paintApplied);
   driver.paintReceipt=await inspect(applied[0].transactionHash);
   const opens=await game.stickers.queryFilter(game.stickers.filters.CaseOpened(raceId,driver.address));
   assert.equal(opens.length,1);
   driver.caseReceipt=await inspect(opens[0].transactionHash);
   assert.equal(Number(await game.stickers.caseState(raceId,driver.address)),3);
   assert.equal(Number(await game.stickers.raceSticker(raceId,driver.address)),driver.stickerApplied);
   assert.equal(Number(await game.stickers.loanerSticker(driver.address)),driver.stickerApplied);
   const decals=await game.stickers.queryFilter(game.stickers.filters.StickerApplied(driver.address,0));
   assert.equal(decals.length,1);assert.equal(Number(decals[0].args.design),driver.stickerApplied);
   driver.stickerReceipt=await inspect(decals[0].transactionHash);
  }
 }
 const report={chainId:network.chainId,network:'隔离 Ganache，外部 RPC 只读客户端',seller:seller.address,buyer:buyer.address,
  room:run.id,asset:19,car:{ids:bundle,order:carOrder,balanceDelta:{buyer:transfers[0],seller:transfers[1],fee:transfers[2]}},receipts,browserChecks,multiplayerScreens,stickerPreviews,
  funding:{...funding,repeatTransfers:second.transfers.length,externalRpcRejected:true},
  checks:['登录签名绑定站点、地址且只可使用一次','相同链 ID 的独立网络在钱包广播前被区块指纹拦截','服务端拒绝替个人钱包发订单','拒签后余额与资产归属保持一致','直接钱包交易和 CR 授权、手续费、回执核对','两个独立钱包成交 500 CR 整车，四件过户且保留装配状态','外部 RPC 服务使用同一账本且禁用演示账户代签']};
 const output=JSON.stringify(report,null,2);
 fs.writeFileSync(new URL('./evidence/ethereum-wallet.json',import.meta.url),output+'\n');
 console.log(output);
}finally{
 remote?.kill();
 await game.stop();
}

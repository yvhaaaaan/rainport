import {enableControls,receiveControls,advanceRun,raceFrame} from './driver-sync.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {ethers} from 'ethers';
import {raceSessions} from './ethereum-accounts.mjs';
import {CURRENT_PHYSICS_VERSION,newRun,sample,input,rank,standings,splitTimes,botPilot,models,validCarType} from './physics.mjs';
import {COURSES,racePoolVersion} from './courses.mjs';
import {compiledRules,newRules,readRaceRules,archiveResult,saveContent,evidenceABI} from './evm-proof.mjs';
import {runInputs} from './evm-rules.mjs';
import {serveProof,checkedFiles} from './evm-proof-page.mjs';
import {createEthereumMultiplayer} from './evm-multiplayer.mjs';
import {migrateStickerCases,readStickerCases} from './sticker-cases.mjs';
import {multiplayerLedger} from './evm-multi-ledger.mjs';
import {replayTraffic} from './evm-multi-proof.mjs';
import {GRID_CHAIN_ID,LEGACY_CHAIN_ID,RAINPORT_CHAIN_ID,localChains} from './local-network.mjs';
import {raceHardware} from './assembly.mjs';
import {createRestartToken,ledgerDirectory,runtimeIdentity} from './local-service.mjs';
import {installLocalCaseUpgrade} from './local-case-upgrade.mjs';

const root=path.dirname(fileURLToPath(import.meta.url)), require=createRequire(import.meta.url);
const ledgerName='evm';
if(process.env.RAINPORT_LEDGER&&process.env.RAINPORT_LEDGER!=='evm')throw Error('当前游戏使用以太坊多人联机');
const remoteRpc=Boolean(process.env.RAINPORT_RPC_URL);
export const dir=ledgerDirectory(root);
fs.mkdirSync(dir,{recursive:true});
const read=(name,fallback)=>fs.existsSync(path.join(dir,name))?JSON.parse(fs.readFileSync(path.join(dir,name),'utf8')):fallback;
function write(name,value){const dest=path.join(dir,name);fs.writeFileSync(dest+'.tmp',JSON.stringify(value));fs.renameSync(dest+'.tmp',dest)}
const json=x=>JSON.parse(JSON.stringify(x,(k,v)=>typeof v==='bigint'?v.toString():v));
const digest=obj=>ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(obj)));
// Solidity's uint16 award-pool codes are part of the immutable race grid.
const contractCourses=Object.values(COURSES).sort((a,b)=>a.poolVersion-b.poolVersion).map(c=>c.id);
const port=Number(process.env.PORT||8790);
const codespaceName=process.env.CODESPACE_NAME;
const codespaceDomain=process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
const codespaceOrigin=ledgerName==='evm'&&!remoteRpc&&process.env.CODESPACES==='true'&&
  /^[a-z0-9-]+$/.test(codespaceName??'')&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(codespaceDomain??'')
  ?new URL('https://'+codespaceName+'-'+port+'.'+codespaceDomain):null;
const errorsZh={
 AssetListed:'此编号已有有效卖单，请先撤单',PartMounted:'部件仍装在车上，请先拆下',
 CarRacing:'车辆正在比赛',CarAssembled:'底盘上仍装有部件',
 CarListed:'车辆已挂牌，请先撤单',CarUnavailable:'车辆归属、挂牌或参赛状态不允许此操作',
 IncompatiblePart:'部件归属或槽位不匹配',NotYourChassis:'请选择自己的底盘和有效槽位',
 IncompleteCar:'整车需要三个有效的已装部件',OrderClosed:'该订单已成交、撤销或到期',
 BetterAskExists:'同款最低卖单已变化，请刷新订单簿',PriceChanged:'订单价格已变化',
 NotOwner:'当前钱包不持有该编号',WrongBuyer:'当前钱包无法购买此订单',
 NotYourOrder:'只有挂单人可在到期前撤单',InvalidPrice:'价格应为 1 至 10 亿的整数',
 InvalidExpiry:'订单有效期应在未来 30 天内',InvalidClock:'赛事计时与节点时间不符',
 ERC20InsufficientBalance:'测试币余额不足',ERC20InsufficientAllowance:'市场测试币额度不足',
 SlotChanged:'槽内配件已更换，请核对最新配置后重新装配'
};
function clean(e){
 const reason=e?.reason||e?.info?.error?.data?.reason||e?.revert?.name||e?.shortMessage||e?.message||String(e);
 return errorsZh[reason]||reason;
}
async function evmLedger(listen,seedMarket){
 const {default:solc}=await import('solc');
 let node,provider,manifest,chainId,fromBlock=0;
 const signers={},wallets={};
 if(remoteRpc){
  if(!process.env.RAINPORT_DEPLOYMENT)throw Error('请设置 RAINPORT_DEPLOYMENT 指向部署清单');
  manifest=JSON.parse(fs.readFileSync(process.env.RAINPORT_DEPLOYMENT,'utf8'));
  chainId=Number(manifest.chainId);fromBlock=Number(manifest.deploymentBlock??manifest.fromBlock);
  if(!Number.isSafeInteger(chainId)||chainId<1||!Number.isSafeInteger(fromBlock)||fromBlock<0||
     (process.env.RAINPORT_ETH_CHAIN_ID&&Number(process.env.RAINPORT_ETH_CHAIN_ID)!==chainId))throw Error('部署清单的网络或起始区块无效');
  provider=new ethers.JsonRpcProvider(process.env.RAINPORT_RPC_URL,undefined,{batchMaxCount:10});
  if(Number((await provider.getNetwork()).chainId)!==chainId)throw Error('RPC 网络与部署清单不符');
  if(process.env.RAINPORT_REFEREE_KEY)signers['裁判']=new ethers.Wallet(process.env.RAINPORT_REFEREE_KEY,provider);
 }else{
  const {default:ganache}=await import('ganache');
  const savedId=read('local-chain-id.json',null);
  chainId=savedId??(fs.existsSync(path.join(dir,'chain','CURRENT'))?LEGACY_CHAIN_ID:RAINPORT_CHAIN_ID);
  if(!localChains.includes(chainId))throw Error('无法识别存档的本地链 ID');
  if(savedId===null)write('local-chain-id.json',chainId);
  const opts={wallet:{mnemonic:'test test test test test test test test test test test junk',totalAccounts:8,defaultBalance:1000},chain:{chainId,...(chainId!==LEGACY_CHAIN_ID?{networkId:chainId}:{}),hardfork:'shanghai'},database:{dbPath:path.join(dir,'chain')},logging:{quiet:true},miner:{instamine:'eager'}};
  const rpcPort=Number(process.env.RPC_PORT||(chainId===LEGACY_CHAIN_ID?8547:chainId===GRID_CHAIN_ID?8557:8558));
  node=listen?ganache.server(opts):{provider:ganache.provider(opts)};if(listen)await node.listen(rpcPort,'127.0.0.1');
  provider=new ethers.BrowserProvider(node.provider,undefined,{cacheTimeout:-1});provider.pollingInterval=60;
  for(const [i,name] of ['裁判','A','B','C','港务车队','手续费'].entries()){signers[name]=await provider.getSigner(i);wallets[name]=await signers[name].getAddress()}
 }
 const code=fs.readFileSync(path.join(root,'Archive.sol'),'utf8');
 const compilerInput={language:'Solidity',sources:{'Archive.sol':{content:code}},settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:150},viaIR:true,outputSelection:{'Archive.sol':{'':['ast'],'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','evm.deployedBytecode.immutableReferences']}}}};
 const buildKey=digest([solc.version(),require('@openzeppelin/contracts/package.json').version,compilerInput]);
 let artifacts=read('build-key.json',null)===buildKey?read('compiled.json',null):null;
 if(!artifacts){
  const compiled=JSON.parse(solc.compile(JSON.stringify(compilerInput),{import:loc=>{try{return {contents:fs.readFileSync(require.resolve(loc),'utf8')}}catch{return {error:'Import missing '+loc}}}}));
  const errors=(compiled.errors||[]).filter(x=>x.severity==='error');if(errors.length)throw Error(errors.map(x=>x.formattedMessage).join('\n'));
  artifacts=compiled.contracts['Archive.sol'];
  const fields=compiled.sources['Archive.sol'].ast.nodes.flatMap(n=>n.nodes??[]).filter(n=>n.mutability==='immutable');
  artifacts.immutables=Object.fromEntries(fields.map(n=>[n.id,n.name]));
  write('compiled.json',artifacts);write('build-key.json',buildKey);
 }
 const meta=remoteRpc?Object.fromEntries(['Archive','Credits','RainportVRF','PaintShop','StickerShop','StickerCases','RewardCases'].filter(k=>manifest[k]).map(k=>[k,ethers.getAddress(manifest[k])])):read('contracts.json',{});
 if(remoteRpc&&(!meta.Archive||!meta.Credits))throw Error('部署清单缺少 Archive 或 Credits');
 const journal=read('receipts.json',[]);
 const signed=async(w,contract,fn,args=[],submitted,override={})=>{
   if(!Object.hasOwn(signers,w))throw Error('此操作需要资产持有人在自己的钱包签名');
   const tx=await contract.connect(signers[w])[fn](...args,override);submitted?.(tx.hash);
   let rc;try{rc=await tx.wait()}catch(e){
     rc=e.receipt;
     if(rc){
       // A mined revert has a status but no reason in its receipt. Re-read at the same block.
       try{await provider.call({from:tx.from,to:tx.to,data:tx.data,value:tx.value,blockTag:rc.blockNumber})}
       catch(reverted){e.reason=reverted.reason||reverted.info?.error?.data?.reason||clean(reverted)}
       journal.push({fn,w,h:tx.hash,b:rc.blockNumber,ok:false,args:json(args),reason:e.reason});write('receipts.json',journal)
     }throw e
   }
   journal.push({fn,w,h:tx.hash,b:rc.blockNumber,ok:rc.status===1,args:json(args)});write('receipts.json',journal);return rc;
 };
 async function deploy(name,args){
  const a=artifacts[name];if(meta[name]){if(await provider.getCode(meta[name])==='0x')throw Error('节点与部署文件不匹配');return new ethers.Contract(meta[name],a.abi,signers['裁判']||provider)}
  if(remoteRpc)throw Error('公开测试网需要先部署合约');
  const c=await new ethers.ContractFactory(a.abi,a.evm.bytecode.object,signers['裁判']).deploy(...args);await c.waitForDeployment();meta[name]=await c.getAddress();write('contracts.json',meta);return c;
 }
 const credits=await deploy('Credits',[['A','B','C','港务车队'].map(w=>wallets[w])]);
 if(!remoteRpc)await deploy('LocalMockRandom',[]);
 let arc=await deploy('Archive',[meta.Credits,wallets['手续费'],meta.LocalMockRandom]);
 let poolCount=1;
 try{poolCount=Number(await arc.coursePoolCount())}catch(error){
   if(error.code!=='CALL_EXCEPTION'||error.data!=='0x')throw error;
 }
 if(!Number.isInteger(poolCount)||poolCount<1)throw Error('节点返回的赛道奖池编号无效');
 const fullAssembly=poolCount>=9;
 if(!fullAssembly){
  const legacy=JSON.parse(JSON.stringify(artifacts.Archive.abi)
   .replace(/\buint256\[7\]/g,'uint256[4]').replace(/\buint256\[6\]/g,'uint256[3]'));
  arc=new ethers.Contract(meta.Archive,legacy,signers['裁判']||provider);
 }
 const paints=!remoteRpc||meta.PaintShop?await deploy('PaintShop',[meta.Archive]):null;
 const legacyStickers=meta.StickerShop?await deploy('StickerShop',[meta.Archive]):null;
 if(legacyStickers&&await legacyStickers.archive()!==meta.Archive)throw Error('旧版贴纸合约与部署清单不符');
 const cases=!remoteRpc||meta.StickerCases?await deploy('StickerCases',[meta.Archive,Boolean(legacyStickers)]):null;
 if(cases&&await cases.archive()!==meta.Archive)throw Error('贴纸宝箱合约与部署清单不符');
 if(cases)await migrateStickerCases(legacyStickers,cases,remoteRpc?manifest.deploymentBlock??0:0);
 const stickers=cases??legacyStickers;
 if(stickers&&await stickers.archive()!==meta.Archive)throw Error('贴纸合约绑定了不同的赛车账本');
 if(paints&&await paints.archive()!==meta.Archive)throw Error('车漆合约绑定了不同的赛车账本');
 let supportsCases=false;
 if(fullAssembly){
  try{await arc.rewardCases();supportsCases=true;}
  catch(error){if(error.code!=='CALL_EXCEPTION'||error.data!=='0x')throw error;}
 }
 if(!remoteRpc&&fullAssembly&&poolCount<15&&process.env.RAINPORT_UPGRADE_CASES==='1'){
  const rewards=meta.RewardCases?await deploy('RewardCases',[]):null;
  await installLocalCaseUpgrade({node,chainId,dir,provider,arc,paints,cases,rewards,poolCount,artifacts,immutables:artifacts.immutables});
  poolCount=Number(await arc.coursePoolCount());
  supportsCases=true;
 }
 const rewards=supportsCases&&(!remoteRpc||meta.RewardCases)?await deploy('RewardCases',[meta.Archive,meta.PaintShop,meta.StickerCases]):null;
 if(rewards){
  if(!remoteRpc&&await arc.rewardCases()===ethers.ZeroAddress)await signed('裁判',arc,'bindRewardCases',[rewards.target]);
  if(await arc.rewardCases()!==rewards.target||await rewards.archive()!==arc.target||
    await rewards.paints()!==paints.target||await rewards.stickers()!==cases.target)throw Error('宝箱合约绑定与当前账本不符');
 }
 if(remoteRpc){
  wallets['裁判']=await arc.referee();wallets['手续费']=await arc.treasury();
  if((await arc.credits())!==meta.Credits)throw Error('部署清单的 CR 地址与市场合约不符');
  if(signers['裁判']&&signers['裁判'].address!==wallets['裁判'])throw Error('裁判地址与已部署合约不符');
  const binding=chainId+'/'+meta.Archive+'/'+meta.Credits;
  const previous=read('evm-binding.json',null);
  if(previous!==binding&&(previous!==null||fs.existsSync(path.join(dir,'contracts.json'))||fs.existsSync(path.join(dir,'records.json'))))throw Error('该存档属于其他部署，请更换 RAINPORT_DATA');
  if(previous===null)write('evm-binding.json',binding);
 }
 const addressOf=w=>w==='访客'?ethers.ZeroAddress:Object.hasOwn(wallets,w)?wallets[w]:ethers.getAddress(w);
 const framePools=poolCount>=6;
 const courseIds=contractCourses.slice(0,poolCount);
 let stickerCaseRate=0;
 if(cases){
  try{stickerCaseRate=100/Number(await cases.CASE_DENOMINATOR());}
  catch(e){if(e.code!=='CALL_EXCEPTION'||e.data!=='0x')throw e;stickerCaseRate=50;}
 }
 write('chain-courses.json',courseIds);
 const expiry=()=>Math.floor(Date.now()/1000)+29*86400;
 const op=(w,fn,args,cb,ov)=>signed(w,arc,fn,args,cb,ov);
 const demoAsks=[[1,14,58],[1,15,65],[2,18,148],[1,16,115],[2,17,38],[3,10,500]];
 if(!remoteRpc&&!read('seeded.json',false)){
   const seeds=[['A',0,0],['A',1,0],['A',3,0],['A',5,0],['B',0,0],['B',2,0],['A',4,0],['B',6,0],['B',3,0],['港务车队',0,0],['港务车队',2,1],['港务车队',4,2],['港务车队',6,1],['港务车队',4,0],['港务车队',4,0],['港务车队',2,1],['港务车队',5,0],['港务车队',4,2],['A',6,1],['C',4,0],['港务车队',3,0]];
   const installations=[['A',1,[2,7,4]],['B',5,[6,9,8]],['港务车队',10,[11,12,13]]];
   if(fullAssembly){
    for(const [owner,,parts] of installations)for(const model of owner==='B'?[8,10,12]:[7,9,11]){
     seeds.push([owner,model,0]);parts.push(seeds.length);
    }
    for(const model of [7,8,9,10,11,12])seeds.push(['港务车队',model,0]);
   }
   for(let i=Number(await arc.tokenCount());i<seeds.length;i++){const [w,m,e]=seeds[i];await op('裁判','seed',[wallets[w],m,e])}
   for(const w of ['A','B','C','港务车队'])if(await credits.allowance(wallets[w],meta.Archive)===0n)await signed(w,credits,'approve',[meta.Archive,1000000n]);
   for(const [w,c,ps] of installations)for(let i=0;i<ps.length;i++)if(Number((await arc.asset(c)).parts[i])!==ps[i])await op(w,'fit',[c,i,ps[i]]);
   if(!await arc.genesisClosed())await op('裁判','seal',[]);
   if(seedMarket){
    for(const [k,t,p] of demoAsks.slice(0,5))if(!(await arc.asset(t)).lockId)await op('港务车队','list',[k,t,p,expiry()]);
    if(!journal.some(j=>j.fn==='bid'&&j.w==='C'&&j.ok))await op('C','bid',[16,46,expiry()]);
    if(seedMarket===true&&!Number((await arc.asset(10)).lockId))await op('港务车队','list',[3,10,500,expiry()]);
   }
   write('seeded.json',true);
 }
 const genesis=await provider.getBlock(0);
 const checkpointHeight=Number(await provider.send('eth_blockNumber',[]));
 const checkpointNumber=remoteRpc?Math.max(0,checkpointHeight-12):checkpointHeight;
 const checkpoint=await provider.getBlock(checkpointNumber);
 if(!genesis?.hash||!checkpoint?.hash)throw Error('无法确认节点区块，请检查 RPC');
 const stickerCasePool=poolCount>=15&&!!rewards;
 const network={framePools,fullAssembly,paintCasePool:poolCount>=12&&!!rewards,stickerCasePool,
  stickerCaseRate:stickerCasePool?0:stickerCaseRate,legacyStickerCaseRate:stickerCaseRate,chainId,external:remoteRpc,refereeAvailable:Boolean(signers['裁判']),genesisHash:genesis.hash,
  checkpoint:{number:checkpointNumber,hash:checkpoint.hash},
  localRpcUrl:!remoteRpc&&listen?'http://127.0.0.1:'+node.address().port:null,
  codespace:Boolean(codespaceOrigin)};
 async function asset(id){
  const [a,owner,busy]=await Promise.all([arc.asset(id),arc.ownerOf(id),arc.busyUntil(id)]);
  const origin=a.origin===ethers.ZeroHash?null:a.origin;
  const caseDriver=origin&&rewards?await arc.caseOriginDriver(id):ethers.ZeroAddress;
  const originCourseId=origin?contractCourses[(Number((await arc.race(origin,caseDriver===ethers.ZeroAddress?a.first:caseDriver)).pool)-1)%3]:undefined;
  const [paint,sticker]=a.model===0n?await Promise.all([paints?.chassisPaint(id)??0,stickers?.chassisSticker(id)??0]):[0,0];
  return {id,owner,model:Number(a.model),edition:Number(a.edition),mount:Number(a.mount),lock:Number(a.lockId),parts:a.parts.map(Number),origin,originCourseId,first:a.first,originRank:Number(a.originRank),busy:Number(busy),key:Number(a.model)*4+Number(a.edition),paint:Number(paint),sticker:Number(sticker),
   ...(a.model===0n&&caseDriver!==ethers.ZeroAddress?{fixedType:'prototype'}:{})};
 }
 async function order(id){const o=await arc.order(id);return {id,kind:Number(o.kind),status:Number(o.status),maker:o.maker,buyer:o.buyer,key:Number(o.key),price:Number(o.price),paid:Number(o.paid),expires:Number(o.expiry),when:Number(o.soldAt),linked:Number(o.linked),ids:o.ids.map(Number).filter(Boolean)}}
 const marketEvents=['Transfer','Opened','Filled','Closed','Fitted'];
 async function events(filter,head,contract=arc){
  const result=[];
  for(let start=fromBlock;start<=head;start+=1000)result.push(...await contract.queryFilter(filter,start,Math.min(head,start+999)));
  return result;
 }
 const topics=[marketEvents.map(name=>arc.interface.getEvent(name).topicHash)];
 let indexedBlock=fromBlock-1,indexedHash=null,indexedLogs=[];
 async function readEvents(from,to){
  const batch=[];
  for(let start=from;start<=to;start+=1000){
   const logs=await provider.getLogs({address:meta.Archive,topics,fromBlock:start,toBlock:Math.min(to,start+999)});
   for(const log of logs){const event=arc.interface.parseLog(log);batch.push({name:event.name,args:event.args,blockNumber:log.blockNumber,transactionHash:log.transactionHash})}
  }
  return batch;
 }
 async function marketLogs(head){
  if(!remoteRpc)return readEvents(fromBlock,head);
  if(indexedHash&&(indexedBlock>head||(await provider.getBlock(indexedBlock))?.hash!==indexedHash)){
   indexedBlock=fromBlock-1;indexedHash=null;indexedLogs=[];
  }
  // Only cache blocks behind the live tip. Recheck the cached block hash before reusing it.
  const stable=head-12;
  if(stable>indexedBlock){
   const anchor=await provider.getBlock(stable);
   if(!anchor)throw Error('市场区块暂不可读');
   const logs=await readEvents(indexedBlock+1,stable);
   indexedLogs.push(...logs);indexedBlock=stable;indexedHash=anchor.hash;
  }
  return indexedLogs.concat(await readEvents(indexedBlock+1,head));
 }
 async function readNumbered(count,get){
  const values=[];
  for(let first=1;first<=count;first+=24){
   const size=Math.min(24,count-first+1);
   values.push(...await Promise.all(Array.from({length:size},(_,i)=>get(first+i))));
  }
  return values;
 }
 async function snapshot(w){
   const n=Number(await arc.tokenCount()),j=Number(await arc.orderCount());
   const [orders,assets]=await Promise.all([readNumbered(j,order),readNumbered(n,asset)]);
   const block=Number(await provider.send('eth_blockNumber',[]));
   const logs=await marketLogs(block);
   const transfers=logs.filter(e=>e.name==='Transfer').map(ev=>({id:Number(ev.args[2]),from:ev.args[0],to:ev.args[1],hash:ev.transactionHash,block:ev.blockNumber}));
   const history=new Map(journal.map(tx=>[tx.h,tx]));
   const account=addressOf(w);
   const owners=new Map();
   function attachReceipt(o,hash){if(o){o.hashes??=[];if(!o.hashes.includes(hash))o.hashes.push(hash)}}
   for(const e of logs){
    const name=e.name;
    if(name==='Transfer'){owners.set(Number(e.args[2]),e.args[1]);continue}
    if(name==='Fitted'){
     if(owners.get(Number(e.args[0]))===account&&!history.has(e.transactionHash))history.set(e.transactionHash,{fn:'装配',w,h:e.transactionHash,b:e.blockNumber,ok:true});
     continue;
    }
    const o=orders[Number(e.args[0])-1];
    const authored=history.get(e.transactionHash);
    if(o&&name==='Opened'&&authored?.args){
     const [kindOrKey,tokenOrPrice,price]=authored.args;
     o.demo=authored.w==='港务车队'&&authored.fn==='list'&&demoAsks.some(([k,t,p])=>k===Number(kindOrKey)&&t===Number(tokenOrPrice)&&p===Number(price))||
      authored.w==='C'&&authored.fn==='bid'&&Number(kindOrKey)===16&&Number(tokenOrPrice)===46;
    }
    attachReceipt(o,e.transactionHash);
    if(name==='Filled'&&o?.linked)attachReceipt(orders[o.linked-1],e.transactionHash);
    if(account!==ethers.ZeroAddress&&!history.has(e.transactionHash)){
     const relevant=o&&(o.maker===account||o.buyer===account);
     if(relevant)history.set(e.transactionHash,{fn:{Opened:'挂牌或求购',Filled:'成交',Closed:'订单关闭'}[name],w,h:e.transactionHash,b:e.blockNumber,ok:true});
    }
   }
   const height=remoteRpc?Math.max(0,block-12):block;
   const [balance,allowance,randomSource,tip,latest,palette,loanerPaint,stickerCollection,loanerSticker,stickerCases]=await Promise.all([credits.balanceOf(account),credits.allowance(account,meta.Archive),arc.source(),provider.getBlock(height),height===block?null:provider.getBlock(block),paints?.palette(account)??0,paints?.loanerPaint(account)??0,stickers?.collection(account)??0,stickers?.loanerSticker(account)??0,readStickerCases(cases,account)]);
   if(!tip?.hash)throw Error('节点区块暂不可读');
   const supplies=rewards?await readNumbered(Number(await rewards.count()),async id=>{
    const [v,owner]=await rewards.supply(id);
    const assembly=v.kind===3n&&v.result?Array.from(await rewards.assemblyOf(id),Number):undefined;
    return {id,kind:Number(v.kind),color:Number(v.color),raceId:v.raceId,driver:v.driver,owner,price:Number(v.price),expiry:Number(v.expiry),result:Number(v.result),assembly};
   }):[];
   const openedFinishes=rewards?Number(await rewards.openedFinishes(account)):0;
   const claimedFinishes=openedFinishes?(await events(rewards.filters.FinishOpened(null,account),block,rewards)).map(event=>event.args.raceId):[];
   const legacyCases=rewards?stickerCases.filter(box=>box.design||!supplies.some(s=>s.kind===2&&s.raceId===box.raceId&&s.driver===account)):stickerCases;
   return {balance:Number(balance),allowance:allowance.toString(),palette:Number(palette),loanerPaint:Number(loanerPaint),stickerCollection:Number(stickerCollection),loanerSticker:Number(loanerSticker),stickerCases:legacyCases,supplies,openedFinishes,claimedFinishes,randomSource,assets,orders,block,marketTime:Math.max((latest??tip).timestamp,Math.floor(Date.now()/1000)),transfers,history:Array.from(history.values()).sort((a,b)=>b.b-a.b),
    network:{...network,checkpoint:{number:height,hash:tip.hash}}};
 }
 async function receipt(hash){if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('哈希无效');const rc=await provider.send('eth_getTransactionReceipt',[hash]);if(!rc)throw Error('回执尚未生成');return rc}
 return {node,provider,arc,credits,paints,stickers,cases,legacyStickers,settleCase:(id,driver)=>signed('裁判',cases,'settleCase',[id,driver]),awardSticker:(id,driver)=>signed('裁判',stickers,'awardSticker',[id,driver]),awardPaint:(id,driver)=>signed('裁判',paints,'awardPaint',[id,driver]),op,asset,order,race:(id,w)=>arc.race(id,w),events,snapshot,receipt,wallets,addressOf,signers,meta,journal,expiry,courseIds,
  rewards,boxedRace:(id,driver)=>rewards?arc.boxedFinish(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[id,driver]))):false,
  network,async stop(){if(remoteRpc)provider.destroy();else if(listen)await node.close();else await node.provider.disconnect()}};
}
export async function launch({listen=true,showcase=false,seedMarket=false,allowLocalRestart=false}={}){
 const runtime=listen?runtimeIdentity(root,dir):null;
 const ledger=await evmLedger(listen,seedMarket);
 const {wallets,op,asset,order,race,meta,expiry,journal=[]}=ledger;
 const evidenceContract=new ethers.Contract(meta.Archive,evidenceABI(ledger.network.fullAssembly),ledger.provider);
 let supportsRules;
 const addressOf=ledger.addressOf;
 const sessions=raceSessions(ledger.network.chainId,meta.Archive);
 const runs=read('runs.json',{}),records=read('records.json',[]);
 const saveRuns=()=>write('runs.json',runs);
 let lane=Promise.resolve();
 const atomic=fn=>{const result=lane.then(fn);lane=result.catch(()=>{});return result};
 const publicOrigin=remoteRpc&&process.env.RAINPORT_PUBLIC_ORIGIN ? new URL(process.env.RAINPORT_PUBLIC_ORIGIN) : null;
 if(publicOrigin&&publicOrigin.protocol!=='https:')throw Error('联机入口需要 HTTPS');
 const raceRegistry=multiplayerLedger(ledger,dir,records,write);
 let multi;
 if(listen){
  try{await ledger.arc.multiplayerManifest(ethers.ZeroHash);}
  catch(error){
   await ledger.stop();
   if(error.code==='CALL_EXCEPTION')throw Error('当前链使用旧合约，请启动独立的以太坊多人存档或部署新合约');
   throw error;
  }
  let gridCapacity;
  try{gridCapacity=Number(await ledger.arc.multiplayerCapacity());}
  catch(error){if(error.code!=='CALL_EXCEPTION'||error.data!=='0x')throw error;}
  multi=await createEthereumMultiplayer({dir,courseIds:ledger.courseIds,gridCapacity,fullAssembly:ledger.network.fullAssembly,asset,loanerSticker:ledger.stickers?(driver=>ledger.stickers.loanerSticker(driver)):undefined,loanerPaint:ledger.paints?(driver=>ledger.paints.loanerPaint(driver)):undefined,
    open:manifest=>atomic(()=>raceRegistry.open(manifest)),settle:proof=>atomic(()=>raceRegistry.settle(proof))});
 }
 async function start(w,car,stream=false,carType='gt',courseId){
  if(courseId!==undefined&&!ledger.courseIds.includes(courseId))throw Error('此节点尚未部署所选赛道的奖池');
  const old=runs[w];if(old&&!records.some(v=>v.id===old.id)&&Date.now()-old.ms<240000){
   if(courseId!==undefined&&courseId!==(old.courseId??'rainport'))throw Error('请先结束当前比赛，再选择其他赛道');
   if(stream&&!old.controlStream){sample(old,Date.now());enableControls(old);saveRuns()}
   return framed(old);
  }
  if(!validCarType(carType))throw Error('车型无效');
  if(car)carType=(await asset(car)).fixedType??carType;
  courseId??='rainport';
  if(old&&!records.some(v=>v.id===old.id)){
   const previous=await race(old.id,addressOf(w)),stage=Number(previous.stage);
   if(stage===2||stage===3||stage===1&&old.done&&Date.now()/1000<Number(previous.startTime)+298){
    const settled=await finish(w,old.id);
    if(settled.pendingRandomness)throw Error('上一场的奖励正在等待随机数，请稍后查看结算');
   }else if(stage===1)await op('裁判','abandon',[old.id,addressOf(w)]);
  }
  const id=ethers.hexlify(crypto.randomBytes(32)),pool=racePoolVersion(courseId,ledger.network);
  const driverAddress=addressOf(w);
  supportsRules??=await readRaceRules(evidenceContract,id,driverAddress)!==null;
  let rules;
  if(supportsRules){
   const verifier=await compiledRules(ledger.network.fullAssembly?CURRENT_PHYSICS_VERSION:9);
   saveContent(dir,verifier.source,'.mjs');
   rules=newRules(carType,courseId,verifier.hash,ledger.network.fullAssembly?CURRENT_PHYSICS_VERSION:9);
   await op('裁判','startVerified',[id,driverAddress,car,pool,digest(rules)]);
  }else if(pool===1)await op('裁判','start',[id,driverAddress,car]);
  else await op('裁判','startCourse',[id,driverAddress,car,pool]);
  const g=await race(id,driverAddress),cfg=g.config.map(Number);
  if(Number(g.pool)!==pool)throw Error('链上赛道奖池与发车选择不一致');
  const hardware=car?await Promise.all(cfg.map(asset)):[];
  const spec=car?hardware.slice(1).map(p=>p.model):raceHardware(ledger.network.fullAssembly),grades=car?hardware.map(p=>p.edition):cfg.map(()=>0);
  const r=newRun(Date.now()+3000,id,w,cfg,spec,ledger.network.fullAssembly?CURRENT_PHYSICS_VERSION:9,carType,courseId,grades);
  if(rules)r.rules=rules;
  if(stream)enableControls(r);runs[w]=r;saveRuns();return framed(r);
 }
 const framed=r=>raceFrame(r);
 function drive(w,id,keys,changes){
  const r=runs[w];if(!r||r.id!==id)throw Error('赛事编号无效');
  const now=Date.now(),stream=r.controlStream&&Array.isArray(changes);
  if(stream){receiveControls(r,changes,now);advanceRun(r,now)}
  else input(r,keys,now);
  if(r.done||!r.lastSave||now-r.lastSave>1000){r.lastSave=now;saveRuns()}
  return raceFrame(r,stream);
 }
 const pendingFinishes=new Map();
 function finish(w,id){
  const key=w+'/'+id;
  if(!pendingFinishes.has(key)){
   const work=settleRace(w,id).finally(()=>pendingFinishes.delete(key));
   pendingFinishes.set(key,work);
  }
  return pendingFinishes.get(key);
 }
 async function settleRace(w,id){
  const prior=records.find(a=>a.id===id&&a.driver===w);if(prior)return prior;
  const r=runs[w];if(!r||r.id!==id)throw Error('赛事编号无效');advanceRun(r,Date.now());if(!r.done)throw Error('尚未完赛');saveRuns();
  const driverAddress=addressOf(w);
  let g=await race(id,driverAddress);
  let summary;
  if(Number(g.stage)===1){
   summary={id,driver:w,address:driverAddress,config:r.config,spec:r.spec,rank:rank(r),total:r.sectors[1],sectors:splitTimes(r),standings:standings(r),odds:Number(g.odds),pool:Number(g.pool)};
   const replay={config:r.config,inputs:r.inputs,trace:r.trace,physicsVersion:r.physicsVersion||1};
   if(r.physicsVersion>=8){summary.grades=r.grades;replay.grades=r.grades}
   if(r.physicsVersion>=5){summary.carType=r.carType;replay.carType=r.carType}
   if(r.physicsVersion>=7){
    if(contractCourses[(summary.pool-1)%3]!==r.courseId)throw Error('链上锁定赛道与驾驶记录不符');
    summary.courseId=r.courseId;replay.courseId=r.courseId;
   }
   if(r.rules){
    replay.rules=r.rules;
    if((await compiledRules()).hash!==r.rules.verifier||await readRaceRules(evidenceContract,id,driverAddress)!==digest(r.rules))throw Error('无法使用发车时锁定的规则结算');
    runInputs(summary,replay);
   }
   if(evidenceContract)archiveResult(dir,summary,replay);
   write(id+'.json',{summary,replay});
   await op('裁判','confirm',[id,driverAddress,summary.rank,Math.round(summary.total*1000),digest(summary),digest(replay)],undefined,{gasLimit:500000n});
  }else{
   // A previously confirmed result may use an older replay format. Resume the
   // settlement using exactly the bytes the referee already signed.
   const saved=evidenceContract?checkedFiles(dir,id,g,read):read(id+'.json',null);
   if(!saved||digest(saved.summary)!==g.summary||digest(saved.replay)!==g.replay)throw Error('已签署赛事的回放文件缺失或摘要不符');
   summary=saved.summary;
  }
  if(Number(g.stage)!==3){
   let random;
   if(ledger.arc&&r.rules)random=await ledger.arc.rewardRandomness(id,driverAddress);
   if(!random||random.requestId===0n||random.ready)await op('裁判','draw',[id,driverAddress]);
   g=await race(id,driverAddress);
   if(Number(g.stage)!==3){
    random=await ledger.arc.rewardRandomness(id,driverAddress);
    r.pendingRandomness=true;r.requestId=String(random.requestId);r.randomSource=g.rng;saveRuns();
    return {...summary,pendingRandomness:true,requestId:String(random.requestId),randomSource:g.rng};
   }
  }
  const tx=g.tx??journal.filter(j=>j.args[0]===id).map(j=>j.h);
  if(evidenceContract&&(r.pendingRandomness||!journal.some(j=>j.fn==='draw'&&j.args[0]===id&&j.ok))){
    const head=Number(await ledger.provider.send('eth_blockNumber',[]));
    const events=await ledger.events(ledger.arc.filters.Reward(id,driverAddress),head);
    const hash=events.at(-1)?.transactionHash;
    if(hash&&!tx.includes(hash))tx.push(hash);
  }
  const record={...summary,boxedFinish:await ledger.boxedRace(id,driverAddress),prize:Number(g.prize),summaryHash:g.summary,replayHash:g.replay,configHash:g.configHash,tx};records.push(record);write('records.json',records);return record;
 }
 async function replay(id,address,includeTraffic=false){if(!/^0x[0-9a-f]{64}$/.test(id))throw Error('赛事编号无效');
  if(address&&!ethers.isAddress(address))throw Error('车手地址无效');
  const record=records.find(r=>r.id===id&&(!address||r.address===ethers.getAddress(address)));
  const driver=address?ethers.getAddress(address):record?.address??read(id+'.json',null)?.summary?.address;
  if(!driver)throw Error('回放文件不存在');
  const g=await race(id,driver);
  const v=evidenceContract?checkedFiles(dir,id,g,read):read(id+'.json',null);
  if(!v)throw Error('回放文件不存在');
  const cfg=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256['+g.config.length+']','uint16','uint16'],[v.summary.config,v.summary.odds,v.summary.pool]));
  if(v.replay.physicsVersion>=7&&(v.summary.courseId!==contractCourses[(Number(g.pool)-1)%3]||v.replay.courseId!==v.summary.courseId))throw Error('回放赛道与链上奖池不符');
  if(digest(v.summary)!==g.summary||digest(v.replay)!==g.replay||cfg!==g.configHash)throw Error('回放、配置或成绩摘要与链上不符');
  if(includeTraffic&&v.replay.rules?.format==='rainport-multiplayer-v1')return {...v.replay,traffic:replayTraffic(v.replay,driver)};
  return v.replay;
 }
 async function state(w){
   const data=await ledger.snapshot(w);
  const active=runs[w]&&!records.some(v=>v.id===runs[w].id)&&(runs[w].pendingRandomness||Date.now()-runs[w].ms<240000)?framed(runs[w]):null;
   return {...data,wallet:w,address:addressOf(w),wallets,records,contracts:meta,courseIds:ledger.courseIds,network:data.network??ledger.network,active,
    runtimeRevision:runtime?.revision};
 }
 const jobs=new Map();
 async function api(route,b,token='',origin='http://127.0.0.1:'+port){
  const personal=sessions&&typeof b.wallet==='string'&&ethers.isAddress(b.wallet);
  const w=personal?ethers.getAddress(b.wallet):remoteRpc&&route==='state'&&['A','B','C'].includes(b.wallet)?'访客':b.wallet;
  const guest=sessions&&w==='访客';
  if(!personal&&!guest&&(remoteRpc||!['A','B','C'].includes(w)))throw Error('请选择当前网络的钱包');
  if(personal&&w===ethers.ZeroAddress)throw Error('无效的钱包地址');
  if(personal&&route==='walletChallenge')return sessions.challenge(w,origin);
  if(personal&&route==='walletLogin')return sessions.login(w,origin,b.nonce,b.signature);
  if(route.startsWith('multi/')){
   if(!personal)throw Error('请连接 MetaMask 后加入房间');
   if(!multi||!ledger.network.refereeAvailable)throw Error('联机赛事裁判暂未就绪');
   sessions.require(w,origin,token);
   return multi.api(route.slice(6),w,b);
  }
  if((personal||guest)&&route==='tx')throw Error('请在个人钱包中签名并直接向链上提交交易');
  if(guest&&!['state','replay','receipt'].includes(route))throw Error('请先连接个人钱包');
  if(personal&&['start','drive','abandon','finish'].includes(route)){
   sessions.require(w,origin,token);
   if(!ledger.network.refereeAvailable)throw Error('此服务暂未配置赛事裁判');
  }
  if(route==='state')return atomic(()=>state(w));
  if(route==='start')return atomic(()=>start(w,Number(b.car),b.controlStream===true,b.carType,b.courseId));
  if(route==='drive')return drive(w,b.id,b.keys,b.changes);
  if(route==='finish')return atomic(()=>finish(w,b.id));
  if(route==='replay')return replay(b.id,b.address,b.includeTraffic===true);
  if(route==='abandon')return atomic(async()=>{
   const r=runs[w];
   if(r&&r.id===b.id){
    const stage=Number((await race(r.id,addressOf(w))).stage);
    if(stage===1){await op('裁判','abandon',[r.id,addressOf(w)]);delete runs[w];saveRuns()}
   }
   return {};
  });
  if(route==='receipt')return ledger.receipt(b.hash);
  if(route==='tx'){
    if(!new Set(['fit','list','bid','buy','close']).has(b.fn)||!Array.isArray(b.args)||b.args.some(x=>!Number.isSafeInteger(x)||x<0))throw Error('交易参数无效');
    const id=crypto.randomUUID(),job={status:'等待签名'};jobs.set(id,job);
    atomic(async()=>{
     try{
      if(b.fn==='fit'&&b.expectedSlot!==undefined){
       const car=await asset(b.args[0]);
       if(Number(car.parts[b.args[1]])!==b.expectedSlot)throw Error('槽内配件已更换，请核对最新配置后重新装配');
      }
      const rc=await op(w,b.fn,b.args,h=>{job.status='已提交';job.hash=h});
      job.status='已确认';job.block=rc.blockNumber;
     }catch(e){
      job.status=e.pendingTransactionId?'待核对':'失败';
      job.error=clean(e);
      if(e.receipt?.blockNumber)job.block=e.receipt.blockNumber;
     }
    });return {id};
  }
  if(route==='job'){const j=jobs.get(b.id);if(!j)throw Error('交易任务不存在');return j}throw Error('未知请求');
 }
 let httpd,timer,steward,restartToken,stopping;
 const settling=new Set();
 if(listen){
  httpd=http.createServer(async(req,res)=>{try{
   res.setHeader('X-Rainport-Ledger',ledgerName);
   res.setHeader('X-Rainport-Mode','ethereum-multiplayer');
   const host=req.headers.host||'';
   const local=/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
   const browserOrigin=req.headers.origin&&new URL(req.headers.origin);
   // The Codespaces proxy can forward the original Host or rewrite it to loopback.
   const classroom=Boolean(codespaceOrigin&&(host===codespaceOrigin.host||(local&&browserOrigin?.origin===codespaceOrigin.origin)));
   if(!local&&!classroom&&host!==publicOrigin?.host)throw Error('未配置此联机地址');
   if(browserOrigin&&(classroom?browserOrigin.origin!==codespaceOrigin.origin:browserOrigin.host!==host))throw Error('仅接受同源操作');
   if(req.url==='/api/runtime'&&req.method==='GET'){
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'application/json'});
    res.end(JSON.stringify({...runtime,restartable:!!restartToken,chainId:ledger.network.chainId,
     localRpcUrl:ledger.network.localRpcUrl,fullAssembly:ledger.network.fullAssembly}));return;
   }
   if(stopping){res.writeHead(503,{Connection:'close'}).end();return;}
   if(req.url==='/api/runtime/restart'&&req.method==='POST'){
    if(!local||req.headers.origin||!restartToken||req.headers.authorization!=='Bearer '+restartToken){res.writeHead(403).end();return;}
    if(multi?.raceInProgress()||settling.size||Object.values(runs).some(r=>!r.done&&Date.now()-r.ms<240000)){
     res.writeHead(409).end();return;
    }
    res.writeHead(202,{Connection:'close'}).end();
    stop().catch(error=>{console.error('关闭旧服务失败',clean(error));process.exitCode=1});return;
   }
   if(req.method==='GET'){
    if(req.url.startsWith('/proof/')){
     await serveProof(req,res,{ledger,dir,records,runs,read});return;
    }
    if(req.url.split('?',1)[0]==='/practice.html'){
     res.writeHead(302,{Location:'/', 'Cache-Control':'no-store'});res.end();return;
    }
    const files={'/':['index.html','text/html'],'/client.mjs':['client.mjs','text/javascript'],'/physics.mjs':['physics.mjs','text/javascript'],'/art.mjs':['art.mjs','text/javascript'],'/style.css':['style.css','text/css']};
    files['/racer-profiles.mjs']=['racer-profiles.mjs','text/javascript'];
    files['/course-racer-profiles.mjs']=['course-racer-profiles.mjs','text/javascript'];
    files['/courses.mjs']=['courses.mjs','text/javascript'];
    files['/car-types.mjs']=['car-types.mjs','text/javascript'];
    files['/assembly.mjs']=['assembly.mjs','text/javascript'];
    files['/part-styles.mjs']=['part-styles.mjs','text/javascript'];
    files['/rainport-cover.webp']=['rainport-cover.webp','image/webp'];
    files['/quarry-cover.webp']=['quarry-cover.webp','image/webp'];
    files['/alpine-cover.webp']=['alpine-cover.webp','image/webp'];
    files['/gt27-studio.jpg']=['gt27-studio.jpg','image/jpeg'];
    files['/gt27-workshop.jpg']=['gt27-workshop.jpg','image/jpeg'];
    const selected=Object.hasOwn(files,req.url)?files[req.url]:null;
    if(selected){
     if(/\.(?:mjs|html|css)$/.test(selected[0]))res.setHeader('Cache-Control','no-store');
     res.setHeader('Content-Type',selected[1]+'; charset=utf-8');res.end(fs.readFileSync(path.join(root,selected[0])));return;
    }
   }
   if(req.method!=='POST'||!req.url.startsWith('/api/')||!(req.headers['content-type']||'').startsWith('application/json')){res.writeHead(404);res.end();return}
   const route=req.url.slice(5);
   if(!['state','walletChallenge','walletLogin','replay','receipt'].includes(route)&&!route.startsWith('multi/')){
    res.writeHead(404);res.end();return;
   }
   let body='';for await(const buf of req){body+=buf;if(body.length>16384)throw Error('请求过长')}
   const data=JSON.parse(body);
   const bearer=(req.headers.authorization||'').replace(/^Bearer /,'');
   const origin=(classroom?codespaceOrigin.origin:publicOrigin?.origin)||'http://'+host;
   if(data.wallet!=='访客'&&!ethers.isAddress(data.wallet))throw Error('请连接 MetaMask 钱包');
   const answer=await api(route,data,bearer,origin);
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.end(JSON.stringify(answer));
  }catch(e){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:clean(e)}))}});
  try{
   await new Promise((resolve,reject)=>{
    httpd.once('error',reject);
    httpd.listen(port,'127.0.0.1',()=>{httpd.removeListener('error',reject);resolve()});
   });
   if(allowLocalRestart&&!remoteRpc&&!codespaceOrigin)restartToken=createRestartToken(dir);
  }catch(error){await stop();throw error;}
  console.log('雨港已开放 http://127.0.0.1:'+httpd.address().port);
 }
 if(listen&&ledger.network.refereeAvailable){
  const retryAfter=new Map();
  steward=setInterval(()=>{for(const [w,r] of Object.entries(runs)){
   if(w==='港务车队'||!r||settling.has(w)||Date.now()<(retryAfter.get(w)||0)||records.some(x=>x.id===r.id))continue;
   advanceRun(r,Date.now());if(!r.done&&r.t<239.95)continue;
   settling.add(w);atomic(async()=>{
    if(runs[w]?.id!==r.id)return;
    if(r.done){const result=await finish(w,r.id);if(result.pendingRandomness)retryAfter.set(w,Date.now()+10000);else retryAfter.delete(w);return}
    if(Number((await race(r.id,addressOf(w))).stage)===1)await op('裁判','abandon',[r.id,addressOf(w)]);
    delete runs[w];saveRuns();
   }).catch(e=>{retryAfter.set(w,Date.now()+10000);console.error('赛务',clean(e))}).finally(()=>settling.delete(w));
  }},350);
 }
 if(showcase&&!remoteRpc&&!read('showcase.json',false)){
  const w='港务车队';let working=false;
  timer=setInterval(async()=>{if(working)return;working=true;try{
   let rec=records.find(x=>x.driver===w);
   if(!rec){const r=runs[w];if(!r||Date.now()-r.ms>240000){await atomic(()=>start(w,10));return}
    drive(w,r.id,botPilot(r));if(!r.done)return;rec=await atomic(()=>finish(w,r.id))}
   await atomic(async()=>{const car=await asset(10);if(!car.lock){if(car.parts[1]!==21)await op(w,'fit',[10,1,21]);await op(w,'list',[3,10,500,expiry()])}
    write('showcase.json',true);clearInterval(timer)});
  }catch(e){console.error('展车实录',clean(e))}finally{working=false}},180);
 }
 function stop(){
  return stopping??=(async()=>{
   multi?.stop();clearInterval(timer);clearInterval(steward);
   try{await lane;await ledger.stop();}
   finally{if(httpd?.listening)await new Promise(done=>httpd.close(done));}
  })();
 }
 return {...ledger,state,start,finish,drive,replay,runs,records,api,stop};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))launch().catch(e=>{console.error(e);process.exitCode=1});

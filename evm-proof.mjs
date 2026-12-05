import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {ethers} from 'ethers';
import {build} from 'esbuild';
import {runInputs} from './evm-rules.mjs';
import {CURRENT_PHYSICS_VERSION,drop,PAINT_CASE_MODEL,STICKER_CASE_MODEL} from './physics.mjs';
import {courseById} from './courses.mjs';
import {multiplayerReport} from './evm-multi-proof.mjs';
import {raceHardware} from './assembly.mjs';

export const digestJSON=value=>ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(value)));
export const evidenceABI=(full=false)=>[
  'function race(bytes32,address) view returns(tuple(uint8 stage,uint8 rank,uint16 odds,uint16 pool,uint totalMs,uint prize,uint startTime,uint256[4] config,bytes32 configHash,bytes32 summary,bytes32 replay,address rng))',
  'function raceRules(bytes32) view returns(bytes32)',
  'function paintCasePrize(bytes32) view returns(bool)',
  'function stickerCasePrize(bytes32) view returns(bool)',
  'function multiplayerManifest(bytes32) view returns(bytes32)',
  'function rewardRandomness(bytes32,address) view returns(address sourceAddress,uint256 requestId,bool ready,uint256 word)',
  'function asset(uint256) view returns(tuple(uint8 model,uint8 edition,uint mount,uint lockId,uint256[3] parts,bytes32 origin,address first,uint8 originRank))',
].map(line=>full?line.replaceAll('uint256[4]','uint256[7]').replaceAll('uint256[3]','uint256[6]'):line);
export async function readRaceRules(contract,id,address){
  const key=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[id,address]));
  try {return await contract.raceRules(key);}
  catch(e){if(e.code==='CALL_EXCEPTION'&&e.data==='0x') return null;throw e;}
}
let compiled;
export function compiledRules(version=CURRENT_PHYSICS_VERSION){
  if(version===9){
    const source=fs.readFileSync(new URL('./legacy-solo-v9.mjs',import.meta.url));
    return Promise.resolve({source,hash:ethers.keccak256(source)});
  }
  if(!compiled) compiled=build({entryPoints:[fileURLToPath(new URL('./evm-rules.mjs',import.meta.url))],
    bundle:true,write:false,format:'esm',target:'es2020',charset:'utf8',minify:true,legalComments:'none'})
    .then(result=>{const source=Buffer.from(result.outputFiles[0].contents);return {source,hash:ethers.keccak256(source)};})
    .catch(error=>{compiled=null;throw error;});
  return compiled;
}
export function newRules(carType,courseId,hash,physicsVersion=CURRENT_PHYSICS_VERSION){
  return {format:'rainport-solo-v1',physicsVersion,carType,courseId,verifier:hash};
}
const hashPattern=/^0x[0-9a-f]{64}$/;
function locations(dir){return [...new Set([path.join(dir,'proof-archive'),process.env.RAINPORT_PROOF_BACKUP].filter(Boolean).map(v=>path.resolve(v)))];}
export function saveContent(dir,buffer,extension){
  const hash=ethers.keccak256(buffer);
  for(const location of locations(dir)){
    fs.mkdirSync(location,{recursive:true});
    const target=path.join(location,hash+extension);
    if(fs.existsSync(target)&&ethers.keccak256(fs.readFileSync(target))===hash)continue;
    const next=target+'.'+randomUUID()+'.next';
    try{fs.writeFileSync(next,buffer);fs.renameSync(next,target);}finally{fs.rmSync(next,{force:true});}
  }
  return hash;
}
export function loadContent(dir,hash,extension){
  if(!hashPattern.test(hash))throw Error('内容摘要无效');
  for(const location of locations(dir)){
    const file=path.join(location,hash+extension);
    if(fs.existsSync(file)){const bytes=fs.readFileSync(file);if(ethers.keccak256(bytes)===hash)return bytes;}
  }
  throw Error('本机和配置的备份目录均缺少通过摘要校验的文件 '+hash);
}
export function archiveResult(dir,summary,replay){
  saveContent(dir,Buffer.from(JSON.stringify(summary)),'.json');
  saveContent(dir,Buffer.from(JSON.stringify(replay)),'.json');
}
export function restoreResult(dir,grid){
  return {summary:JSON.parse(loadContent(dir,grid.summary,'.json')),replay:JSON.parse(loadContent(dir,grid.replay,'.json'))};
}

export async function verifyProof({archive,chainId,summary,replay},provider,trustedArchive,trustedChainId){
  const network=await provider.getNetwork();
  if(Number(network.chainId)!==Number(trustedChainId)||Number(chainId)!==Number(trustedChainId)||
     ethers.getAddress(archive)!==ethers.getAddress(trustedArchive))throw Error('核验网络或合约地址不匹配');
  const full=summary.config?.length===7;
  const contract=new ethers.Contract(trustedArchive,evidenceABI(full),provider);
  const g=await contract.race(summary.id,summary.address);
  if(![2,3].includes(Number(g.stage))||digestJSON(summary)!==g.summary||digestJSON(replay)!==g.replay)
    throw Error('赛事状态或链上成绩、回放摘要不符');
  const config=g.config.map(Number);
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const cfg=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256['+config.length+']','uint16','uint16'],[config,g.odds,g.pool]));
  if(!eq(config,summary.config)||!eq(config,replay.config)||cfg!==g.configHash||
     summary.odds!==Number(g.odds)||summary.pool!==Number(g.pool)||
     (replay.physicsVersion>=7&&((courseById(replay.courseId).poolVersion-1)%3!==(summary.pool-1)%3||replay.courseId!==summary.courseId)))
    throw Error('配置或奖池与发车记录不符');
  const spec=config[0]?await Promise.all(config.slice(1).map(async id=>Number((await contract.asset(id)).model))):raceHardware(full);
  if(!eq(spec,summary.spec))throw Error('驾驶参数与部件链上型号不一致');
  const commitment=await readRaceRules(contract,summary.id,summary.address);
  const locked=Boolean(commitment&&commitment!==ethers.ZeroHash);
  let result;
  if(replay.rules?.format==='rainport-multiplayer-v1'){
    const {manifest,logs,withdrawals}=replay.rules;
    if(manifest.id!==summary.id||!locked||digestJSON(manifest)!==commitment||
       commitment!==await contract.multiplayerManifest(summary.id))throw Error('联机发车清单与链上摘要不符');
    await Promise.all(manifest.players.map(async player=>{
      const mine=player.id===summary.address;
      const seat=mine?g:await contract.race(summary.id,player.id);
      if(!Number(seat.stage)||!eq(seat.config.map(Number),player.config)||seat.pool!==g.pool||seat.odds!==g.odds)
        throw Error('车手配置与该席位的链上发车记录不符');
      const models=mine?spec:!player.config[0]?raceHardware(full):
        await Promise.all(player.config.slice(1).map(async id=>Number((await contract.asset(id)).model)));
      if(manifest.physicsVersion>=8){
        const grades=player.config[0]?await Promise.all(player.config.map(async id=>Number((await contract.asset(id)).edition))):player.config.map(()=>0);
        if(!eq(grades,player.grades))throw Error('参赛品质与链上部件不符');
      }
      if(!eq(models,player.spec))throw Error('参赛车手的部件规格与链上型号不符');
    }));
    const snapshot=multiplayerReport(manifest,logs,withdrawals,summary.address);
    if(!eq(snapshot.replay,replay)||!eq(snapshot.sectors,summary.sectors)||!eq(snapshot.standings,summary.standings)||
       snapshot.totalMs!==Math.round(summary.total*1000)||snapshot.rank!==summary.rank)throw Error('联机回放与独立复算不一致');
    result={rank:snapshot.rank,totalMs:snapshot.totalMs,sectors:snapshot.sectors,inputCount:snapshot.inputCount};
  }else if(locked){
    if(replay.physicsVersion>=8){
      const grades=config[0]?await Promise.all(config.map(async id=>Number((await contract.asset(id)).edition))):config.map(()=>0);
      if(!eq(grades,replay.grades)||!eq(grades,summary.grades))throw Error('车架或部件品质未通过核对');
    }
    const rules=replay.rules;
    if(!rules||digestJSON(rules)!==commitment||rules.format!=='rainport-solo-v1'||
       rules.physicsVersion!==replay.physicsVersion||rules.carType!==replay.carType||rules.carType!==summary.carType||
       rules.courseId!==replay.courseId||rules.verifier!==(await compiledRules(replay.physicsVersion)).hash)
      throw Error('发车时锁定的规则或验证程序不一致，请使用对应版本的核验工具');
  }
  result??=runInputs(summary,replay);
  if(result.totalMs!==Number(g.totalMs)||result.rank!==Number(g.rank))throw Error('链上名次或用时与独立复算不一致');
  let randomness=null;
  if(locked){
    const draw=await contract.rewardRandomness(summary.id,summary.address);
    if(draw.sourceAddress!==g.rng)throw Error('随机源与发车记录不一致');
    randomness={source:draw.sourceAddress,requestId:String(draw.requestId),ready:draw.ready};
    if(Number(g.stage)===3){
      if(!draw.ready||!draw.requestId)throw Error('已领奖的比赛缺少随机数');
      const roll=Number(draw.word%10000n),pick=draw.word/10000n;
      const expected=drop(result.rank,roll,pick,summary.courseId,summary.pool);
      const isPaint=expected?.model===PAINT_CASE_MODEL;
      const isSticker=expected?.model===STICKER_CASE_MODEL;
      if(summary.pool>=10){
        const key=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[summary.id,summary.address]));
        if(await contract.paintCasePrize(key)!==isPaint)throw Error('车漆箱掉落与普通奖池不一致');
        if(summary.pool>=13&&await contract.stickerCasePrize(key)!==isSticker)throw Error('贴纸箱掉落与普通奖池不一致');
      }
      const hardware=!!expected&&!isPaint&&!isSticker;
      if(hardware!==Boolean(g.prize))throw Error('掉落结果与公开概率不一致');
      if(hardware){
        const a=await contract.asset(g.prize);
        if(Number(a.model)!==expected.model||Number(a.edition)!==expected.edition||a.origin!==summary.id||
            a.first.toLowerCase()!==summary.address.toLowerCase()||Number(a.originRank)!==result.rank)throw Error('奖品型号、稀有度或来源与随机结果不一致');
      }
      Object.assign(randomness,{word:String(draw.word),roll,model:expected?.model??null,edition:expected?.edition??null});
    }
  }
  return {...result,rulesLocked:locked,replayHash:g.replay,summaryHash:g.summary,prize:Number(g.prize),settled:Number(g.stage)===3,randomness};
}

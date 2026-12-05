import {ethers} from 'ethers';
import {archiveResult,digestJSON,loadContent,restoreResult,verifyProof} from './evm-proof.mjs';
import {multiplayerRulesSource} from './evm-multi-proof.mjs';
import {stickerDesigns} from './stickers.mjs';
import {paintFinishes} from './paint-finishes.mjs';
import {PAINT_CASE_MODEL,STICKER_CASE_MODEL} from './physics.mjs';

export function checkedFiles(dir,id,g,read){
  let files;
  try{files=read(id+'.json',null);}catch(e){if(!(e instanceof SyntaxError))throw e;}
  if(!files?.summary||!files?.replay||digestJSON(files.summary)!==g.summary||digestJSON(files.replay)!==g.replay) return restoreResult(dir,g);
  archiveResult(dir,files.summary,files.replay);
  return files;
}
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function serveProof(req,res,{ledger,dir,records,runs,read}){
  const url=new URL(req.url,'http://localhost');
  const match=/^\/proof\/(0x[0-9a-f]{64})(?:\/(bundle\.json|rules\.mjs))?$/.exec(url.pathname);
  if(!match){res.writeHead(404);res.end();return;}
  const [,id,file]=match;
  const requested=url.searchParams.get('driver');
  const record=records.find(r=>r.id===id&&(!requested||r.address.toLowerCase()===requested.toLowerCase()));
  const run=Object.values(runs).find(r=>r.id===id);
  const driverInput=requested||record?.address||(run&&ledger.wallets[run.driver])||run?.driver;
  const driver=ethers.isAddress(driverInput)?ethers.getAddress(driverInput):null;
  if(!ethers.isAddress(driver)){res.writeHead(404);res.end('没有找到这场赛事');return;}
  const g=await ledger.race(id,driver);
  if(![2,3].includes(Number(g.stage))){res.writeHead(404);res.end('成绩尚未确认');return;}
  const {summary,replay}=checkedFiles(dir,id,g,read);
  const chainId=Number((await ledger.provider.getNetwork()).chainId);
  const bundle={format:'rainport-proof-v1',chainId,archive:ledger.meta.Archive,summary,replay};
  const base='/proof/'+id, search='?driver='+encodeURIComponent(driver);
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(file){
    if(file==='rules.mjs'&&!replay.rules){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Disposition','attachment; filename="'+id+(file==='rules.mjs'?'.rules.mjs':'.json')+'"');
    res.setHeader('Content-Type',file==='rules.mjs'?'application/octet-stream':'application/json; charset=utf-8');
    const program=()=>replay.rules.format==='rainport-multiplayer-v1'
      ?multiplayerRulesSource(replay.rules.manifest.verifierHash):loadContent(dir,replay.rules.verifier,'.mjs');
    res.end(file==='rules.mjs'?program():JSON.stringify(bundle));return;
  }
  let result,failure;
  try{result=await verifyProof(bundle,ledger.provider,bundle.archive,chainId);}catch(e){failure=e.message;}
  const row=(label,value)=>'<dt>'+label+'</dt><dd>'+esc(value)+'</dd>';
  const ids=g.config.map(n=>n?'#'+String(n).padStart(3,'0'):'借用');
  const explorer=chainId===11155111?'https://sepolia.etherscan.io/':null;
  const random=result?.randomness;
  const caseStatus=ledger.cases?Number(await ledger.cases.caseState(id,driver)):0;
  const sourceShop=caseStatus?ledger.cases:ledger.legacyStickers;
  const sticker=sourceShop?Number(await sourceShop.raceSticker(id,driver)):0;
  const awarded=ledger.paints?Number(await ledger.paints.racePaint(id,driver)):0;
  const sourceLabel=g.rng===ledger.meta.LocalMockRandom?'本地模拟随机源':g.rng===ledger.meta.RainportVRF?'Chainlink VRF 适配器':'发车时指定的随机源';
  const logs=record?.tx??[];
  const links=logs.map(tx=>explorer?'<li><a href="'+explorer+'tx/'+esc(tx)+'">'+esc(tx)+'</a></li>':'<li>'+esc(tx)+'</li>').join('');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>赛事核验 · 弯道档案</title>'+
    '<style>*{box-sizing:border-box}body{margin:0;background:#11191c;color:#eef3ed;font:16px/1.65 system-ui,sans-serif}main{max-width:780px;margin:auto;padding:32px 20px}h1{margin:.5em 0}h2{font-size:1.1rem}a{color:#ffad78}dt{color:#a5b4b6}dd{margin:0 0 .65em}dd,li,code{overflow-wrap:anywhere}section{padding:12px 20px;background:#1c2529;margin:16px 0;border-radius:8px}.action{display:inline-block;margin-right:18px}</style>'+
    '<main><a href="/">返回游戏</a><h1>赛事核验</h1><section><h2>'+(!result?'复算未通过':result.rulesLocked?'发车规则与本次复算均已核对':'历史赛事 · 输入复算通过')+'</h2>'+
    (failure?'<p>'+esc(failure)+'</p>':!result.rulesLocked?'<p>这场比赛沿用旧合约，发车时未登记验证程序摘要。</p>':'')+
    '<dl>'+row('比赛编号',id)+row('车手地址',driver)+row('名次与用时','第 '+g.rank+' 名 · '+(Number(g.totalMs)/1000).toFixed(3)+' 秒')+row('发车配置',ids.join(' / '))+
    row('奖励',Number(g.stage)===2?'等待开奖':Number(g.prize)?'#'+g.prize:random?.model===PAINT_CASE_MODEL?'普通车漆宝箱':random?.model===STICKER_CASE_MODEL?'贴纸宝箱':'未掉落')+
    (awarded?row('完赛车漆',paintFinishes[awarded].name):'')+(caseStatus?row('贴纸宝箱',['','未抽中','待开启','已开启'][caseStatus]):'')+(sticker?row('完赛贴纸',stickerDesigns[sticker].name):'')+
    row('随机源',sourceLabel+' · '+g.rng)+(random?row('随机请求编号',random.requestId):'')+
    (random?.ready?row('链上随机数',random.word??'已返回')+(random.roll!==undefined?row('万分位抽取值',random.roll):''):'')+
    row('网络',chainId)+row('资产合约',bundle.archive)+row('回放摘要',g.replay)+'</dl></section>'+
    '<a class="action" href="'+base+'/bundle.json'+search+'">下载核验包</a>'+(replay.rules?'<a class="action" href="'+base+'/rules.mjs'+search+'">下载发车时的验证程序</a>':'')+
    '<h2>自行核验</h2><p>在项目目录使用自己的节点和事先确认的合约地址运行以下命令。工具会查询链上配置，并从驾驶输入重新计算成绩。</p><code>node verify-evm.mjs &lt;核验包.json&gt; &lt;RPC地址&gt; '+chainId+' '+esc(bundle.archive)+'</code>'+
    (links?'<h2>交易回执</h2><ul>'+links+'</ul>':'')+'</main></html>');
}

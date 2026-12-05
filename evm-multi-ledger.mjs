import {ZeroHash} from 'ethers';
import {racePoolVersion} from './courses.mjs';
import {archiveResult,digestJSON,saveContent} from './evm-proof.mjs';
import {multiplayerReport,multiplayerRulesSource} from './evm-multi-proof.mjs';

export function multiplayerLedger(ledger,dir,records,write){
  const {arc,op,race,journal}=ledger;
  async function open(manifest){
    const {id,players,courseId}=manifest;
    const commitment=digestJSON(manifest);
    saveContent(dir,multiplayerRulesSource(manifest.verifierHash),'.mjs');
    const prior=await arc.multiplayerManifest(id);
    if(prior===commitment)return;
    if(prior!==ZeroHash)throw Error('这场比赛已有其他发车配置');
    await op('裁判','startMultiplayer',[id,players.map(p=>p.id),players.map(p=>p.config),
      racePoolVersion(courseId,ledger.network),commitment]);
  }

  async function settle({manifest,logs,withdrawals,results,driver}){
    const {id,courseId}=manifest;
    const existing=records.find(record=>record.id===id&&record.address===driver);
    if(existing)return existing;
    let grid=await race(id,driver);
    const tally=results.find(row=>row.id===driver);
    const stage=()=>Number(grid.stage);
    if(!tally)throw Error('找不到该车手的赛果');
    if(tally.rank===null){
      if(stage()===1)await op('裁判','abandon',[id,driver]);
      return {id,driver,address:driver,rank:null,dnf:true,tx:[]};
    }
    if(![1,2,3].includes(stage()))throw Error('该赛事未登记或已取消');
    const snap=multiplayerReport(manifest,logs,withdrawals,driver);
    const entrant=manifest.players.find(p=>p.id===driver);
    if(snap.rank!==tally.rank||snap.totalMs!==tally.totalMs||digestJSON(manifest)!==await arc.multiplayerManifest(id)||
       entrant.config.some((part,i)=>part!==Number(grid.config[i])))throw Error('链上发车承诺与复算结果不一致');
    const summary={id,driver,address:driver,config:entrant.config,spec:entrant.spec,rank:snap.rank,total:snap.totalMs/1000,
      sectors:snap.sectors,standings:snap.standings,odds:Number(grid.odds),pool:Number(grid.pool),carType:entrant.carType,courseId,multiplayer:true};
    const replay=snap.replay;
    if(stage()===1){
      archiveResult(dir,summary,replay);
      // An idle development chain estimates against its last block (the starting grid).
      // The inclusion block gets the actual finish time and still enforces InvalidClock.
      await op('裁判','confirm',[id,driver,snap.rank,snap.totalMs,digestJSON(summary),digestJSON(replay)],
        undefined,{gasLimit:500000n});
      grid=await race(id,driver);
    }
    if(digestJSON(summary)!==grid.summary||digestJSON(replay)!==grid.replay)throw Error('完赛结果摘要不一致');
    if(stage()!==3){
      let random=await arc.rewardRandomness(id,driver);
      if(!random.requestId||random.ready)await op('裁判','draw',[id,driver]);
      grid=await race(id,driver);
      if(stage()!==3){
        random=await arc.rewardRandomness(id,driver);
        return {...summary,pendingRandomness:true,requestId:String(random.requestId),randomSource:grid.rng};
      }
    }
    const boxedFinish=await ledger.boxedRace?.(id,driver)??false;
    let paintReward=0;
    if(!boxedFinish&&ledger.paints){
      paintReward=Number(await ledger.paints.racePaint(id,driver));
      if(!paintReward){
        await ledger.awardPaint(id,driver);
        paintReward=Number(await ledger.paints.racePaint(id,driver));
      }
    }
    let stickerReward=0,stickerCase=0;
    if(!boxedFinish&&ledger.cases){
      stickerCase=Number(await ledger.cases.caseState(id,driver));
      if(!stickerCase){
        await ledger.settleCase(id,driver);
        stickerCase=Number(await ledger.cases.caseState(id,driver));
      }
    }else if(!boxedFinish&&ledger.stickers){
      stickerReward=Number(await ledger.stickers.raceSticker(id,driver));
      if(!stickerReward){
        await ledger.awardSticker(id,driver);
        stickerReward=Number(await ledger.stickers.raceSticker(id,driver));
      }
    }
    const tx=journal.filter(row=>row.ok&&row.args[0]===id&&(row.fn==='startMultiplayer'||row.args[1]===driver)).map(row=>row.h);
    const height=Number(await ledger.provider.send('eth_blockNumber',[]));
    const reward=(await ledger.events(arc.filters.Reward(id,driver),height)).at(-1)?.transactionHash;
    if(reward&&!tx.includes(reward))tx.push(reward);
    const record={...summary,boxedFinish,paint:entrant.paint??0,paintReward,sticker:entrant.sticker??0,stickerReward,stickerCase,
      ...(summary.pool<13?{stickerCaseRate:ledger.network.legacyStickerCaseRate??ledger.network.stickerCaseRate}:{}),prize:Number(grid.prize),summaryHash:grid.summary,replayHash:grid.replay,
      configHash:grid.configHash,tx};
    write('records.json',[...records,record]);
    records.push(record);
    return record;
  }
  return {open,settle};
}

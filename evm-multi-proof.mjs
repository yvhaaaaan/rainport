import {loadDuelVerifier} from './duel-rooms.mjs';
import * as currentRules from './evm-duel-verifier.mjs';

export {currentRules as ethereumRules};
export const ethereumVerifier=await loadDuelVerifier(undefined,new URL('./evm-duel-verifier.mjs',import.meta.url));
export function multiplayerRulesSource(hash){
  if(hash===ethereumVerifier.hash)return Buffer.from(ethereumVerifier.source);
  const source=ethereumVerifier.archivedSources.get(hash);
  if(!source)throw Error('无法取得该版本的联机验证程序');
  return source;
}
function rulesFor(hash){
  multiplayerRulesSource(hash);
  return ethereumVerifier.legacyPrograms.get(hash)??currentRules;
}

const rounded=(value,digits)=>+value.toFixed(digits);
function tracePoint(car){
  return [car.t,rounded(car.d,2),rounded(car.x,3),rounded(car.v,2),rounded(car.yaw,4),rounded(car.steer,3),
    rounded(car.slip,3),rounded(car.rumble,3),rounded(car.impact,3),car.rivalDelay.map(value=>rounded(value,3)),
    car.nitroMs,Number(car.nitroActive)];
}

// Replay the shared inputs at the selected driver's camera timestamps.
export function replayTraffic(replay,driver){
  const {manifest,logs,withdrawals}=replay.rules;
  const rules=rulesFor(manifest.verifierHash);
  const world=rules.createDuelWorld(manifest);
  const players=manifest.players.filter(p=>p.id!==driver);
  const grid=[...players,...rules.duelFrame(world).bots.map((bot,i)=>({id:bot.id,bot:i}))];
  const positions=replay.trace.map(([t])=>{
    rules.advanceDuel(world,logs,Math.round(t*1000/manifest.stepMs),withdrawals);
    const frame=rules.duelFrame(world);
    return [...frame.drivers.filter(p=>p.id!==driver),...frame.bots]
      .map(p=>[rounded(p.d,2),rounded(p.x,3),rounded(p.v,2),rounded(p.yaw??0,4),Number(!!p.nitroActive)]);
  });
  return {grid,positions};
}

export function multiplayerReport(manifest,logs,withdrawals,driver){
  const rules=rulesFor(manifest.verifierHash);
  const results=rules.verifyDuel(manifest,logs,withdrawals);
  const seat=manifest.players.findIndex(player=>player.id===driver);
  if(seat<0||results[seat].totalMs===null)throw Error('该车手没有有效完赛记录');
  const world=rules.createDuelWorld(manifest),car=world.cars[seat],trace=[tracePoint(car)];
  while(world.step<rules.MAX_STEPS&&!world.cars.every(rules.classified)){
    rules.advanceDuel(world,logs,Math.min(world.step+25,rules.MAX_STEPS),withdrawals);
    if(trace.at(-1)[0]!==car.t)trace.push(tracePoint(car));
  }
  const frame=rules.duelFrame(world);
  const standings=[...frame.drivers,...frame.bots].sort((a,b)=>(a.rank??9)-(b.rank??9))
    .map(({id,name,totalMs,rank})=>({name:name??id,rank,time:totalMs===null?null:totalMs/1000}));
  const player=manifest.players[seat],result=results[seat];
  const sectors=[car.sectors[0],rounded(car.sectors[1]-car.sectors[0],3)];
  const replay={config:player.config,inputs:logs[seat].map(([,step,...keys])=>[step*manifest.stepMs/1000,...keys]),
    trace,physicsVersion:manifest.physicsVersion,carType:player.carType,courseId:manifest.courseId,
    ...(player.paint!==undefined?{paint:player.paint}:{}),
    ...(player.sticker!==undefined?{sticker:player.sticker}:{}),
    ...(manifest.physicsVersion>=8?{grades:player.grades}:{}),
    rules:{format:'rainport-multiplayer-v1',manifest,logs,withdrawals}};
  return {...result,sectors,standings,replay,inputCount:logs.reduce((sum,log)=>sum+log.length,0)};
}

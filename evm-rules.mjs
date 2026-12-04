import {newRun,input,sample,rank,splitTimes,standings,inputStep} from './physics.mjs';

// Reconstruct the seven opponents and player from the grid, never from a recorded position.
export function runInputs(summary,replay) {
  const {physicsVersion=1,carType='gt',courseId='rainport',inputs}=replay;
  if(!Array.isArray(inputs)||inputs.length>200000) throw Error('驾驶输入无效');
  const sim=newRun(0,summary.id,summary.driver,summary.config,summary.spec,physicsVersion,carType,courseId,replay.grades);
  let last=0;
  for(const event of inputs){
    if(!Array.isArray(event)) throw Error('驾驶事件无效');
    const [time,...keys]=event;
    const step=time/inputStep(sim);
    if(!Number.isFinite(time)||time<last||time>240||Math.abs(step-Math.round(step))>0.00001)
      throw Error('驾驶输入的时间或步长无效');
    input(sim,keys,time*1000);
    last=time;
  }
  sample(sim,240000);
  if(!sim.done) throw Error('复算未完成全程');
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(!equal(sim.inputs,inputs)||!equal(sim.trace,replay.trace)||!equal(standings(sim),summary.standings)||
     !equal(splitTimes(sim),summary.sectors)||sim.sectors[1]!==summary.total||rank(sim)!==summary.rank)
    throw Error('输入复算与记录的轨迹、分段、名次或用时不一致');
  return {rank:rank(sim),totalMs:Math.round(sim.sectors[1]*1000),sectors:splitTimes(sim),inputCount:inputs.length};
}

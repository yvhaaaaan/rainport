import fs from 'node:fs';
import path from 'node:path';
import {archivedIndividualHashes,createDuelRooms} from './duel-rooms.mjs';
import {ethereumRules as rules,ethereumVerifier as verifier} from './evm-multi-proof.mjs';
import {hardwareSlot,raceHardware} from './assembly.mjs';

const addressPattern = /^0x[0-9a-f]{40}$/i;
const sameAddress = (a,b) => a.toLowerCase() === b.toLowerCase();

export async function createEthereumMultiplayer({dir,courseIds,gridCapacity,fullAssembly=false,asset,loanerPaint,loanerSticker,open,settle,now=Date.now}) {
  const data = path.join(dir,'multiplayer');
  const storage = path.join(data,'settlements');
  fs.mkdirSync(storage,{recursive:true});
  const entries = new Map(), proofs = new Map(), inFlight = new Map();
  const fileFor = id => path.join(storage,id+'.json');
  for (const name of fs.readdirSync(storage)) {
    if (!/^0x[0-9a-f]{64}\.json$/.test(name)) continue;
    const entry = JSON.parse(fs.readFileSync(path.join(storage,name),'utf8'));
    if (entry.manifest.id+'.json' !== name) throw Error('联机结算存档的赛事编号无效');
    entries.set(entry.manifest.id,entry);
  }
  function save(entry) {
    const file = fileFor(entry.manifest.id);
    fs.writeFileSync(file+'.next',JSON.stringify(entry));
    fs.renameSync(file+'.next',file);
  }
  const slotCount=fullAssembly?6:3;
  async function carFor(id,carId) {
    if (!Number.isSafeInteger(carId) || carId < 0) throw Error('参赛底盘编号无效');
    if (carId === 0) {
      const [paint,sticker]=await Promise.all([loanerPaint?.(id)??0,loanerSticker?.(id)??0]);
      const config=Array(slotCount+1).fill(0);
      return {config,spec:raceHardware(fullAssembly),grades:[...config],paint:Number(paint),sticker:Number(sticker)};
    }
    const car = await asset(carId);
    if (!car || car.model !== 0 || !sameAddress(car.owner,id) || car.lock ||
        car.busy > now()/1000 || car.parts.length !== slotCount || !car.parts.every(Boolean))
      throw Error('请选择自己持有、装配齐全且可参赛的赛车');
    const parts = await Promise.all(car.parts.map(asset));
    if (parts.some((p,slot)=>!p || !sameAddress(p.owner,id) || p.mount !== carId || p.lock ||
        hardwareSlot(p.model)!==slot+1)) throw Error('底盘的配件归属或槽位已变化');
    return {...(car.fixedType?{carType:car.fixedType}:{}),config:[carId,...car.parts],spec:parts.map(part=>part.model),grades:[car.edition,...parts.map(part=>part.edition)],paint:car.paint??0,sticker:car.sticker??0};
  }
  const rooms = createDuelRooms({
    dir:data, courseIds, now, ruleProgram:rules, physicsVersion:fullAssembly?rules.CURRENT_PHYSICS_VERSION:9,
    verifierHash:verifier.hash, legacyPrograms:verifier.legacyPrograms,
    async start({id,code,seed,physicsVersion,courseId,players}) {
      let entry = entries.get(id);
      if (!entry) {
        const roster = await Promise.all(players.map(async player=>({
          id:player.id,carType:player.carType,...await carFor(player.id,player.carId)
        })));
        const manifest = {id,seed,players:roster,finishPolicy:'individual-v1',physicsVersion,courseId,
          verifierHash:archivedIndividualHashes[physicsVersion]??verifier.hash,initial:{step:0,lanes:rules.startingLanes(roster.length)},stepMs:rules.STEP_MS};
        entry = {code,manifest,opened:false,outcomes:{}};
        save(entry);
        entries.set(id,entry);
      }
      if (!entry.opened) {
        await open(entry.manifest);
        entry.opened = true;
        save(entry);
      }
      return entry.manifest;
    }
  });
  function proofFor(entry) {
    const {manifest,code} = entry;
    if (proofs.has(manifest.id)) return proofs.get(manifest.id);
    const evidence = entry.transcript ?? rooms.evidence(code);
    if (!evidence || evidence.id !== manifest.id) return null;
    const {logs,withdrawals} = evidence;
    const program=verifier.legacyPrograms.get(manifest.verifierHash)??rules;
    const results = program.verifyDuel(manifest,logs,withdrawals);
    const proof = {manifest,logs,withdrawals,results};
    // Pending VRF results must survive both a restart and expiry of the room.
    if (!entry.transcript) {
      entry.transcript = evidence;
      save(entry);
    }
    proofs.set(manifest.id,proof);
    return proof;
  }
  async function finalize(entry,driver) {
    if (Object.hasOwn(entry.outcomes,driver)) return entry.outcomes[driver];
    const proof = proofFor(entry);
    if (!proof) return null;
    const key = entry.manifest.id+'/'+driver;
    if (!inFlight.has(key)) {
      const request = Promise.resolve().then(async()=>{
        const result = await settle({...proof,driver});
        if (!result?.pendingRandomness) {
          entry.outcomes[driver] = result ?? null;
          if (entry.manifest.players.every(p=>Object.hasOwn(entry.outcomes,p.id))) {
            delete entry.transcript;
            proofs.delete(entry.manifest.id);
          }
          save(entry);
        }
        return result ?? null;
      }).finally(()=>inFlight.delete(key));
      inFlight.set(key,request);
    }
    return inFlight.get(key);
  }
  let sweeping = false, stopped = false;
  async function sweep() {
    if (stopped || sweeping) return;
    sweeping = true;
    try {
      rooms.sweep();
      for (const [id,entry] of entries) {
        if (stopped) break;
        const phase = rooms.phase(entry.code);
        const openSeats = entry.manifest.players.filter(p=>!Object.hasOwn(entry.outcomes,p.id));
        if (entry.opened && openSeats.length && (entry.transcript||phase==='review'||phase==='closed')) {
          for (const {id:driver} of openSeats) {
            if (stopped) break;
            try {await finalize(entry,driver);}
            catch(error) {console.error('联机赛果上链',error.shortMessage||error.message);}
          }
        }
        if (phase===null&&!entry.transcript) {
          entries.delete(id);
          proofs.delete(id);
          fs.rmSync(fileFor(id),{force:true});
        }
      }
    } catch(error) {
      console.error('联机房间同步',error.shortMessage||error.message);
    } finally {sweeping=false;}
  }
  // Browser status checks stay responsive while the signer waits for confirmations.
  const timer = setInterval(sweep,4000);
  timer.unref();
  const queueTimer=setInterval(()=>{
    rooms.sweepWaiting();
    rooms.launchQueued().then(results=>{
      for(const result of results)if(result.status==='rejected')console.error('发车登记',result.reason.shortMessage||result.reason.message);
    });
  },200);
  queueTimer.unref();
  function status(room,driver) {
    if (!room) return null;
    const entry = entries.get(room.id);
    return entry && Object.hasOwn(entry.outcomes,driver)
      ? {...room,settlement:entry.outcomes[driver]} : room;
  }
  async function api(route,driver,body={}) {
    if (!addressPattern.test(driver)) throw Error('请先连接 MetaMask');
    const {car=0,carType='gt',courseId='rainport',code,changes}=body;
    if (['create','match'].includes(route)&&gridCapacity!==8) throw Error('当前赛事合约需要升级才能使用八车匹配');
    if (['create','join','match'].includes(route)) {
      const current = rooms.current(driver);
      if (!current || current.phase === 'closed') await carFor(driver,car);
    }
    switch(route) {
      case 'current':return {room:status(rooms.current(driver),driver)};
      case 'create':return status(await rooms.host(driver,car,carType,courseId),driver);
      case 'join':return status(await rooms.join(driver,code,car,carType),driver);
      case 'match':return status(await rooms.queue(driver,car,carType,courseId),driver);
      case 'ready':return status(await rooms.ready(driver,code),driver);
      case 'poll':return status(await rooms.poll(driver,code),driver);
      case 'drive':return status(rooms.drive(driver,code,changes),driver);
      case 'withdraw':return status(rooms.withdraw(driver,code),driver);
      case 'leave':rooms.leave(driver,code);return {};
      case 'finish':{
        const room = await rooms.poll(driver,code);
        if (room.phase !== 'review') throw Error('比赛仍在进行，等待全场名次确认');
        const entry = entries.get(room.id);
        if (!entry?.opened) throw Error('无法读取链上发车记录');
        const settlement = await finalize(entry,driver);
        return {room:status(room,driver),settlement};
      }
      default:throw Error('未知联机请求');
    }
  }
  return {
    api,
    raceInProgress:()=>rooms.raceInProgress()||inFlight.size>0,
    verifierHash:verifier.hash,
    source(hash) {return hash===verifier.hash?Buffer.from(verifier.source):null;},
    stop() {stopped=true;clearInterval(timer);clearInterval(queueTimer);}
  };
}

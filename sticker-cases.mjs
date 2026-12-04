// Reconstruct only the previous ledger's state at the block before the upgrade.
export async function migrateStickerCases(legacy,cases,firstBlock=0) {
  if(await cases.ready())return;
  if(!legacy)throw Error('贴纸迁移需要原 StickerShop 地址');
  const end=Number(await cases.migrationBlock()),wallets=new Map(),cars=new Map();
  const driver=address=>{
    if(!wallets.has(address))wallets.set(address,{mask:0,loaner:0});
    return wallets.get(address);
  };
  const topics=['StickerAwarded','StickerApplied'].map(n=>legacy.interface.getEvent(n).topicHash);
  for(let from=Number(firstBlock);from<=end;from+=1000){
    const logs=await legacy.runner.provider.getLogs({address:legacy.target,topics:[topics],fromBlock:from,toBlock:Math.min(from+999,end)});
    for(const log of logs){
      const {name,args}=legacy.interface.parseLog(log),design=Number(args.design);
      if(name==='StickerAwarded')driver(args.driver).mask|=1<<design;
      else if(args.chassis===0n)driver(args.driver).loaner=design;
      else cars.set(args.chassis,design);
    }
  }
  const drivers=[...wallets],chassis=[...cars];
  for(let i=0;i<Math.max(drivers.length,chassis.length);i+=64){
    const d=drivers.slice(i,i+64),c=chassis.slice(i,i+64);
    await (await cases.importLegacy(d.map(v=>v[0]),d.map(v=>v[1].mask),d.map(v=>v[1].loaner),c.map(v=>v[0]),c.map(v=>v[1]))).wait();
  }
  await (await cases.finishMigration()).wait();
}

export async function readStickerCases(cases,address) {
  const list=[];
  if(!cases)return list;
  for(;;){
    const [ids,designs]=await cases.casesOf(address,list.length);
    ids.forEach((raceId,i)=>list.push({raceId,design:Number(designs[i])}));
    if(ids.length<64)return list;
  }
}

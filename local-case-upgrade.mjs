import fs from 'node:fs';
import path from 'node:path';
import {getCreateAddress,keccak256,toBeHex,zeroPadValue} from 'ethers';
import {RAINPORT_CHAIN_ID} from './local-network.mjs';

// Only migrate known local Ganache assembly releases.
// Every byte of the installed runtime (including its immutables) must match.
const originalHashes={
 Archive:'0x855f481cf42e2fd70ea94d444f244fd12e154b7b09e13e5bc4524d5c3659d81d',
 PaintShop:'0x88d273c406bdf982326444d66620ef15b32768d8ec243c3b484ea92f0ae14854',
 StickerCases:'0xbdfd7ff486d1c1cbd50dc7f3954e46eab17f811e0d0481705c76faaf9ec0e393',
};
const boxedHashes={
 RewardCases:'0xacadb9701516099c35ac113034896a3104da00f8302565dc9fa726eadda08a0d',
 Archive:'0x1f6675091dd73082cc34a835f31041764e4335286cc5244610575cbd1a3f2ef3',
};
const paintPoolHashes={
 RewardCases:'0x651c259d4a017a3b8c264ce0d0c001f6b3fd968c65c2adf3bf316debad5ce0c1',
 Archive:'0xc776c2a1b72d9336c994b9d0d1b8aeef5f59f807c809f7509d27d57feb291082',
};
export async function installLocalCaseUpgrade({node,chainId,dir,provider,arc,paints,cases,rewards,poolCount,artifacts,immutables}){
 if(!node?.provider||chainId!==RAINPORT_CHAIN_ID)throw Error('宝箱迁移仅支持本机装配开发链');
 const contracts=rewards?{RewardCases:rewards,Archive:arc}:{Archive:arc,PaintShop:paints,StickerCases:cases};
 const expected=poolCount===12?paintPoolHashes:rewards?boxedHashes:originalHashes;
 const values={labels:getCreateAddress({from:arc.target,nonce:1}),credits:await arc.credits(),treasury:await arc.treasury(),
  referee:await arc.referee(),archive:arc.target,paints:paints.target,stickers:cases.target,installer:await arc.referee(),migrationBlock:await cases.migrationBlock()};
 const backupFile=path.join(dir,poolCount===12?'before-common-sticker-pool.json':rewards?'before-common-paint-pool.json':'before-reward-cases.json');
 const prior=fs.existsSync(backupFile)?JSON.parse(fs.readFileSync(backupFile,'utf8')):{};
 const changes=[];
 for(const [name,contract] of Object.entries(contracts)){
  const old=await provider.getCode(contract.target),saved=prior[name]?.code??old;
  if(keccak256(saved)!==expected[name]||(prior[name]&&prior[name].address!==contract.target))
   throw Error('现有 '+name+' 并非支持的装配版本，保留原合约');
  const runtime=artifacts[name].evm.deployedBytecode;
  const code=Buffer.from(runtime.object,'hex');
  for(const [id,refs] of Object.entries(runtime.immutableReferences)){
   const key=immutables[id],value=values[key];
   if(value===undefined)throw Error('无法还原不可变量 '+key);
   for(const {start,length} of refs)Buffer.from(zeroPadValue(toBeHex(value),length).slice(2),'hex').copy(code,start);
  }
  const updated='0x'+code.toString('hex');
  if(old!==saved&&old!==updated)throw Error(name+' 已变更，停止迁移');
  prior[name]={address:contract.target,code:saved};
  if(old!==updated)changes.push({address:contract.target,old,updated});
 }
 if(!fs.existsSync(backupFile))fs.writeFileSync(backupFile,JSON.stringify(prior),{flag:'wx',mode:0o600});
 const applied=[];
 const setCode=(address,code)=>node.provider.request({method:'evm_setAccountCode',params:[address,code]});
 try{
  for(const change of changes){
   await setCode(change.address,change.updated);applied.push(change);
   if(await provider.getCode(change.address)!==change.updated)throw Error('宝箱迁移读回不一致');
  }
 }catch(error){
  for(const change of applied.reverse())await setCode(change.address,change.old);
  throw error;
 }
}

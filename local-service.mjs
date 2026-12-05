import {createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function ledgerDirectory(root,env=process.env){
 if(env.RAINPORT_DATA)return path.resolve(env.RAINPORT_DATA);
 if(env.RAINPORT_RPC_URL)return path.join(root,'data-public-evm');
 const userData=process.platform==='win32'?(env.LOCALAPPDATA??path.join(os.homedir(),'AppData','Local')):
  process.platform==='darwin'?path.join(os.homedir(),'Library','Application Support'):
   env.XDG_DATA_HOME??path.join(os.homedir(),'.local','share');
 const shared=path.join(userData,'Rainport');
 const standard=path.join(shared,'evm-assembly');
 if(fs.existsSync(path.join(standard,'chain','CURRENT')))return standard;
 const location=path.join(shared,'assembly-ledger-location');
 const saved=()=>fs.readFileSync(location,'utf8').trim();
 if(fs.existsSync(location)){
  const previous=saved();
  if(!path.isAbsolute(previous)||!fs.existsSync(path.join(previous,'chain','CURRENT')))
   throw Error('找不到已有的装配账本。请用 RAINPORT_DATA 指向原存档目录。');
  return previous;
 }
 const portable=path.join(root,'.evm-rainport-assembly');
 if(!fs.existsSync(path.join(portable,'chain','CURRENT')))return standard;
 fs.mkdirSync(shared,{recursive:true});
 try{fs.writeFileSync(location,portable,{flag:'wx'});return portable;}
 catch(error){if(error.code==='EEXIST')return saved();throw error;}
}

export function runtimeIdentity(root,directory,env=process.env){
 const hash=createHash('sha256');
 const files=fs.readdirSync(root).filter(name=>name.endsWith('.mjs')&&!name.endsWith('-check.mjs'));
 for(const name of [...files,'Archive.sol','index.html','style.css'].sort())hash.update(name+'\0').update(fs.readFileSync(path.join(root,name)));
 return {
  revision:hash.digest('hex'),
  instance:createHash('sha256').update(directory).digest('hex'),
  settings:createHash('sha256').update(JSON.stringify([env.RPC_PORT??'',env.RAINPORT_RPC_URL??'',env.RAINPORT_DEPLOYMENT??''])).digest('hex')
 };
}

export function createRestartToken(directory){
 const token=randomBytes(32).toString('hex');
 const file=path.join(directory,'local-restart-token');
 fs.writeFileSync(file,token,{mode:0o600});
 return token;
}

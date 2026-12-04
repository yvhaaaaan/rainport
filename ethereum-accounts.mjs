import {randomBytes} from 'node:crypto';
import {getAddress,verifyMessage} from 'ethers';

export function raceSessions(chainId,archive) {
 const challenges=new Map(),sessions=new Map();
 const token=()=>randomBytes(24).toString('hex');
 function purge(map){
  for(const [key,value] of map)if(value.until<=Date.now())map.delete(key);
 }
 return {
  challenge(address,origin){
   purge(challenges);
   if(challenges.size>=2048)throw Error('登录请求繁忙，请稍后重试');
   const nonce=token(),until=Date.now()+120000,uri=new URL(origin);
   const message=[uri.host+' wants you to sign in with your Ethereum account:',getAddress(address),'',
    '登录弯道档案，授权以此地址参加比赛。此签名不转移资产。','',
    'URI: '+uri.origin,'Version: 1','Chain ID: '+chainId,'Nonce: '+nonce,
    'Issued At: '+new Date().toISOString(),'Expiration Time: '+new Date(until).toISOString(),
    'Resources:','- urn:rainport:archive:'+archive].join('\n');
   challenges.set(nonce,{address,origin,until,message});return {nonce,message};
  },
  login(address,origin,nonce,signature){
   const pending=challenges.get(nonce);
   if(!pending||pending.address!==address||pending.origin!==origin||Date.now()>=pending.until)throw Error('登录请求无效或已过期');
   if(verifyMessage(pending.message,signature)!==address)throw Error('签名与车手钱包不匹配');
   challenges.delete(nonce);purge(sessions);
   const access=token();sessions.set(access,{address,origin,until:Date.now()+24*3600000});return {token:access};
  },
  require(address,origin,access){
   const s=sessions.get(access);
   if(!s||s.address!==address||s.origin!==origin||s.until<=Date.now())throw Error('请用该个人钱包签名登录后参赛');
  },
 };
}

import {ethers} from 'ethers';
import {localChains} from './local-network.mjs';

// Operator command for the local classroom node. No private keys or public RPC URLs are accepted.
const [recipient,webPort='8790']=process.argv.slice(2);
if(!ethers.isAddress(recipient)||recipient===ethers.ZeroAddress||!/^\d{1,5}$/.test(webPort)) {
  console.error('用法：node fund-local.mjs 学生公开钱包地址 [本地网页端口]');process.exitCode=2;
}else{
  let p;
  try{
    const res=await fetch('http://127.0.0.1:'+webPort+'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({wallet:'访客'})});
    if(!res.ok||res.headers.get('x-rainport-ledger')!=='evm')throw Error('未连接本机以太坊游戏');
    const s=await res.json(),n=s.network;
    if(n.external||!localChains.includes(n.chainId)||!/^http:\/\/127\.0\.0\.1:\d+$/.test(n.localRpcUrl))throw Error('只支持本机 Ganache 开发链');
    p=new ethers.JsonRpcProvider(n.localRpcUrl,undefined,{cacheTimeout:-1});
    if(Number((await p.getNetwork()).chainId)!==n.chainId||(await p.getBlock(0)).hash!==n.genesisHash||
       (await p.getBlock(n.checkpoint.number)).hash!==n.checkpoint.hash)throw Error('本机账本与游戏不一致');
    const donor=await p.getSigner(s.wallets['港务车队']);
    if(ethers.getAddress(recipient)===await donor.getAddress())throw Error('请输入个人钱包地址');
    const cr=new ethers.Contract(s.contracts.Credits,['function balanceOf(address) view returns(uint256)','function transfer(address,uint256) returns(bool)'],donor);
    const ether=await p.getBalance(recipient),balance=await cr.balanceOf(recipient),target=ethers.parseEther('0.05');
    const receipts=[];
    if(ether<target)receipts.push(await(await donor.sendTransaction({to:recipient,value:target-ether})).wait());
    if(balance<500n)receipts.push(await(await cr.transfer(recipient,500n-balance)).wait());
    console.log(JSON.stringify({recipient,from:await donor.getAddress(),ether:ethers.formatEther(await p.getBalance(recipient)),CR:String(await cr.balanceOf(recipient)),
      transfers:receipts.map(r=>({hash:r.hash,block:r.blockNumber}))},null,2));
  }catch(e){console.error(e.shortMessage||e.message);process.exitCode=1;}finally{p?.destroy();}
}

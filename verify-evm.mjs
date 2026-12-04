import fs from 'node:fs/promises';
import {ethers} from 'ethers';
import {verifyProof} from './evm-proof.mjs';

const [file,rpc,chainId,contract]=process.argv.slice(2);
if(!file||!rpc||!/^[1-9]\d*$/.test(chainId)||!ethers.isAddress(contract)){
  console.error('用法：node verify-evm.mjs 核验包.json RPC地址 链ID 已知资产合约地址');
  process.exitCode=2;
}else{
  const provider=new ethers.JsonRpcProvider(rpc);
  try{
    const bundle=JSON.parse(await fs.readFile(file,'utf8'));
    const result=await verifyProof(bundle,provider,contract,chainId);
    console.log(JSON.stringify({verified:true,chainId:Number(chainId),archive:contract,race:bundle.summary.id,...result},null,2));
  }catch(e){console.error('核验失败：'+e.message);process.exitCode=1;}
  finally{provider.destroy();}
}

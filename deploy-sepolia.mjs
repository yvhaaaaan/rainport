import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {ethers} from 'ethers';
import solc from 'solc';

const require=createRequire(import.meta.url),root=path.dirname(fileURLToPath(import.meta.url));
const chainId=11155111;
const coordinator='0x9DdfaCa8183c41ad55329BdeeD9F6A8d53168B1B';
const keyHash='0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae';
const names=['Credits','RainportVRF','Archive','PaintShop','StickerCases','RewardCases'];
function compile(){
  const sources=Object.fromEntries(['Archive.sol','RainportVRF.sol'].map(p=>[p,{content:fs.readFileSync(path.join(root,p),'utf8')}]));
  const input={language:'Solidity',sources,settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:150},viaIR:true,
    outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
  const result=JSON.parse(solc.compile(JSON.stringify(input),{import:p=>{
    const content=fs.readFileSync(require.resolve(p),'utf8');sources[p]={content};return {contents:content};
  }}));
  for(const error of result.errors??[])if(error.severity==='error')throw Error(error.formattedMessage);
  const artifacts=Object.fromEntries(names.map(n=>[n,result.contracts[n==='RainportVRF'?'RainportVRF.sol':'Archive.sol'][n]]));
  return {input,artifacts};
}
const write=(file,data)=>{fs.writeFileSync(file+'.next',JSON.stringify(data,null,2)+'\n',{mode:0o600});fs.renameSync(file+'.next',file);};
async function deploy(){
  const [mode='--prepare',destination=path.join(root,'.evm-deploy','sepolia')]=process.argv.slice(2);
  if(!['--prepare','--broadcast'].includes(mode))throw Error('请选择 --prepare 或 --broadcast，可追加输出目录');
  const out=path.resolve(destination);fs.mkdirSync(out,{recursive:true});
  const {input,artifacts}=compile();
  const buildHash=ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(input)));
  const buildFile=path.join(out,'solc-'+buildHash+'.json');
  if(!fs.existsSync(buildFile))write(buildFile,input);
  if(mode==='--prepare'){
    console.log(JSON.stringify({broadcast:false,chainId,compiler:solc.version(),buildHash,source:buildFile,coordinator,keyHash,
      bytecode:Object.fromEntries(names.map(n=>[n,artifacts[n].evm.deployedBytecode.object.length/2]))},null,2));return;
  }
  for(const key of ['RAINPORT_RPC_URL','RAINPORT_REFEREE_KEY','RAINPORT_VRF_SUB_ID','RAINPORT_RECIPIENTS','RAINPORT_TREASURY'])
    if(!process.env[key])throw Error('缺少 '+key+'，请在本机环境中配置');
  const subscription=BigInt(process.env.RAINPORT_VRF_SUB_ID);
  if(subscription<=0n)throw Error('订阅编号无效');
  const recipients=process.env.RAINPORT_RECIPIENTS.split(',').map(s=>ethers.getAddress(s.trim()));
  const treasury=ethers.getAddress(process.env.RAINPORT_TREASURY);
  if(recipients.includes(ethers.ZeroAddress)||treasury===ethers.ZeroAddress||new Set(recipients).size!==recipients.length)throw Error('接收地址无效或重复');
  const provider=new ethers.JsonRpcProvider(process.env.RAINPORT_RPC_URL,undefined,{cacheTimeout:-1});
  const lock=path.join(out,'deploy.lock');
  let locked=false;
  try{
    const wallet=new ethers.Wallet(process.env.RAINPORT_REFEREE_KEY,provider);
    if(Number((await provider.getNetwork()).chainId)!==chainId)throw Error('RPC 必须连接 Sepolia 11155111');
    const mnemonic='test test test test test test test test test test test junk';
    for(let i=0;i<8;i++)if(ethers.HDNodeWallet.fromPhrase(mnemonic,undefined,"m/44'/60'/0'/0/"+i).address===wallet.address)
      throw Error('请使用专用 Sepolia 裁判账户');
    const sub=new ethers.Contract(coordinator,[
      'function getSubscription(uint256) view returns(uint96 balance,uint96 nativeBalance,uint64 reqCount,address owner,address[] consumers)',
      'function addConsumer(uint256,address)'
    ],wallet);
    const subscriptionState=await sub.getSubscription(subscription);
    if(subscriptionState.owner!==wallet.address||!subscriptionState.balance)
      throw Error('本部署使用 LINK 计费，裁判账户需拥有已充值 LINK 的测试订阅');
    const options={chainId,buildHash,referee:wallet.address,treasury,recipients,subscriptionId:String(subscription),coordinator,keyHash};
    fs.writeFileSync(lock,String(process.pid),{flag:'wx'});locked=true;
    const journalFile=path.join(out,'progress.json');
    const progress=fs.existsSync(journalFile)?JSON.parse(fs.readFileSync(journalFile)): {options,steps:{}};
    if(JSON.stringify(options)!==JSON.stringify(progress.options))throw Error('这个输出目录已有另一套部署配置');
    async function send(label,make){
      let step=progress.steps[label];
      if(!step){
        const request=await wallet.populateTransaction(await make());
        const raw=await wallet.signTransaction(request);
        step=progress.steps[label]={raw,hash:ethers.keccak256(raw)};write(journalFile,progress);
      }
      let receipt=await provider.getTransactionReceipt(step.hash);
      if(!receipt){
        if(!(await provider.getTransaction(step.hash)))await provider.broadcastTransaction(step.raw);
        receipt=await provider.waitForTransaction(step.hash,2,600000);
      }else if(await receipt.confirmations()<2){receipt=await provider.waitForTransaction(step.hash,2,600000);}
      if(!receipt||receipt.status!==1)throw Error(label+' 未成功确认 '+step.hash);
      step.block=receipt.blockNumber;
      if(receipt.contractAddress)step.address=receipt.contractAddress;
      write(journalFile,progress);
      console.log(label+' · https://sepolia.etherscan.io/tx/'+step.hash);
      return receipt;
    }
    async function create(name,args){
      const a=artifacts[name],factory=new ethers.ContractFactory(a.abi,a.evm.bytecode.object,wallet);
      const r=await send(name,()=>factory.getDeployTransaction(...args));
      return new ethers.Contract(r.contractAddress,a.abi,wallet);
    }
    const cr=await create('Credits',[recipients]);
    const vrf=await create('RainportVRF',[coordinator,subscription,keyHash,3,false]);
    const arc=await create('Archive',[cr.target,treasury,vrf.target]);
    const paints=await create('PaintShop',[arc.target]);
    const stickers=await create('StickerCases',[arc.target,false]);
    const rewards=await create('RewardCases',[arc.target,paints.target,stickers.target]);
    await send('bindRewardCases',()=>arc.bindRewardCases.populateTransaction(rewards.target));
    await send('bindArchive',()=>vrf.bindArchive.populateTransaction(arc.target));
    if(!subscriptionState.consumers.includes(vrf.target)||progress.steps.addConsumer)
      await send('addConsumer',()=>sub.addConsumer.populateTransaction(subscription,vrf.target));
    // Each recipient signs their own assembly. The referee cannot approve CR on their behalf.
    for(const address of recipients)for(const model of [0,1,4,5,7,9,11])
      await send('seed-'+address+'-'+model,()=>arc.seed.populateTransaction(address,model,0));
    await send('seal',()=>arc.seal.populateTransaction());
    const manifest={...options,Credits:cr.target,RainportVRF:vrf.target,Archive:arc.target,PaintShop:paints.target,StickerCases:stickers.target,RewardCases:rewards.target,
      deploymentBlock:progress.steps.Credits.block,fromBlock:progress.steps.Credits.block,compiler:solc.version(),
      transactions:Object.fromEntries(Object.entries(progress.steps).map(([k,v])=>[k,v.hash]))};
    write(path.join(out,'deployment.json'),manifest);
    console.log('部署清单 '+path.join(out,'deployment.json'));
  }finally{if(locked)fs.unlinkSync(lock);provider.destroy();}
}
deploy().catch(e=>{console.error(e.shortMessage||e.message);process.exitCode=1;});

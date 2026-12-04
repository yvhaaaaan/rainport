import {getAddress,hexlify,Interface,toUtf8Bytes} from 'ethers';

const providerRegistries=new WeakMap();
export async function findMetaMask(browser=globalThis.window){
 if(!browser)return null;
 let registry=providerRegistries.get(browser);
 if(!registry){
  registry=new Map();
  providerRegistries.set(browser,registry);
  browser.addEventListener('eip6963:announceProvider',({detail})=>{
   if(typeof detail?.provider?.request==='function'&&typeof detail.info?.rdns==='string')
    registry.set(detail.provider,detail.info.rdns);
  });
 }
 const announced=()=>[...registry].find(([,rdns])=>rdns==='io.metamask')?.[0];
 browser.dispatchEvent(new browser.Event('eip6963:requestProvider'));
 const discovered=announced();
 if(discovered)return discovered;
 // Some extensions deliver their first announcement asynchronously.
 await new Promise(resolve=>setTimeout(resolve,160));
 const legacy=browser.ethereum;
 const candidates=[...(Array.isArray(legacy?.providers)?legacy.providers:[]),legacy];
 return announced()??candidates.find(provider=>provider?.isMetaMask===true&&
  typeof provider.request==='function'&&!registry.has(provider))??null;
}

const market=new Interface([
 'function fit(uint256 car,uint256 slot,uint256 part)',
 'function list(uint8 kind,uint256 token,uint256 price,uint256 expiry)',
 'function bid(uint256 key,uint256 price,uint256 expiry)',
 'function buy(uint256 order,uint256 price)','function close(uint256 order)',
]);
const token=new Interface(['function approve(address spender,uint256 amount)','function allowance(address owner,address spender) view returns(uint256)']);
const cosmeticMethods={applyPaint:'PaintShop',openStickerCase:'StickerCases',applySticker:'StickerShop'};
const cosmeticShop=new Interface(['function applyPaint(uint256 chassis,uint8 color)','function applySticker(uint256 chassis,uint8 design)','function openStickerCase(bytes32 raceId)']);
const isRejection=error=>error?.code===4001||error?.code==='ACTION_REJECTED'||error?.data?.originalError?.code===4001;
export async function walletRequest(provider,method,params=[]){
 if(!provider?.request)throw Error('请在装有以太坊钱包的浏览器中打开，或使用钱包内置浏览器');
 try{return await provider.request({method,params})}catch(e){if(isRejection(e))throw Error('已在钱包中取消签名');throw e}
}
export async function selectPersonalWallet(provider,network){
 const accounts=await walletRequest(provider,'eth_requestAccounts');
 if(!accounts?.length)throw Error('钱包没有提供账户');
 const chain='0x'+Number(network.chainId).toString(16);
 if(BigInt(await walletRequest(provider,'eth_chainId'))!==BigInt(chain)){
  try{await walletRequest(provider,'wallet_switchEthereumChain',[{chainId:chain}])}
  catch(e){
   if(e?.code===4902||e?.data?.originalError?.code===4902){
    const error=Error(network.chainId===11155111?'请在钱包开启测试网络并选择 Sepolia':'请在钱包添加网络，链 ID 为 '+network.chainId+(network.localRpcUrl?'，RPC 为 '+network.localRpcUrl:''));
    error.code='RAINPORT_UNKNOWN_NETWORK';
    throw error;
   }
   throw e;
  }
 }
 const address=getAddress(accounts[0]);
 await assertWallet(provider,network,address);
 return address;
}
export async function visibleWallet(provider,network){
 if(!provider?.request||!network)return '访客';
 try{
  const [accounts,chain]=await Promise.all([walletRequest(provider,'eth_accounts'),walletRequest(provider,'eth_chainId')]);
  if(!accounts?.length||BigInt(chain)!==BigInt(network.chainId))return '访客';
  await assertLedger(provider,network);return getAddress(accounts[0]);
 }catch{return '访客'}
}
async function assertWallet(provider,network,address){
 const [chain,accounts]=await Promise.all([walletRequest(provider,'eth_chainId'),walletRequest(provider,'eth_accounts')]);
 if(BigInt(chain)!==BigInt(network.chainId))throw Error('钱包网络已切换，请连接正确的链并重新核对订单');
 if(!accounts.length||getAddress(accounts[0])!==address)throw Error('当前钱包账户已改变，请重新连接');
 await assertLedger(provider,network);
}
async function assertLedger(provider,network){
 if(!network.genesisHash||!network.checkpoint?.hash)throw Error('游戏节点未提供区块校验信息，请刷新页面');
 const [genesis,checkpoint]=await Promise.all(['0x0','0x'+network.checkpoint.number.toString(16)].map(height=>walletRequest(provider,'eth_getBlockByNumber',[height,false])));
 if(genesis?.hash!==network.genesisHash||checkpoint?.hash!==network.checkpoint.hash)throw Error('钱包连接的账本与游戏不同'+(network.localRpcUrl?'，请将钱包 RPC 设为 '+network.localRpcUrl:'，请检查网络并等待节点同步'));
}
export async function signRaceLogin(provider,network,address,message){
 await assertWallet(provider,network,address);
 return walletRequest(provider,'personal_sign',[hexlify(toUtf8Bytes(message)),address]);
}
export async function paymentAllowance(provider,network,contracts,address){
 await assertWallet(provider,network,address);
 const result=await walletRequest(provider,'eth_call',[{to:contracts.Credits,data:token.encodeFunctionData('allowance',[address,contracts.Archive])},'latest']);
 return token.decodeFunctionResult('allowance',result)[0];
}
export async function sendWalletAction(provider,network,contracts,address,fn,args){
 await assertWallet(provider,network,address);
 const approval=fn==='approveCR';
 if(approval&&(!Number.isSafeInteger(args[0])||args[0]<0))throw Error('CR 授权额度无效');
 const shop=fn==='applySticker'&&contracts.StickerCases?'StickerCases':cosmeticMethods[fn];
 if(shop&&!contracts[shop])throw Error('当前网络尚未部署该外观合约');
 const data=shop?cosmeticShop.encodeFunctionData(fn,args):approval?token.encodeFunctionData('approve',[contracts.Archive,args[0]]):market.encodeFunctionData(fn,args);
 const hash=await walletRequest(provider,'eth_sendTransaction',[{from:address,to:shop?contracts[shop]:approval?contracts.Credits:contracts.Archive,data,chainId:'0x'+network.chainId.toString(16)}]);
 if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('钱包未返回有效的交易哈希');
 return hash;
}

import {getAddress,hexlify,Interface,toUtf8Bytes} from 'ethers';
import {GRID_CHAIN_ID,LEGACY_CHAIN_ID,RAINPORT_CHAIN_ID} from './local-network.mjs';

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
const supplies=new Interface(['function openFinish(bytes32)','function openSupply(uint256)','function wrapSticker(bytes32)',
 'function quoteSupply(uint256,uint256,uint256)','function buySupply(uint256,address,uint256)']);
const errorCodes=e=>[e?.code,e?.data?.code,e?.data?.originalError?.code].map(String);
const isRejection=error=>errorCodes(error).some(code=>code==='4001'||code==='ACTION_REJECTED');
const unknownChain=e=>errorCodes(e).includes('4902');
const walletError=(code,message)=>Object.assign(Error(message),{code});
const networkName=chain=>chain===RAINPORT_CHAIN_ID?'弯道档案装配链':chain===GRID_CHAIN_ID?'弯道档案旧版联机链':'弯道档案开发链';
export async function walletRequest(provider,method,params=[]){
 if(!provider?.request)throw Error('请在装有以太坊钱包的浏览器中打开，或使用钱包内置浏览器');
 try{return await provider.request({method,params})}catch(e){
  if(isRejection(e))throw Error(method==='eth_requestAccounts'||method==='wallet_requestPermissions'?'已在钱包中取消账户授权':method==='wallet_addEthereumChain'||method==='wallet_switchEthereumChain'?'已在钱包中取消网络设置':'已在钱包中取消签名');
  const message=[e?.message,e?.data?.originalError?.message].filter(Boolean).join(' ');
  if(errorCodes(e).includes('4100')||/has not been authorized by the user/i.test(message)){
   throw Object.assign(Error('MetaMask 尚未授权游戏使用当前账户。请在钱包确认连接并签署车手登录。'),{code:'RAINPORT_WALLET_UNAUTHORIZED'});
  }
  if(method==='wallet_addEthereumChain'&&/nativeCurrency\.symbol does not match currency symbol/i.test(message)){
   throw Object.assign(Error('钱包里已有其他网络占用游戏链 ID '+Number(params[0].chainId)+'。请核对所连的游戏服务，保留原有网络设置。'),{code:'RAINPORT_EXISTING_NETWORK'});
  }
  if(/RPC endpoint returned too many errors/i.test(message)){
   const match=message.match(/retrying in ([\d.]+) minutes?/i);
   const seconds=match?Math.ceil(Number(match[1])*60):0;
   throw Object.assign(Error('MetaMask 已暂停向当前 RPC 发送请求。'+(seconds?'钱包提示约 '+seconds+' 秒后可重试。':'')),{code:'RAINPORT_RPC_BACKOFF'});
  }
  if(errorCodes(e).includes('-32002')&&(/pending|already processing|already.*request|已有请求|处理中/i.test(message)||/^(wallet_addEthereumChain|wallet_switchEthereumChain|wallet_requestPermissions|eth_requestAccounts)$/.test(method)))throw Object.assign(Error('MetaMask 里已有请求等待处理，请打开钱包弹窗查看。'),{code:'RAINPORT_WALLET_PENDING'});
  if(errorCodes(e).some(code=>['4900','4901'].includes(code))||/Failed to fetch|could not fetch chain id|Failed to fetch chain id|ECONNREFUSED|network request failed|connection error|unable to connect|ETIMEDOUT/i.test(message))
   throw walletError('RAINPORT_RPC_UNREACHABLE','MetaMask 暂时无法访问当前网络的 RPC。请核对钱包里选中的网络及 RPC 地址。');
  throw e;
 }
}
export function canAddLocalNetwork(network){
 return [RAINPORT_CHAIN_ID,GRID_CHAIN_ID,LEGACY_CHAIN_ID].includes(network?.chainId)&&!network.external&&!network.codespace&&
  /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(network.localRpcUrl)&&
  (!globalThis.location||['127.0.0.1','localhost','[::1]'].includes(globalThis.location.hostname));
}
async function switchNetwork(provider,network,chain,canConfigure){
 try{await walletRequest(provider,'wallet_switchEthereumChain',[{chainId:chain}]);}
 catch(error){
  if(!unknownChain(error))throw error;
  if(!canConfigure){
   throw walletError('RAINPORT_UNKNOWN_NETWORK',network.chainId===11155111?'请在钱包启用并选择 Sepolia 测试网。':
    '请在钱包添加游戏网络，链 ID '+network.chainId+(network.localRpcUrl?'，RPC '+network.localRpcUrl+'。':'。'));
  }
  await addLocalNetwork(provider,network,chain);
  if(BigInt(await walletRequest(provider,'eth_chainId'))!==BigInt(chain))
   await walletRequest(provider,'wallet_switchEthereumChain',[{chainId:chain}]);
 }
}
function addLocalNetwork(provider,network,chain){
 return walletRequest(provider,'wallet_addEthereumChain',[{chainId:chain,chainName:networkName(network.chainId),
  nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:[network.localRpcUrl]}]);
}

export async function selectPersonalWallet(provider,network,{configureLocal=false,repairRpc=false}={}){
 const chain='0x'+Number(network.chainId).toString(16);
 const canConfigure=configureLocal&&canAddLocalNetwork(network);
 if((configureLocal||repairRpc)&&!canConfigure)throw Error('当前游戏入口不提供本机网络配置。');
 if(repairRpc)await addLocalNetwork(provider,network,chain);
 const current=await walletRequest(provider,'eth_chainId').catch(error=>{
  if(canConfigure&&['RAINPORT_RPC_BACKOFF','RAINPORT_RPC_UNREACHABLE'].includes(error.code))return null;
  throw error;
 });
 if(current===null||BigInt(current)!==BigInt(chain)){
  try{await switchNetwork(provider,network,chain,canConfigure);}
  catch(error){
   if(error.code!=='RAINPORT_WALLET_UNAUTHORIZED')throw error;
   await walletRequest(provider,'eth_requestAccounts');
   await switchNetwork(provider,network,chain,canConfigure);
  }
 }
 // Read-only account discovery reuses a previous permission grant.
 let accounts=await walletRequest(provider,'eth_accounts').catch(error=>{
  if(error.code==='RAINPORT_WALLET_UNAUTHORIZED')return [];
  throw error;
 });
 if(!accounts?.length)accounts=await walletRequest(provider,'eth_requestAccounts');
 if(!accounts?.length)throw Error('MetaMask 没有提供当前账户。请先解锁钱包。');
 const address=getAddress(accounts[0]);
 await assertWallet(provider,network,address);
 return address;
}
export async function visibleWallet(provider,network,{strict=false}={}){
 if(!provider?.request||!network)return '访客';
 try{
  const accounts=await walletRequest(provider,'eth_accounts');
  if(!accounts?.length)return '访客';
  const address=getAddress(accounts[0]);
  await assertWallet(provider,network,address,accounts);
  return address;
 }catch(error){if(strict)throw error;return '访客';}
}
export async function reauthorizeWallet(provider,network,address){
 const chain=await walletRequest(provider,'eth_chainId');
 if(BigInt(chain)!==BigInt(network.chainId))throw walletError('RAINPORT_WRONG_CHAIN','请在 MetaMask 切换回游戏网络，再重新授权。');
 await assertLedger(provider,network);
 try{await walletRequest(provider,'wallet_requestPermissions',[{eth_accounts:{}}]);}
 catch(error){
  if(!errorCodes(error).some(code=>code==='4200'||code==='-32601'))throw error;
  await walletRequest(provider,'eth_requestAccounts');
 }
 await assertWallet(provider,network,address);
}
async function assertWallet(provider,network,address,knownAccounts){
 const [chain,accounts]=await Promise.all([walletRequest(provider,'eth_chainId'),knownAccounts??walletRequest(provider,'eth_accounts')]);
 if(BigInt(chain)!==BigInt(network.chainId))throw walletError('RAINPORT_WRONG_CHAIN','MetaMask 当前选中的网络与游戏不同。请切换到链 ID '+network.chainId+'。');
 if(!accounts?.length)throw walletError('RAINPORT_WALLET_UNAUTHORIZED','MetaMask 尚未授权游戏使用当前账户。');
 if(getAddress(accounts[0])!==address)throw walletError('RAINPORT_ACCOUNT_CHANGED','MetaMask 当前账户已切换，请重新连接后发车。');
 await assertLedger(provider,network);
}
async function assertLedger(provider,network){
 if(!network.genesisHash||!network.checkpoint?.hash)throw Error('游戏节点未提供区块校验信息，请刷新页面');
 const [genesis,checkpoint]=await Promise.all(['0x0','0x'+network.checkpoint.number.toString(16)].map(height=>walletRequest(provider,'eth_getBlockByNumber',[height,false])));
 if(!genesis?.hash||genesis.hash.toLowerCase()!==network.genesisHash.toLowerCase())
  throw walletError('RAINPORT_LEDGER_MISMATCH','MetaMask 当前连接的是另一份账本。'+(network.localRpcUrl?'请核对 RPC '+network.localRpcUrl+'。':'请检查所选网络。'));
 if(!checkpoint?.hash)throw walletError('RAINPORT_RPC_SYNCING','钱包 RPC 暂未读到游戏的确认区块。请稍后重试。');
 if(checkpoint.hash.toLowerCase()!==network.checkpoint.hash.toLowerCase())
  throw walletError('RAINPORT_LEDGER_MISMATCH','同一链 ID 下的区块不一致。请核对 MetaMask 正在使用的 RPC。');
}
export async function signRaceLogin(provider,network,address,message){
 await assertWallet(provider,network,address);
 return walletRequest(provider,'personal_sign',[hexlify(toUtf8Bytes(message)),address]);
}
export async function paymentAllowance(provider,network,contracts,address,spender=contracts.Archive){
 await assertWallet(provider,network,address);
 const result=await walletRequest(provider,'eth_call',[{to:contracts.Credits,data:token.encodeFunctionData('allowance',[address,spender])},'latest']);
 return token.decodeFunctionResult('allowance',result)[0];
}
export async function sendWalletAction(provider,network,contracts,address,fn,args){
 await assertWallet(provider,network,address);
 const approval=fn==='approveCR'||fn==='approveSupplies';
 if(approval&&(!Number.isSafeInteger(args[0])||args[0]<0))throw Error('CR 授权额度无效');
 const supply=supplies.hasFunction(fn);
 const shop=supply?'RewardCases':fn==='applySticker'&&contracts.StickerCases?'StickerCases':cosmeticMethods[fn];
 if(shop&&!contracts[shop])throw Error('当前网络尚未部署该外观合约');
 const data=shop?(supply?supplies:cosmeticShop).encodeFunctionData(fn,args):approval?token.encodeFunctionData('approve',[fn==='approveSupplies'?contracts.RewardCases:contracts.Archive,args[0]]):market.encodeFunctionData(fn,args);
 const transaction={from:address,to:shop?contracts[shop]:approval?contracts.Credits:contracts.Archive,data};
 if(supply){
  const estimate=BigInt(await walletRequest(provider,'eth_estimateGas',[transaction]));
  transaction.gas='0x'+((estimate*12n+9n)/10n).toString(16);
 }
 const hash=await walletRequest(provider,'eth_sendTransaction',[{...transaction,chainId:'0x'+network.chainId.toString(16)}]);
 if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('钱包未返回有效的交易哈希');
 return hash;
}

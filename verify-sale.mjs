import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Contract, Interface, JsonRpcProvider, getAddress, isHexString, toBeHex} from 'ethers';

const marketAbi=[
  'function credits() view returns(address)',
  'function treasury() view returns(address)',
  'function order(uint) view returns(tuple(uint8 kind,uint8 status,address maker,address buyer,uint key,uint price,uint paid,uint expiry,uint soldAt,uint linked,uint[4] ids))',
  'event Opened(uint indexed id,address indexed maker,uint8 kind,uint price,uint[4] ids)',
  'event Filled(uint indexed id,address indexed seller,address indexed buyer,uint price,uint fee,uint[4] ids)',
  'event Transfer(address indexed from,address indexed to,uint indexed tokenId)',
];
const marketInterfaces=[marketAbi,marketAbi.map(line=>line.replaceAll('uint[4]','uint[7]'))].map(abi=>new Interface(abi));
const creditEvents=new Interface(['event Transfer(address indexed from,address indexed to,uint value)']);
const transfer=creditEvents.getEvent('Transfer').topicHash;
const check=(condition,message)=>{if(!condition)throw Error(message)};
const equalIds=(left,right)=>left.length===right.length&&left.every((n,i)=>n===right[i]);
const logArgs=(iface,log)=>iface.parseLog(log).args;
const events=(receipt,address,topic)=>receipt.logs.filter(l=>l.address===address&&l.topics[0]===topic);

async function canonicalReceipt(provider,hash){
  const receipt=await provider.getTransactionReceipt(hash);
  check(receipt,'找不到交易回执');
  check(receipt.status===1,'交易执行失败');
  const block=await provider.getBlock(receipt.blockNumber);
  check(block?.hash===receipt.blockHash,'回执所在区块已脱离当前链');
  return receipt;
}
function payments(receipt,credits){
  return events(receipt,credits,transfer).map(log=>{
    const fields=logArgs(creditEvents,log);
    return {from:fields.from,to:fields.to,amount:fields.value.toString()};
  });
}
function comparePayments(actual,expected){
  check(actual.length===expected.length&&actual.every((a,i)=>{
    const e=expected[i];return a.from===e.from&&a.to===e.to&&a.amount===e.amount;
  }),'CR 划转日志与订单应付、手续费或托管金额不符');
}

// Indexed Opened id is unique. Search backwards in bounded RPC pages, including for
// standing bids whose deposit was collected before this particular settlement.
async function findOpening(provider,archive,id,end,earliestTime,opened){
  const topics=[opened,toBeHex(id,32)];
  let span=1024;
  while(end>=0){
    const start=Math.max(0,end-span+1);
    let logs;
    try{logs=await provider.getLogs({address:archive,topics,fromBlock:start,toBlock:end});}
    catch(error){
      if(span===1||!/range|limit|block span|too many|too large|too wide/i.test(error.info?.error?.message??error.message))throw error;
      span=Math.max(1,Math.floor(span/2));continue;
    }
    if(logs.length){
      check(logs.length===1,'同一订单存在多条创建记录');
      return canonicalReceipt(provider,logs[0].transactionHash);
    }
    if((await provider.getBlock(start))?.timestamp<earliestTime)break;
    end=start-1;
  }
  throw Error('无法找到求购订单的托管交易');
}

/** Verify one Archive settlement on a user-supplied Ethereum RPC, independently of the game. */
export async function verifySale(rpc,expectedChain,archiveAddress,hash){
  const address=getAddress(archiveAddress);
  const chainId=BigInt(expectedChain);
  check(chainId>0n&&isHexString(hash,32),'请输入有效的链 ID 和 32 字节交易哈希');
  check(['http:','https:'].includes(new URL(rpc).protocol),'RPC 需要 HTTP 或 HTTPS 地址');
  const provider=new JsonRpcProvider(rpc);
  try{
    check((await provider.getNetwork()).chainId===chainId,'RPC 链 ID 与预期不符');
    const receipt=await canonicalReceipt(provider,hash);
    const matches=marketInterfaces.flatMap(iface=>events(receipt,address,iface.getEvent('Filled').topicHash).map(log=>({iface,log})));
    check(matches.length===1,'该回执必须恰好包含指定市场的一笔 Filled 成交');
    const {iface:archiveEvents,log:saleLog}=matches[0];
    const opened=archiveEvents.getEvent('Opened').topicHash;
    const sale=logArgs(archiveEvents,saleLog);
    const historic={blockTag:receipt.blockNumber};
    const archive=new Contract(address,archiveEvents,provider);
    const [order,credits,treasury]=await Promise.all([
      archive.order(sale.id,historic),archive.credits(historic),archive.treasury(historic),
    ]);
    const ids=Array.from(sale.ids).filter(n=>n!==0n);
    const bundle=order.kind===3n;
    check([1n,2n,3n].includes(order.kind)&&ids.length===(bundle?sale.ids.length:1)&&new Set(ids).size===ids.length,
      '交付编号与订单种类不符');
    check(equalIds(Array.from(sale.ids),Array.from(order.ids))&&order.status===2n&&order.maker===sale.seller&&
      order.buyer===sale.buyer&&order.paid===sale.price&&sale.fee===sale.price*2n/100n,'成交事件与链上订单不符');
    const deliveries=events(receipt,address,transfer);
    check(deliveries.length===ids.length&&deliveries.every((log,i)=>{
      const nft=logArgs(archiveEvents,log);
      return log.index<saleLog.index&&nft.from===sale.seller&&nft.to===sale.buyer&&nft.tokenId===ids[i];
    }),'ERC-721 过户事件与交付清单不符');

    const sellerNet=sale.price-sale.fee,expected=[];
    const add=(from,to,amount)=>{if(amount)expected.push({from,to,amount:amount.toString()});};
    let funding=null;
    if(order.linked!==0n){
      const bid=await archive.order(order.linked,historic);
      check(order.kind===1n&&bid.kind===4n&&bid.status===2n&&bid.linked===sale.id&&bid.maker===sale.buyer&&
        bid.paid===sale.price&&bid.price>=sale.price&&bid.key===order.key&&bid.ids[0]===ids[0],'求购订单与卖单不匹配');
      const hasOpening=r=>events(r,address,opened).some(l=>{
        const e=logArgs(archiveEvents,l);
        return e.id===order.linked&&e.kind===4n&&e.maker===sale.buyer&&e.price===bid.price;
      });
      const sameTx=hasOpening(receipt);
      const deposit=sameTx?receipt:await findOpening(provider,address,order.linked,receipt.blockNumber,Number(bid.expiry)-30*86400,opened);
      check(hasOpening(deposit),'找不到对应的求购创建事件');
      if(sameTx)add(sale.buyer,address,bid.price);
      else comparePayments(payments(deposit,credits),[{from:sale.buyer,to:address,amount:bid.price.toString()}]);
      add(address,sale.seller,sellerNet);add(address,treasury,sale.fee);
      const returned=bid.price-sale.price;
      add(address,sale.buyer,returned);
      funding={bid:order.linked.toString(),deposit:bid.price.toString(),refunded:returned.toString(),
        depositTransaction:deposit.hash,depositBlock:deposit.blockNumber};
    }else{
      check(order.price===sale.price,'直接购买价格与卖单不符');
      add(sale.buyer,sale.seller,sellerNet);add(sale.buyer,treasury,sale.fee);
    }
    comparePayments(payments(receipt,credits),expected);
    check((await provider.getBlock(receipt.blockNumber))?.hash===receipt.blockHash,'验单期间区块发生重组，请重试');
    return {chainId:chainId.toString(),archive:address,credits,treasury,transaction:receipt.hash,
      block:receipt.blockNumber,blockHash:receipt.blockHash,status:receipt.status,
      order:sale.id.toString(),kind:['','同款','编号','整车'][Number(order.kind)],
      seller:sale.seller,buyer:sale.buyer,price:sale.price.toString(),fee:sale.fee.toString(),
      sellerNet:sellerNet.toString(),assetIds:ids.map(String),payments:expected,escrow:funding};
  }finally{provider.destroy();}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  if(args.length===1&&args[0]==='--help')console.log('node verify-sale.mjs <RPC> <链ID> <Archive合约地址> <交易哈希>');
  else if(args.length!==4){console.error('用法：node verify-sale.mjs <RPC> <链ID> <Archive合约地址> <交易哈希>');process.exitCode=1;}
  else try{console.log(JSON.stringify(await verifySale(...args),null,2));}
  catch(error){console.error('验单失败 · '+(error.shortMessage??error.message));process.exitCode=1;}
}

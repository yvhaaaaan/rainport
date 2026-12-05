import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {verifySale} from './verify-sale.mjs';

process.env.RAINPORT_LEDGER='evm';
delete process.env.RAINPORT_RPC_URL;
process.env.RAINPORT_DATA=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-external-receipt-'));
process.env.RPC_PORT='0';process.env.PORT='0';
const {launch}=await import('./server.mjs');
const h=await launch({showcase:false,seedMarket:true});
const rpc='http://127.0.0.1:'+h.node.address().port;
const archive=await h.arc.getAddress();
const run=promisify(execFile);
const report={chainId:h.network.chainId,archive,checks:[]};
try{
  const directly=hash=>verifySale(rpc,h.network.chainId,archive,hash);
  await h.op('A','list',[3,1,500,h.expiry()]);
  const carOrder=await h.arc.orderCount();
  const bought=await h.op('B','buy',[carOrder,500]);
  const cli=fileURLToPath(new URL('./verify-sale.mjs',import.meta.url));
  const {stdout}=await run(process.execPath,[cli,rpc,String(h.network.chainId),archive,bought.hash]);
  const bundle=JSON.parse(stdout);
  assert.deepEqual(bundle.assetIds,['1','2','7','4']);
  assert.deepEqual([bundle.price,bundle.fee,bundle.sellerNet],['500','10','490']);
  assert.equal(bundle.kind,'整车');assert.equal(bundle.escrow,null);
  assert.equal(bundle.buyer,h.wallets.B);
  assert.deepEqual(await Promise.all(bundle.assetIds.map(id=>h.arc.ownerOf(id))),Array(4).fill(h.wallets.B));
  report.checks.push({check:'独立 CLI 通过 RPC 验证 500 CR 整车付款、手续费、卖家净额与四个 ERC-721 过户',proof:bundle});

  const newBid=await h.op('B','bid',[16,75,h.expiry()]);
  const buy=await directly(newBid.hash);
  assert.deepEqual([buy.price,buy.fee,buy.sellerNet,buy.escrow.deposit,buy.escrow.refunded],['58','1','57','75','17']);
  assert.deepEqual(buy.assetIds,['14']);
  assert.equal(buy.escrow.depositTransaction,newBid.hash);
  report.checks.push({check:'新求购跨价成交，验证同笔托管和 17 CR 差额退款',proof:buy});

  const sellNow=await h.op('B','list',[1,14,40,h.expiry()]);
  const sell=await directly(sellNow.hash);
  assert.deepEqual([sell.price,sell.fee,sell.sellerNet,sell.escrow.deposit,sell.escrow.refunded],['46','0','46','46','0']);
  assert.notEqual(sell.escrow.depositTransaction,sellNow.hash);
  assert.ok(sell.escrow.depositBlock<sell.block);
  assert.deepEqual(sell.assetIds,['14']);
  report.checks.push({check:'按已挂求购价出售，查回原托管回执与实际付款',proof:sell});

  // Verify the earlier sale again after the very same NFT has changed hands.
  assert.deepEqual(await directly(newBid.hash),buy);
  await assert.rejects(()=>verifySale(rpc,1,archive,bought.hash),/链 ID/);
  await assert.rejects(()=>verifySale(rpc,h.network.chainId,h.meta.Credits,bought.hash),/Filled/);
  let rejected;
  try{await h.op('C','buy',[carOrder,500],undefined,{gasLimit:500000n});}
  catch(error){rejected=error.receipt;}
  assert.equal(rejected.status,0);
  await assert.rejects(()=>directly(rejected.hash),/交易执行失败/);
  report.checks.push({check:'可验前次成交，拒绝错误网络、错误市场和回退交易',revertedHash:rejected.hash});
  const file=fileURLToPath(new URL('./evidence/ethereum-independent-sale.json',import.meta.url));
  fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
  console.log(report.checks.map(x=>x.check).join('\n')+'\n'+file);
}finally{await h.stop();}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {ethers} from 'ethers';
import {botPilot} from './physics.mjs';
import {runInputs} from './evm-rules.mjs';
import {digestJSON,verifyProof} from './evm-proof.mjs';

const base=fs.mkdtempSync(path.join(os.tmpdir(),'rainport-proof-test-'));
const root=fileURLToPath(new URL('.',import.meta.url));
const tempPort=net.createServer();await new Promise(resolve=>tempPort.listen(0,'127.0.0.1',resolve));
process.env.PORT=String(tempPort.address().port);await new Promise(resolve=>tempPort.close(resolve));
process.env.RAINPORT_DATA=path.join(base,'node');process.env.RAINPORT_PROOF_BACKUP=path.join(base,'independent-archive');
process.env.RAINPORT_LEDGER='evm';process.env.RPC_PORT='0';delete process.env.RAINPORT_RPC_URL;
const h=await (await import('./server.mjs')).launch({showcase:false});
try{
  const grid=await h.start('A',1,false,'rally','quarry');
  const clock=Date.now;let now=grid.ms,frame=grid;
  try{Date.now=()=>now;while(!frame.done&&now<grid.ms+240000){frame=h.drive('A',grid.id,botPilot(h.runs.A));now+=100;}}finally{Date.now=clock;}
  assert.ok(frame.done);
  await h.node.provider.request({method:'evm_increaseTime',params:[Math.ceil(frame.t)+3]});
  const record=await h.finish('A',grid.id);
  const url='http://127.0.0.1:'+process.env.PORT+'/proof/'+grid.id;
  const page=await fetch(url);assert.equal(page.status,200);assert.match(await page.text(),/发车规则与本次复算均已核对/);
  const backup=await (await fetch(url+'/bundle.json')).json();
  const file=path.join(base,'race.json');fs.writeFileSync(file,JSON.stringify(backup));
  const rpc='http://127.0.0.1:'+h.node.address().port;
  const expected=JSON.parse((await promisify(execFile)(process.execPath,[path.join(root,'verify-evm.mjs'),file,rpc,String(h.network.chainId),h.meta.Archive])).stdout);
  assert.equal(expected.verified,true);assert.equal(expected.rulesLocked,true);
  assert.equal(expected.totalMs,Math.round(record.total*1000));assert.equal(expected.rank,record.rank);
  assert.equal(expected.randomness.ready,true);
  const rules=Buffer.from(await(await fetch(url+'/rules.mjs')).arrayBuffer());
  assert.equal(ethers.keccak256(rules),backup.replay.rules.verifier);
  const changed=structuredClone(backup);changed.summary.total+=1;
  await assert.rejects(verifyProof(changed,h.provider,h.meta.Archive,h.network.chainId),/摘要不符/);
  await assert.rejects(verifyProof(backup,h.provider,h.meta.Credits,h.network.chainId),/地址不匹配/);
  const bad=structuredClone(backup.replay);bad.inputs=bad.inputs.filter(row=>!row[1]);
  assert.throws(()=>runInputs(backup.summary,bad),/复算/);
  // Simulate the primary copy becoming unavailable only inside this test's own new directory.
  fs.renameSync(path.join(process.env.RAINPORT_DATA,grid.id+'.json'),path.join(base,'unavailable-primary.json'));
  fs.renameSync(path.join(process.env.RAINPORT_DATA,'proof-archive'),path.join(base,'unavailable-primary-archive'));
  const restored=await (await fetch(url+'/bundle.json')).json();assert.deepEqual(restored,backup);
  assert.equal(digestJSON(await h.replay(grid.id)),record.replayHash);
  assert.equal((await fetch(url+'/rules.mjs')).status,200);
  const receipts=await Promise.all(record.tx.map(async hash=>{const r=await h.receipt(hash);return {hash,block:Number(r.blockNumber),status:Number(r.status)};}));
  const report={network:'隔离本地 EVM，驾驶策略输入和加速验收时钟',checks:['从链上固定的发车规则和原始输入复算名次、分段、毫秒用时','独立命令行读取指定节点并验证奖品抽取','拒绝修改成绩、删除输入和错误的合约地址','独立备份恢复缺失的主文件与验证程序'],race:grid.id,...expected,receipts};
  const dest=process.argv[2];if(dest)fs.writeFileSync(dest,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{await h.stop();}

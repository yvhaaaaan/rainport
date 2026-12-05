import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {ledgerDirectory,runtimeIdentity} from './local-service.mjs';
const port = Number(process.env.PORT || 8790);
const address = 'http://127.0.0.1:' + port;
const root=path.dirname(fileURLToPath(import.meta.url));
const directory=ledgerDirectory(root);
const requested=runtimeIdentity(root,directory);
async function runningService(){
  try{return await fetch(address+'/api/runtime',{signal:AbortSignal.timeout(1800)})}
  catch(error){
    if(error.cause?.code==='ECONNREFUSED')return null;
    throw Error('游戏端口 '+port+' 有服务但未响应。请确认该端口的进程状态。');
  }
}
async function rpcStopped(url){
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(url??''))return true;
  try{await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(1200)});return false;}
  catch(error){return error.cause?.code==='ECONNREFUSED';}
}
async function alreadyPlaying() {
  const res=await runningService();
  if(!res)return false;
  if(res.headers.get('x-rainport-mode')!=='ethereum-multiplayer')throw Error('端口 '+port+' 已被其他服务使用。');
  if(!res.ok)throw Error('端口 '+port+' 仍运行不支持自动切换的旧版游戏。关闭旧版启动窗口后，再打开本版。');
  const active=await res.json();
  if(active.instance!==requested.instance)throw Error('端口 '+port+' 已有另一个账本在运行。请先退出该游戏服务。');
  if(active.revision===requested.revision&&active.settings===requested.settings)return true;
  if(!active.restartable)throw Error('当前服务由其他启动方式管理。请先停止旧服务，再启动新版。');
  const token=fs.readFileSync(path.join(directory,'local-restart-token'),'utf8');
  const reply=await fetch(address+'/api/runtime/restart',{method:'POST',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
  if(reply.status===409)throw Error('仍有比赛在进行。完赛后再启动新版，当前比赛会继续运行。');
  if(reply.status!==202)throw Error('旧版服务未接受重启，请关闭旧版启动窗口。');
  for(let i=0;i<60;i++){
    await delay(250);
    if(!await runningService()&&await rpcStopped(active.localRpcUrl))return false;
  }
  throw Error('旧版服务正在退出，请稍后再次启动。');
}
function openGame() {
  if (process.platform !== 'win32' || process.env.RAINPORT_OPEN_BROWSER === '0') return;
  // Only the local port is configurable.
  const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', address],
                      {detached: true, stdio: 'ignore', windowsHide: true});
  child.unref();
}
if (await alreadyPlaying()) {
  openGame();
} else {
  console.log('正在启动《弯道档案》多人联机。首次本地启动会部署合约。');
  const {launch} = await import('./server.mjs');
  const instance = await launch({allowLocalRestart:true});
  openGame();
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    await instance.stop();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

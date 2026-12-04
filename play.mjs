import {spawn} from 'node:child_process';
const port = Number(process.env.PORT || 8790);
const address = 'http://127.0.0.1:' + port;
async function alreadyPlaying() {
  let res;
  try {
    res = await fetch(address, {signal: AbortSignal.timeout(1800)});
  } catch { return false; }
  if (!res.ok || !(await res.text()).includes('id="rainport"')) return false;
  if (res.headers.get('x-rainport-mode')!=='ethereum-multiplayer') {
    throw Error('该端口仍在运行旧版游戏。请结束旧进程后启动以太坊多人版。');
  }
  return true;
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
  console.log('正在启动《弯道档案》多人联机。首次本地启动会部署合约并准备市场库存。');
  const {launch} = await import('./server.mjs');
  const instance = await launch();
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

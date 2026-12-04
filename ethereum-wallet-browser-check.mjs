import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';

// Test-only transport. Wallet signing stays in the test process and only RPC responses enter Chrome.
async function withWalletScreen({url,profile,provider},test){
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=spawn(chrome,['--headless=new','--no-first-run','--disable-background-timer-throttling',
  '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 const deadline=async(check,name,timeout=30000,interval=80)=>{
  const end=Date.now()+timeout;
  while(Date.now()<end){if(await check())return;await delay(interval)}
  throw Error('浏览器验收超时 · '+name);
 };
 let ws;
 try{
  const endpoint=path.join(profile,'DevToolsActivePort');await deadline(()=>fs.existsSync(endpoint),'打开浏览器');
  const port=fs.readFileSync(endpoint,'utf8').split(/\s+/)[0];
  const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  const pending=new Map(),exceptions=[];let sequence=0;
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}))});
  ws.onmessage=async({data})=>{
   const m=JSON.parse(data);
   if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
   if(pending.has(m.id)){const [ok,fail]=pending.get(m.id);pending.delete(m.id);if(m.error)fail(Error(m.error.message));else ok(m.result);return}
   if(m.method!=='Runtime.bindingCalled')return;
   const req=JSON.parse(m.params.payload);let result,error;
   try{result=await provider.request(req)}catch(e){error={message:e.message,code:e.code}}
   await call('Runtime.evaluate',{contextId:m.params.executionContextId,expression:'window.replyWallet('+JSON.stringify({id:req.id,result,error})+')'}).catch(()=>{});
  };
  await call('Page.enable');await call('Runtime.enable');await call('Runtime.addBinding',{name:'walletRPC'});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
   let n=0;const outstanding=new Map();
   window.replyWallet=({id,result,error})=>{const [ok,fail]=outstanding.get(id);outstanding.delete(id);if(error)fail(Object.assign(Error(error.message),{code:error.code}));else ok(result)};
   const listeners=new Map();
   const metamask={
    on(event,callback){listeners.set(event,callback)},
    removeListener(event,callback){if(listeners.get(event)===callback)listeners.delete(event)},
    async request({method,params=[]}){
     if(method==='eth_chainId'&&!sessionStorage.getItem('qa-network-ready'))return '0x1';
     if(method==='wallet_switchEthereumChain')throw Object.assign(Error('Unrecognized chain'),{code:4902});
     if(method==='eth_accounts'&&sessionStorage.getItem('qa-wallet-locked'))return [];
     return new Promise((ok,fail)=>{const id=++n;outstanding.set(id,[ok,fail]);walletRPC(JSON.stringify({id,method,params}))});
    }
   };
   window.qaNetworkReady=()=>sessionStorage.setItem('qa-network-ready','1');
   window.qaLockWallet=()=>{
    sessionStorage.setItem('qa-wallet-locked','1');
    listeners.get('accountsChanged')?.([]);
   };
   window.otherWalletCalls=0;
   window.ethereum={isMetaMask:true,request:()=>{window.otherWalletCalls++;return Promise.reject(Error('Another wallet is installed'))}};
   addEventListener('eip6963:requestProvider',()=>{
    dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{
     info:{uuid:'76c83888-f8d3-47ff-bc1b-9498c55548af',name:'Other Wallet',icon:'data:image/png;base64,AA==',rdns:'example.wallet'},
     provider:window.ethereum}}));
    dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{
     info:{uuid:'e72ee599-4ed6-4860-8344-4f0e0302618f',name:'MetaMask',icon:'data:image/png;base64,AA==',rdns:'io.metamask'},
     provider:metamask}}));
   });
  `});
  const js=async(expression)=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  const click=async name=>deadline(()=>js('(()=>{const b=Array.from(document.querySelectorAll("button")).find(b=>b.textContent==='+JSON.stringify(name)+'&&!b.disabled);if(!b)return false;b.click();return true})()'),name);
  await call('Page.navigate',{url});
  await deadline(()=>js('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent==="连接 MetaMask")'),'发车区显示 MetaMask');
  return await test({call,js,click,deadline,exceptions});
 }finally{ws?.close();browser.kill()}
}
export function checkWalletScreen(options){
 const {provider,address,allowance,rpcUrl}=options;
 return withWalletScreen(options,async({call,js,click,deadline})=>{
  await click('钱包');await click('连接 MetaMask');
  await deadline(()=>js('(()=>{const text=document.querySelector(".dialog")?.textContent;return text?.includes("选择游戏网络")&&text.includes("31337")&&text.includes('+JSON.stringify(rpcUrl)+')})()'),'提示本地测试链参数');
  await js('window.qaNetworkReady()');await click('重新连接');
  await deadline(()=>js('document.querySelector("main h2")?.textContent==="MetaMask 钱包" && document.querySelector("main").textContent.includes('+JSON.stringify(address)+')'),'显示独立钱包');
  assert.equal(await js('window.otherWalletCalls'),0);
  provider.rejectOnce();await click('撤销额度');await click('签署并提交');
  await deadline(()=>js('document.querySelector(".dialog")?.textContent.includes("已在钱包中取消签名")'),'拒签反馈');
  assert.equal(await allowance(),3n);
  await click('关闭');await click('撤销额度');await click('签署并提交');
  await deadline(()=>js('document.querySelector(".toast")?.textContent.includes("已确认")'),'交易确认');
  assert.equal(await allowance(),0n);
  await call('Page.reload',{ignoreCache:true});await click('钱包');
  await deadline(()=>js('document.querySelector("main h2")?.textContent==="MetaMask 钱包"'),'刷新钱包状态');
  assert.equal(await js('window.otherWalletCalls'),0);
  await js('window.qaLockWallet()');
  await deadline(()=>js('document.querySelector(".account")?.textContent.includes("访客")'),'钱包锁定后回到访客');
  return ['Chrome 双钱包注入模拟通过 EIP-6963 选中 MetaMask 接口并读取独立地址','钱包缺少游戏网络时显示准确的本地 RPC 和链 ID','钱包拒绝签名后授权额度保持 3 CR','再次签署后回执确认，CR 授权实际归零，刷新仍读取所选钱包','所选钱包锁定后退出签名状态，回到访客'];
 });
}

export async function checkMultiplayerScreens({url,dir,providers,addresses}){
 // Both Chrome processes stay open throughout the test, each with its own profile and signer.
 const ready=Promise.withResolvers(),loaded=Promise.withResolvers(),rejoined=Promise.withResolvers();
 const timeout=AbortSignal.timeout(110000);
 const wait=p=>Promise.race([p,new Promise((_,reject)=>timeout.addEventListener('abort',()=>reject(Error('双浏览器同步超时')),{once:true}))]);
 const reports=await Promise.all(providers.map((provider,seat)=>withWalletScreen(
  {url,profile:path.join(dir,'driver-'+seat),provider},async({call,js,click,deadline,exceptions})=>{
   await js('window.qaNetworkReady()');await click('连接 MetaMask');await click('多人房间');
   if(!seat){
    await click('创建房间');
    await deadline(()=>js('Boolean(document.querySelector("#room-code"))'),'生成房间码');
    ready.resolve(await js('document.querySelector("#room-code").textContent'));
   }else{
    const code=await wait(ready.promise);
    await js('document.querySelector("#join-code").value='+JSON.stringify(code));await click('加入房间');
   }
   const cockpit=async()=>deadline(()=>js('document.querySelector("#race-car")?.textContent.includes("2 人联机") && !!document.querySelector(".peer-list b")?.textContent'),'对手出现在驾驶界面');
   await cockpit();
   const peer=addresses[1-seat],label=peer.slice(0,6)+'…'+peer.slice(-4);
   assert.ok(await js('document.querySelector(".peer-list").textContent.includes('+JSON.stringify(label)+')'));
   await call('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
   await deadline(()=>js('Number(document.querySelector("#speed")?.textContent)>10'),'键盘加速');
   const speed=await js('Number(document.querySelector("#speed").textContent)');
   if(seat===0){loaded.resolve();await wait(rejoined.promise);}
   else{
    await wait(loaded.promise);
    const previous=await js('performance.timeOrigin');
    await call('Page.reload',{ignoreCache:true});
    await deadline(()=>js('performance.timeOrigin!== '+previous+' && !!document.querySelector(".raceview") && document.readyState==="complete"'),'重新打开驾驶界面');
    await cockpit();rejoined.resolve();
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
   }
   await deadline(()=>js('document.querySelector("main h2")?.textContent.includes("联机结算")'),'八车比赛完赛',220000,350);
   const claim='Array.from(document.querySelectorAll("main button")).find(b=>["读取链上奖励","查看奖励"].includes(b.textContent))';
   await deadline(()=>js('(()=>{const b='+claim+';if(!b)return false;b.click();return true})()'),'领取本场奖励');
   await click('开启奖箱');
   await deadline(()=>js('!!document.querySelector("[data-reward-result]")'),'奖箱揭晓');
   const outcome=await js('({prize:Number(document.querySelector("[data-reward-result]").dataset.rewardResult),rank:document.querySelector(".stats b").textContent,race:location.hash})');
   await call('Page.reload',{ignoreCache:true});
   await deadline(()=>js('!!document.querySelector("[data-reward-result]")'),'刷新结算');
   assert.equal(await js('Number(document.querySelector("[data-reward-result]").dataset.rewardResult)'),outcome.prize);
   assert.deepEqual(exceptions,[]);
   return {address:addresses[seat],opponent:peer,speedKmh:speed,reconnected:seat===1,...outcome};
  })));
 return {room:await ready.promise,drivers:reports,provider:'Chrome EIP-6963 测试注入，各自使用独立测试密钥签名'};
}

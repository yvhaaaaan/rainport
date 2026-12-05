import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';

// Test-only transport. Wallet signing stays in the test process and only RPC responses enter Chrome.
async function withWalletScreen({url,profile,provider,compatible=false},test){
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=spawn(chrome,['--headless=new',...(compatible?['--disable-webgl']:[]),'--no-first-run','--disable-background-timer-throttling',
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
     if(method==='personal_sign'&&window.qaRequireAccount){throw Object.assign(Error('The requested account and/or method has not been authorized by the user.'),{code:4100})}
     if(method==='wallet_requestPermissions'&&window.qaRequireAccount){
      if(JSON.stringify(params)!=='[{"eth_accounts":{}}]')throw Error('Expected account access permissions');
      window.qaReauthorized=(window.qaReauthorized||0)+1;
      if(!window.qaHoldPermission)window.qaRequireAccount=false;
      return [{parentCapability:'eth_accounts'}];
     }
     if(method==='wallet_switchEthereumChain'&&window.qaRpcPaused){window.qaRpcPaused=false;throw Object.assign(Error('RPC endpoint returned too many errors, retrying in 0.43 minutes. Consider using a different RPC endpoint.'),{code:-32002})}
     if(method==='eth_chainId'&&!sessionStorage.getItem('qa-network-ready'))return '0x1';
     if(method==='wallet_addEthereumChain'){window.qaNetworkAdded=params[0];return null}
     if(method==='wallet_switchEthereumChain'){
      if(sessionStorage.getItem('qa-network-ready'))return null;
      if(window.qaNetworkAdded?.chainId!==params[0].chainId)throw Object.assign(Error('Unrecognized chain'),{code:4902});
      window.qaRpcPaused=false;window.qaNetworkReady();return null;
     }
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
 const {provider,address,allowance,rpcUrl,chainId}=options;
 return withWalletScreen(options,async({call,js,click,deadline})=>{
  await click('钱包');await deadline(()=>js('document.querySelector("main h2")?.textContent==="钱包"'),'钱包页面已打开');await js('window.qaRpcPaused=true');await click('连接 MetaMask');
  await deadline(()=>js('document.querySelector(".dialog")?.textContent.includes("26 秒")'),'显示钱包给出的 RPC 冷却时间');
  await click('在 MetaMask 添加正确的 RPC');
  await deadline(()=>js('document.querySelector("main h2")?.textContent==="MetaMask 钱包" && document.querySelector("main").textContent.includes('+JSON.stringify(address)+')'),'显示独立钱包');
  assert.deepEqual(await js('window.qaNetworkAdded'),{chainId:'0x'+chainId.toString(16),chainName:'弯道档案装配链',
   nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:[rpcUrl]});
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
  await click('比赛');
  await js('window.qaRequireAccount=true');
  await click('快速匹配');
  await deadline(()=>js('!!document.querySelector("#match-countdown")'),'重获钱包授权后快速匹配');
  assert.equal(await js('window.qaReauthorized'),1);
  assert.equal(await js('Boolean(document.querySelector("#room-code, #room-capacity"))'),false);
  await click('取消匹配');
  await deadline(()=>js('!!document.querySelector("#carSelect")'),'取消匹配后返回发车区');
  await js('window.qaLockWallet()');
  await deadline(()=>js('document.querySelector(".account")?.textContent.includes("访客")'),'钱包锁定后回到访客');
  return ['Chrome 双钱包注入模拟通过 EIP-6963 选中 MetaMask 接口并读取独立地址','配置本地链时传递实际的 RPC 和链 ID','钱包 RPC 暂停时从游戏请求加网与切网，按本地节点区块确认连接','钱包拒绝签名后授权额度保持 3 CR','再次签署后回执确认，CR 授权实际归零，刷新仍读取所选钱包','签名遭遇 4100 后请求账户授权，成功进入快速匹配并可以取消','所选钱包锁定后退出签名状态，回到访客'];
 });
}

export function checkRaceAuthorization(options){
 return withWalletScreen({...options,compatible:true},async({js,click,deadline})=>{
  await click('连接 MetaMask');
  await deadline(()=>js('Boolean([...document.querySelectorAll("main button")].find(b=>b.textContent==="快速匹配"))'),'连接账户');
  await js('window.qaRequireAccount=true;window.qaHoldPermission=true');
  await click('快速匹配');
  await deadline(()=>js('document.querySelector(".dialog")?.textContent.includes("重新授权并继续")'),'重复 4100 时给出可执行的恢复操作');
  assert.equal(await js('window.qaReauthorized'),1);
  await js('window.qaHoldPermission=false');
  await click('重新授权并继续');
  await deadline(()=>js('Boolean(document.querySelector("#match-countdown"))'),'重新授权、签名并进入快速匹配');
  assert.equal(await js('window.qaReauthorized'),2);
  await click('取消匹配');
  await deadline(()=>js('Boolean(document.querySelector("#carSelect"))'),'离开匹配');
 });
}

export async function checkMultiplayerScreens({url,dir,providers,addresses}){
 // Both Chrome processes stay open throughout the test, each with its own profile and signer.
 const ready=Promise.withResolvers(),loaded=Promise.withResolvers(),rejoined=Promise.withResolvers();
 const timeout=AbortSignal.timeout(110000);
 const wait=p=>Promise.race([p,new Promise((_,reject)=>timeout.addEventListener('abort',()=>reject(Error('双浏览器同步超时')),{once:true}))]);
 const reports=await Promise.all(providers.map((provider,seat)=>withWalletScreen(
  {url,profile:path.join(dir,'driver-'+seat),provider},async({call,js,click,deadline,exceptions})=>{
   await js('window.qaNetworkReady()');await click('连接 MetaMask');
   await deadline(()=>js('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent==="快速匹配")'),'MetaMask 连接完毕');
   await click('好友房间');
   if(!seat){
    await click('创建好友房');
    await deadline(()=>js('Boolean(document.querySelector("#room-code"))'),'生成房间码');
    ready.resolve(await js('document.querySelector("#room-code").textContent'));
    await deadline(()=>js('document.querySelector(".multiplayer-room")?.textContent.includes("2 名车手")'),'好友入场');
    await click('立即发车');
   }else{
    const code=await wait(ready.promise);
    await js('document.querySelector("#join-code").value='+JSON.stringify(code));await click('加入房间');
   }
   const cockpit=async()=>deadline(()=>js('document.querySelector("#race-car")?.textContent.includes("2 人 / 6 AI") && !!document.querySelector(".peer-list b")?.textContent'),'对手出现在驾驶界面');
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
   if(seat===0){
    await deadline(()=>js('document.querySelector("#nitro-time")?.textContent.includes("就绪")'),'发车充能后可喷射',45000);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await deadline(()=>js('document.querySelector(".raceview")?.classList.contains("is-boosting")'),'轻点空格触发氮气');
    assert.equal(await js('document.querySelector("[data-key=s]").getAttribute("aria-pressed")'),'false');
    const shot=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
    fs.writeFileSync(new URL('./evidence/ethereum-nitro-boost.png',import.meta.url),Buffer.from(shot.data,'base64'));
    await deadline(()=>js('document.querySelector("#nitro-time")?.textContent.includes("充能")'),'喷射后开始冷却');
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
   assert.ok(await js('!!document.querySelector("[data-sealed-sticker-case]")&&!document.querySelector("[data-earned-sticker]")'));
   if(seat===0){
    await click('开启贴纸宝箱');provider.rejectOnce();await click('签署并提交');
    await deadline(()=>js('document.querySelector(".dialog")?.textContent.includes("取消签名")'),'取消开箱后保留宝箱');
    await click('关闭');
   }else{
    await click('车库');
    await deadline(()=>js('!!document.querySelector(".case-inbox summary")'),'车库显示未开宝箱');
    await js('document.querySelector(".case-inbox summary").click()');
   }
   await click('开启贴纸宝箱');await click('签署并提交');
   await deadline(()=>js('!!document.querySelector("[data-opened-sticker]")'),'二次开箱揭晓具体贴纸');
   const decal=await js('Number(document.querySelector("[data-opened-sticker]").dataset.openedSticker)');
   assert.ok(decal>=1&&decal<=20);
   if(seat===0){
    await call('Emulation.setDeviceMetricsOverride',{width:1040,height:810,deviceScaleFactor:1,mobile:false});
    await call('Runtime.evaluate',{expression:'new Promise(done=>setTimeout(done,550))',awaitPromise:true});
    const shot=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
    fs.writeFileSync(new URL('./evidence/ethereum-sticker-case.png',import.meta.url),Buffer.from(shot.data,'base64'));
   }
   await click('完成');
   await call('Page.navigate',{url:url+'/'+outcome.race});
   await deadline(()=>js('!!document.querySelector("[data-earned-sticker]")'),'重开结算保留同一箱的结果');
   assert.equal(await js('Number(document.querySelector("[data-earned-sticker]").dataset.earnedSticker)'),decal);
   const earned=await js('Number(document.querySelector("[data-earned-paint]")?.dataset.earnedPaint)');
   assert.ok(earned>=1&&earned<=6);
   await click('试喷本场车漆');
   assert.equal(await js('Number(document.querySelector(".paint-options [aria-pressed=true]").dataset.paint)'),earned);
   await click('应用车漆');await click('签署并提交');
   await deadline(()=>js('document.querySelector(".paint-options [aria-pressed=true] small")?.textContent==="使用中"'),'链上车漆应用');
   if(seat===0){
    await call('Emulation.setDeviceMetricsOverride',{width:1040,height:810,deviceScaleFactor:1,mobile:false});
    await call('Runtime.evaluate',{expression:'new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))',awaitPromise:true});
    const shot=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
    fs.writeFileSync(new URL('./evidence/ethereum-paint-studio.png',import.meta.url),Buffer.from(shot.data,'base64'));
   }
   await call('Page.reload',{ignoreCache:true});await click('车库');await click('车身配色');
   await js('(()=>{const s=document.querySelector("#paint-target");s.value="0";s.dispatchEvent(new Event("change"))})()');
   assert.equal(await js('Number(document.querySelector(".paint-options [aria-pressed=true]").dataset.paint)'),earned);
   await click('关闭');await click('车身贴纸');
   const chooseLoaner='(()=>{const s=document.querySelector("#paint-target");s.value="0";s.dispatchEvent(new Event("change"))})()';
   await js(chooseLoaner);await js('document.querySelectorAll("[data-sticker]")['+decal+'].click()');
   await click('应用贴纸');await click('签署并提交');
   await deadline(()=>js('document.querySelector(".sticker-options [aria-pressed=true] small")?.textContent==="使用中"'),'贴纸应用确认');
   if(seat===0){
    const shot=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
    fs.writeFileSync(new URL('./evidence/ethereum-sticker-studio.png',import.meta.url),Buffer.from(shot.data,'base64'));
   }
   await call('Page.reload',{ignoreCache:true});await click('车库');await click('车身贴纸');await js(chooseLoaner);
   assert.equal(await js('Number(document.querySelector(".sticker-options [aria-pressed=true]").dataset.sticker)'),decal);
   assert.deepEqual(exceptions,[]);
   return {address:addresses[seat],opponent:peer,speedKmh:speed,reconnected:seat===1,paintApplied:earned,stickerApplied:decal,...outcome};
  })));
 return {room:await ready.promise,drivers:reports,provider:'Chrome EIP-6963 测试注入，各自使用独立测试密钥签名'};
}

// Compare the rendered vehicle pixels with the same chassis and paint as a control.
export function checkStickerPreviews(options){
 return withWalletScreen(options,async({call,js,click,deadline,exceptions})=>{
  await click('本场奖池');
  assert.equal(await js('document.querySelectorAll(".sticker-pool span").length'),20);
  assert.ok(await js('document.querySelector(".dialog").textContent.includes("进入普通档后，贴纸箱占 1/13")&&document.querySelector(".dialog").textContent.includes("20 款各占 5%")'));
  if(!options.compatible){
   const clip=await js('(()=>{const grid=document.querySelector(".sticker-pool"),h=grid.previousElementSibling.previousElementSibling;grid.scrollIntoView({block:"end"});const a=h.getBoundingClientRect(),b=grid.getBoundingClientRect();return {x:a.left+scrollX,y:a.top+scrollY,width:b.width,height:b.bottom-a.top,scale:1}})()');
   const screenshot=await call('Page.captureScreenshot',{format:'png',clip,fromSurface:true});
   fs.writeFileSync(new URL('./evidence/ethereum-sticker-pool.png',import.meta.url),Buffer.from(screenshot.data,'base64'));
  }
  await click('关闭');await click('车库');await click('车身贴纸');
  const output=[];
  assert.equal(await js('document.querySelectorAll("[data-sticker]").length'),21);
  for(let index=0;index<20;index++){
   const type=['gt','rally','classic','prototype'][index%4],design=index+1;
   async function select(id){
    await js('(()=>{const canvas=document.querySelector(".paint-studio canvas");canvas.dataset.carType='+JSON.stringify(type)+';document.querySelectorAll("[data-sticker]")['+id+'].click()})()');
    await deadline(()=>js('(()=>{const d=document.querySelector(".paint-studio canvas")?.dataset;return d?.renderedCarType==='+JSON.stringify(type)+'&&d?.renderedSticker==="'+id+'"})()'),'绘制 '+type+' 图案 '+id);
   }
   await select(0);
   const pixels='(()=>{const c=document.querySelector(".paint-studio canvas");return c.getContext("2d").getImageData(0,0,c.width,c.height).data})()';
   // Chrome can switch Canvas2D rasterizers after its first pixel readbacks.
   if(!index){
    await js('void '+pixels);await select(design);await js('void '+pixels);await select(0);
   }
   await js('void(window.stickerBaseline='+pixels+')');
   await select(design);
   const difference='(()=>{const now='+pixels+',before=window.stickerBaseline;let n=0;for(let i=0;i<now.length;i+=4)if(Math.max(Math.abs(now[i]-before[i]),Math.abs(now[i+1]-before[i+1]),Math.abs(now[i+2]-before[i+2]))>24)n++;return n})()';
   const changed=await js(difference);
   assert.ok(changed>20,type+' 贴纸没有出现在车辆预览中');
   const renderer=await js('document.querySelector(".paint-studio canvas").dataset.renderer');
   await select(0);
   const restored=await js(difference);
   assert.ok(restored<changed*.1,type+' 移除后应恢复原车外观');
   output.push({type,design,renderer,changedPixels:changed,restoredPixelDifference:restored});
  }
  assert.deepEqual(exceptions,[]);
  return output;
 });
}

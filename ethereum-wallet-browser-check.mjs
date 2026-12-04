import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';

// Test-only transport. Wallet signing stays in the test process and only RPC responses enter Chrome.
export async function checkWalletScreen({url,profile,provider,address,allowance}){
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=spawn(chrome,['--headless=new','--no-first-run','--disable-background-timer-throttling',
  '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 const deadline=async(check,name)=>{
  const end=Date.now()+30000;
  while(Date.now()<end){if(await check())return;await delay(80)}
  throw Error('浏览器验收超时 · '+name);
 };
 let ws;
 try{
  const endpoint=path.join(profile,'DevToolsActivePort');await deadline(()=>fs.existsSync(endpoint),'打开浏览器');
  const port=fs.readFileSync(endpoint,'utf8').split(/\s+/)[0];
  const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  const pending=new Map();let sequence=0;
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}))});
  ws.onmessage=async({data})=>{
   const m=JSON.parse(data);
   if(pending.has(m.id)){const [ok,fail]=pending.get(m.id);pending.delete(m.id);if(m.error)fail(Error(m.error.message));else ok(m.result);return}
   if(m.method!=='Runtime.bindingCalled')return;
   const req=JSON.parse(m.params.payload);let result,error;
   try{result=await provider.request(req)}catch(e){error={message:e.message,code:e.code}}
   await call('Runtime.evaluate',{contextId:m.params.executionContextId,expression:'window.replyWallet('+JSON.stringify({id:req.id,result,error})+')'});
  };
  await call('Page.enable');await call('Runtime.enable');await call('Runtime.addBinding',{name:'walletRPC'});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
   let n=0;const outstanding=new Map();
   window.replyWallet=({id,result,error})=>{const [ok,fail]=outstanding.get(id);outstanding.delete(id);if(error)fail(Object.assign(Error(error.message),{code:error.code}));else ok(result)};
   window.ethereum={request:({method,params=[]})=>new Promise((ok,fail)=>{const id=++n;outstanding.set(id,[ok,fail]);walletRPC(JSON.stringify({id,method,params}))})};
  `});
  const js=async(expression)=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  const click=async name=>deadline(()=>js('(()=>{const b=Array.from(document.querySelectorAll("button")).find(b=>b.textContent==='+JSON.stringify(name)+'&&!b.disabled);if(!b)return false;b.click();return true})()'),name);
  await call('Page.navigate',{url});await click('钱包');await click('连接个人钱包');
  await deadline(()=>js('document.querySelector("main h2")?.textContent==="个人钱包" && document.querySelector("main").textContent.includes('+JSON.stringify(address)+')'),'显示独立钱包');
  provider.rejectOnce();await click('撤销额度');await click('签署并提交');
  await deadline(()=>js('document.querySelector(".dialog")?.textContent.includes("已在钱包中取消签名")'),'拒签反馈');
  assert.equal(await allowance(),3n);
  await click('关闭');await click('撤销额度');await click('签署并提交');
  await deadline(()=>js('document.querySelector(".toast")?.textContent.includes("已确认")'),'交易确认');
  assert.equal(await allowance(),0n);
  await call('Page.reload',{ignoreCache:true});await click('钱包');
  await deadline(()=>js('document.querySelector("main h2")?.textContent==="个人钱包"'),'刷新钱包状态');
  return ['Chrome 注入 EIP-1193 接口，连接独立地址并读取钱包','钱包拒绝签名后授权额度保持 3 CR','再次签署后回执确认，CR 授权实际归零，刷新后可见'];
 }finally{ws?.close();browser.kill()}
}

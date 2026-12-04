import {findMetaMask,paymentAllowance,selectPersonalWallet,sendWalletAction,signRaceLogin,visibleWallet} from './ethereum-wallet.mjs';
import {bindDriveControls} from './race-controls.mjs';
import {gradedPart,buildTune,models,rarity,odds,slot,clamp,newRun,ghostAt,oddsForRank} from './physics.mjs';
import {courseById,courseCurve} from './courses.mjs';
import {coursePicker,coursePoolRows,courseDistance,preferredCourse,rememberCourse} from './course-selection.mjs';
import {paint, releaseTrack} from './art.mjs';
import {carAppearance,fleetAppearance} from './car-appearance.mjs';
import {stickerDesigns,stickerIcon,stickerCrateArt} from './stickers.mjs';
import {paintFinishes} from './paint-finishes.mjs';
import {carTypeName,carTypePicker,preferredCarType,rememberCarType} from './car-selection.mjs';
import {renderCarPreviews} from './car-preview.mjs';
import {makeRaceAudio} from './race-audio.mjs';
import {mountRewardReel} from './reward-reel.mjs';
import {partThumbnail,rewardArt} from './reward-art.mjs';
import {partStyles,partStyleName} from './part-styles.mjs';
import {partPicture,partInspector,inspectStyle} from './part-display.mjs';
import {caseArt} from './reward-case-art.mjs';
import {cockpitMarkup,readInstruments} from './race-hud.mjs';
const raceSound=makeRaceAudio();
const root=document.getElementById('rainport'),find=s=>root.querySelector(s);
const body=find('.body'),notice=t=>find('.toast').textContent=t;
const handlers=new Map();let counter=0;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(s,fn,hot=false,disabled=false)=>{const key=++counter;handlers.set(key,fn);return '<button type="button" data-f="'+key+'" class="'+(hot?'hot':'ghost')+'" '+(disabled?'disabled':'')+'>'+escape(s)+'</button>'};
const safe=async f=>{try{return await f()}catch(e){notice('操作失败 · '+(e.message||e));return null}};
root.addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(b&&!b.disabled&&handlers.has(+b.dataset.f))safe(handlers.get(+b.dataset.f))});
let wallet='访客',walletProvider;
try{
 const saved=sessionStorage.getItem('rp-wallet');
 if(/^0x[0-9a-f]{40}$/i.test(saved??''))wallet=saved;
}catch{}
const personalWallet=w=>/^0x[0-9a-f]{40}$/i.test(w);
const walletLabel=w=>personalWallet(w)?w.slice(0,6)+'…'+w.slice(-4):w;
async function requestApi(route,data,account,token=''){
 let response;
 try{response=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({...data,wallet:account})})}
 catch{throw Error('无法连接游戏服务，请检查连接后重试')}
 const result=await response.json();
 if(!response.ok||result.error)throw Error(result.error||'本地服务未响应');
 return result;
}
let raceLogin=null,raceToken='';
async function loginToRace(account){
 const {nonce,message}=await requestApi('walletChallenge',{},account);
 if(account!==wallet)throw Error('钱包已切换');
 const signature=await signRaceLogin(walletProvider,state.network,account,message);
 const result=await requestApi('walletLogin',{nonce,signature},account);
 if(account!==wallet)throw Error('钱包已切换');
 raceToken=result.token;
 try{sessionStorage.setItem('rp-login:'+account,result.token)}catch{}
}
async function api(route,data={}){
 const account=wallet;
 if(!personalWallet(account)||!route.startsWith('multi/'))return requestApi(route,data,account);
 if(!raceToken){try{raceToken=sessionStorage.getItem('rp-login:'+account)||''}catch{}}
 if(raceToken){
  try{return await requestApi(route,data,account,raceToken)}catch(e){if(!e.message.includes('签名登录后参赛'))throw e;raceToken=''}
 }
 if(account!==wallet)throw Error('钱包已切换');
 raceLogin??=loginToRace(account).finally(()=>{raceLogin=null});
 await raceLogin;
 if(account!==wallet)throw Error('钱包已切换');
 return requestApi(route,data,account,raceToken);
}
let state,page='比赛',tab=1,selectedCar=0,garageCar=0,modelKey=16,current=null,loop=0,anim=0,ghost=null,ghostRec=null,lastResult=null,busy=false;
const SELL_TAB=4;
let keys=[0,0,0,0],driveControls,queuedInputs=[],inputSequence=0,frameAt=0,roomGeneration=0;
const ledgerName=()=>state?.network?.external?(state.network.chainId===11155111?'Sepolia':'以太坊网络 '+state.network.chainId):'以太坊本地链';
const cash=x=>Number(x).toLocaleString('zh-CN')+' CR',id=n=>'#'+String(n).padStart(3,'0'), clock=n=>Number.isFinite(n)?Math.floor(n/60)+':'+(n%60).toFixed(3).padStart(6,'0'):'—';
const A=n=>state.assets.find(a=>a.id===n),mine=()=>state.assets.filter(a=>a.owner===state.address);
const who=a=>Object.keys(state.wallets).find(k=>state.wallets[k]===a)||a;
const names=['底盘','引擎','轮胎','尾翼'],status=['','在挂','已成交','已撤单','已到期'],kinds=['','同款卖单','指定编号','整车','型号求购'];
const effect=['雨港双座底盘','港湾引擎，品质提升扭矩和传动极速','高速引擎，长齿比适合沿岸直道','标准湿弯抓地','雨胎提高湿地抓地力','低阻标准尾翼','增加高速下压力，也增加直道阻力'];
const ownedCars=()=>mine().filter(a=>a.model===0),availableCars=()=>ownedCars().filter(c=>!c.lock&&c.parts.every(Boolean)&&c.busy<=Date.now()/1000);
const badge=a=>a?models[a.model]+' '+id(a.id):'空槽';
const setupType=chassis=>preferredCarType(carChoiceKey,chassis);
const raceCarName=(cfg,type=setupType(cfg[0]))=>cfg[0]?carTypeName(type)+' '+id(cfg[0]):'港务借用车'+(type==='gt'?'':' · '+carTypeName(type));
const carModels=parts=>parts.map(part=>A(part)?.model||0);
function setupSpeed(car,parts=car?.parts){
 if(!car)return buildTune([1,3,5]).topKmh;
 if(!parts.every(Boolean))return null;
 return buildTune(carModels(parts),[car.edition,...parts.map(id=>A(id).edition)]).topKmh;
}
function raceBlock(car){
 if(!car)return '';
 if(car.lock)return '整车已挂牌，撤单后可参赛';
 const missing=car.parts.flatMap((part,i)=>part?[]:[names[i+1]]);
 if(missing.length)return '缺少'+missing.join('、');
 if(car.busy>Date.now()/1000)return '车辆正在参赛';
 return '';
}
let carChoiceKey='';
let selectedCourse='rainport';
const availableCourses=()=>state.courseIds??['rainport'];
function selectCourse(id){
 if(ghostRec&&courseById(ghostRec.courseId).id!==id){ghostRec=null;ghost=null}
 selectedCourse=id;rememberCourse(carChoiceKey,id);
}
function rememberRaceCar(car){
 selectedCar=car;
 try{sessionStorage.setItem(carChoiceKey,String(car))}catch{}
}
function adoptState(next){
 state=next;
 const world=state.contracts.Archive;
 const key='rp-race-car:'+world+':'+wallet;
 if(carChoiceKey!==key){
  carChoiceKey=key;
  selectedCar=0;
  selectedCourse=preferredCourse(key,availableCourses());
  try{selectedCar=Number(sessionStorage.getItem(key))||0}catch{}
 }
 const cars=ownedCars();
 if(!availableCourses().includes(selectedCourse))selectedCourse=preferredCourse(key,availableCourses());
 if(selectedCar&&!cars.some(c=>c.id===selectedCar))rememberRaceCar(0);
 if(!cars.some(c=>c.id===garageCar))garageCar=cars[0]?.id||0;
}
const stamp=s=>new Date(s*1000).toLocaleString('zh-CN',{hour12:false});
function dismiss(){const canvas=find('#playback');if(canvas)releaseTrack(canvas);find('.modal')?.remove()}
function modal(title,html){dismiss();const wrap=document.createElement('div');wrap.className='modal';wrap.innerHTML='<section class="dialog" role="dialog" aria-modal="true" aria-label="'+escape(title)+'"><div class="toolbar"><h3>'+escape(title)+'</h3>'+btn('关闭',dismiss)+'</div>'+html+'</section>';root.append(wrap);wrap.querySelector('button')?.focus()}
function stat(label,v){return '<div><small>'+label+'</small><b>'+v+'</b></div>'}
function row(s,actions=''){return '<div class="row"><div>'+s+'</div><div class="flex">'+actions+'</div></div>'}
function options(cs,sel){return cs.map(c=>'<option '+(c.id===sel?'selected':'')+' value="'+c.id+'">'+raceCarName([c.id])+'</option>').join('')}
async function reload(){const previous=wallet,next=await api('state');if(previous!==wallet)return;if(next.wallet==='访客'&&next.network?.external)wallet='访客';if(next.wallet===wallet)adoptState(next)}
// Keep inventory current when another player trades.
let syncing=false;
async function syncView(){
 if(syncing||!state||current||busy||find('.modal')||document.hidden||
    !['比赛','市场','车库','钱包','展馆'].includes(page)||(page==='比赛'&&!find('#carSelect')))return;
 const seenPage=page,seenWallet=wallet,oldBlock=state.block,oldRecords=state.records.length;
 syncing=true;
 try{
  const next=await api('state');
  if(page!==seenPage||wallet!==seenWallet||next.wallet!==wallet||current||busy||find('.modal'))return;
  if(next.block>oldBlock||next.records.length!==oldRecords){
   adoptState(next);
   render();
  }
 }catch(e){
  if(page===seenPage&&wallet===seenWallet&&!current&&!busy&&!find('.modal'))waitForNode(e);
 }finally{syncing=false}
}
window.addEventListener('focus',syncView);
setInterval(syncView,12000);
function oddsDialog(id){
 const course=courseById(id);
 const source=state.randomSource&&state.randomSource===state.contracts.LocalMockRandom?'开发模拟随机源':state.randomSource&&state.randomSource===state.contracts.RainportVRF?'Chainlink VRF 可验证随机数':'链上随机源';
 modal(course.name+' · 掉率与奖池','<p class="muted">完赛名次决定稀有度概率。同一档内，各型号的抽中机会相同。</p><div class="scroll"><table><tr><th>排名</th>'+['未掉落',...rarity].map(x=>'<th>'+x+'</th>').join('')+'</tr>'+odds.map((r,i)=>'<tr><td>'+['1','2–3','4–5','6–8'][i]+'</td>'+r.map(n=>'<td>'+n/100+'%</td>').join('')+'</tr>').join('')+'</table></div>'+coursePoolRows(course.id,!!state.network.framePools)+(state.contracts.PaintShop?paintPool():'')+((state.contracts.StickerCases||state.contracts.StickerShop)?stickerPool():'')+row('新赛事随机源',escape(source))+(state.randomSource?'<code>'+escape(state.randomSource)+'</code>':''));
}
function header(){find('nav').innerHTML=['比赛','车库','展馆','市场','钱包'].map(n=>btn(n,()=>switchPage(n))).join('');Array.from(find('nav').children).forEach((el,i)=>{el.classList.toggle('sel',['比赛','车库','展馆','市场','钱包'][i]===page);el.disabled=!!current});find('.account').textContent=ledgerName()+' · 钱包 '+walletLabel(wallet)}
async function switchPage(p){if(current||busy)return;await reload();if(current||busy)return;closeReward();dismiss();resetWorkshop();page=p;render()}
function writeRoute(hash=''){
 if(location.hash===hash)return;
 const address=new URL(location.href);address.hash=hash;
 try{history.replaceState(null,'',address)}catch{}
}
function render(){closeReward();dismiss();handlers.clear();header();if(page==='比赛')lobby();if(page==='车库')garage();if(page==='展馆')museum();if(page==='市场')market();if(page==='钱包')walletView();paintPreviews();writeRoute(page==='车库'?workshopRoute():'')}
function drawProfile(canvas,course) {
 const context=canvas.getContext('2d');
 canvas.width=710;canvas.height=120;
 const y=d=>63-courseCurve(d,course.id)*32;
 const x=d=>8+d/course.length*694;
 context.lineWidth=1;
 for(let i=0;i<11;i++){context.strokeStyle='#304044';context.beginPath();context.moveTo(8+i*69,14);context.lineTo(8+i*69,108);context.stroke()}
 for(const level of [21,63,105]){context.beginPath();context.moveTo(8,level);context.lineTo(702,level);context.stroke()}
 for(const [from,to,color] of [[0,course.split,'#ff995e'],[course.split,course.length,'#9dbbb5']]){
  context.strokeStyle=color;context.lineWidth=4;context.beginPath();context.moveTo(x(from),y(from));
  for(let d=from+8;d<to;d+=8)context.lineTo(x(d),y(d));
  context.lineTo(x(to),y(to));context.stroke();
 }
}
function lobby(){
 const previous=state.records.filter(r=>r.driver===wallet);
 const last=previous.at(-1);
 const carId=selectedCar;
 const course=courseById(selectedCourse);
 const type=setupType(carId);
 const activePaint=carId?A(carId)?.paint:state.loanerPaint;
 const carName=raceCarName([carId],type)+(activePaint?' · '+paintFinishes[activePaint].name:''),blocked=raceBlock(A(carId));
 const raceAction=wallet==='访客'?'连接 MetaMask':blocked?'选择可用车辆':'多人房间';
 const carOptions='<option value="0">港务借用车</option>'+ownedCars().map(car=>{
  const reason=raceBlock(car);
  return '<option value="'+car.id+'" '+(reason?'disabled':'')+'>'+raceCarName([car.id])+(reason?' · '+reason:'')+'</option>';
 }).join('');
 const controls='<div class="keyguide"><span><kbd>W</kbd><kbd>↑</kbd> 加速</span><span><kbd>S</kbd><kbd>↓</kbd> 刹车</span><span><kbd>A</kbd><kbd>D</kbd> 转向</span><span><kbd>空格</kbd> 氮气</span></div>';
 body.innerHTML=coursePicker(availableCourses(),course.id)+`<section class="hero" data-course="${course.id}">
  <canvas aria-hidden="true"></canvas><div class="hero-image" aria-hidden="true"></div>
  <div class="over"><h1>${course.name}</h1>
  <p>${course.description}</p>
  <div class="hero-metrics">${stat('赛道长度',(course.length/1000).toFixed(2)+' <em>km</em>')}${stat('发车阵容','8 <em>辆</em>')}</div>
  <p class="lobby-race-car" id="lobby-race-car">参赛车辆 · ${carName}</p>
  <div class="actions">${btn(raceAction,blocked?showCarPicker:()=>startRace(),true)}${btn('换车',showCarPicker)}${btn('本场奖池',()=>oddsDialog(course.id))}</div></div></section>
  <div class="lobby-grid"><section class="sheet"><div class="sheet-title"><h2>发车准备</h2></div>
  <label for="carSelect">参赛车辆</label><select id="carSelect">${carOptions}</select>
  ${carTypePicker('lobby-type',carId,A(carId)?.parts||[0,0,0],type)}
  <p class="muted loadout" id="loadout"></p>${controls}<div class="actions">${btn('打开装配台',()=>openWorkshop({carId}))}</div></section>
  <section class="sheet"><div class="sheet-title"><h2>赛道分段</h2><small>转向曲线</small></div>
  <canvas class="profile" aria-label="${course.name}转向曲线"></canvas><div class="sector-list">${course.sectors.map((name,i)=>'<span><b>S'+(i+1)+'</b> '+name+' <small>'+courseDistance(i?course.length-course.split:course.split)+'</small></span>').join('')}</div></section></div>
  ${ghostRec?row('挑战幽灵 · '+clock(ghostRec.total)+' · '+escape(ghostRec.driver),btn('清除幽灵',()=>{ghost=null;ghostRec=null;render()})):''}
  ${last?row('上场成绩 · '+courseById(last.courseId).name+' · 第 '+last.rank+' 名　'+clock(last.total),(rewardSeen(last)?btn('重看开箱',()=>showReward(last,{replay:true,play:true})):btn('开启赛后奖箱',()=>showReward(last),true))+btn('查看结算',()=>results(last))):''}
  ${previous.length>1?'<details><summary>历史结算</summary>'+previous.slice(0,-1).reverse().map(r=>row(courseById(r.courseId).name+' · 第 '+r.rank+' 名',btn('查看结算 '+clock(r.total),()=>results(r)))).join('')+'</details>':''}`;
 paint(find('.hero canvas'),{courseId:course.id},null,true);drawProfile(find('.profile'),course);
 find('.course-picker').onchange=e=>{
  if(!availableCourses().includes(e.target.value))return;
  selectCourse(e.target.value);render();find('.course-picker input:checked').focus({preventScroll:true});
 };
 const select=find('#carSelect');
 select.value=carId;
 const config=A(carId)?.parts;
 find('#loadout').textContent=blocked||(config&&carId?config.map(t=>badge(A(t))).join(' / '):'E1 港湾引擎 / T1 公路胎 / W1 短尾翼')+(!blocked?' · 标称极速 '+setupSpeed(A(carId))+' km/h':'');
 select.onchange=()=>{
  rememberRaceCar(Number(select.value));
  render();
  find('#carSelect').focus({preventScroll:true});
 };
 find('.type-picker').onchange=e=>{
  rememberCarType(carChoiceKey,carId,e.target.value);
  render();find('.type-picker input:checked').focus({preventScroll:true});
 };
}
function showCarPicker(){
 if(current||busy)return;
 const choice=car=>{
  const carId=car?.id||0,label=raceCarName([carId]),reason=raceBlock(car);
  const order=car?.lock&&state.orders.find(o=>o.id===car.lock);
  const select=order?btn('查看订单 '+order.id,()=>details(order)):btn('选择 '+label,()=>pickRaceCar(carId),carId===selectedCar,!!reason);
  return row('<b>'+label+'</b><br><small>'+escape(reason||(carId?'三个槽位已装齐':'随时可用'))+'</small>',select);
 };
 const chassis=page==='车库'?garageCar:selectedCar;
 modal('选择参赛车辆',choice(null)+ownedCars().map(choice).join('')+
  carTypePicker('dialog-type',chassis,A(chassis)?.parts||[0,0,0],setupType(chassis)));
 paintPreviews();
 find('.dialog .type-picker').onchange=event=>{
  rememberCarType(carChoiceKey,chassis,event.target.value);rememberRaceCar(chassis);page='比赛';render();
 };
}
function pickRaceCar(car){
 rememberRaceCar(car);page='比赛';render();notice('已选择 '+raceCarName([car]));
}

async function startRace(){
 if(busy||current)return;
 if(wallet==='访客'){await connectWallet();return}
 if(state.network?.refereeAvailable===false)throw Error('联机赛事裁判暂未就绪');
 const blocked=raceBlock(A(selectedCar));
 if(blocked)throw Error(blocked);
 const car=selectedCar,carType=setupType(car);
 const entry=(action,extra={})=>async()=>{
  if(busy)return;
  const args=typeof extra==='function'?extra():extra;
  const capacity=Number(find('#room-capacity').value),courseId=selectedCourse;
  raceSound.arm();
  busy=true;
  try{
   const result=await api('multi/current');
   const existing=result.room;
   const room=existing&&existing.phase!=='closed'?existing:
    await api('multi/'+action,{car,carType,courseId,capacity,...args});
   dismiss();notice('');acceptRoom(room);scheduleRoom();
  }finally{busy=false}
 };
 modal('多人联机',
  row('当前车辆',escape(raceCarName([car],carType)))+
  row('创建房间人数','<select id="room-capacity" aria-label="真人车手人数"><option value="2">2 名真人</option><option value="3">3 名真人</option><option value="4">4 名真人</option></select>')+
  '<p class="muted">AI 补齐八车。人齐后，合约锁定本场车辆配置并开始倒计时。</p>'+
  '<div class="actions">'+btn('创建房间',entry('create'),true)+btn('快速匹配',entry('match'))+'</div>'+
  '<div class="actions"><label for="join-code">房间码</label><input id="join-code" maxlength="6" autocomplete="off" placeholder="6 位房间码">'+
  btn('加入房间',entry('join',()=>{
   const code=find('#join-code').value.trim().toUpperCase();
   if(!/^[A-Z2-9]{6}$/.test(code))throw Error('请输入 6 位房间码');
   return {code};
  }))+'</div>');
}

function scheduleRoom(delay=current?.phase==='racing'?85:1100){
 clearTimeout(loop);
 if(current)loop=setTimeout(updateRoom,delay);
}
async function updateRoom(){
 const room=current,generation=roomGeneration;
 if(!room)return;
 try{
  const live=room.phase==='racing';
  const data=live?{code:room.code,changes:queuedInputs.slice(0,64)}:{code:room.code};
  const next=await api('multi/'+(live?'drive':'poll'),data);
  if(generation===roomGeneration&&current?.id===room.id){
   if(find('.toast').textContent.startsWith('联机 · ')||next.settlement)notice('');
   acceptRoom(next);
  }
 }catch(error){
  if(generation!==roomGeneration)return;
  notice('联机 · '+error.message);
  if(room.phase==='racing'&&/序号/.test(error.message)){
   const next=await api('multi/poll',{code:room.code}).catch(()=>null);
   if(next&&generation===roomGeneration){queuedInputs=[];inputSequence=next.received;acceptRoom(next);enqueueControls(keys);}
  }
 }finally{if(generation===roomGeneration)scheduleRoom();}
}
function enqueueControls(input){
 const driver=current?.drivers?.find(p=>p.id===wallet);
 if(current?.phase!=='racing'||!driver||driver.done||driver.dnfStep!=null)return;
 keys=[...input];
 queuedInputs.push([++inputSequence,...keys]);
}
let roomViewKey='';
function acceptRoom(next){
 const previous=current;
 if(previous?.id!==next.id){
  roomGeneration++;queuedInputs=[];inputSequence=next.received??0;roomViewKey='';
 }
 current=next;frameAt=performance.now();
 queuedInputs=queuedInputs.filter(([sequence])=>sequence>next.received);
 inputSequence=Math.max(inputSequence,next.received??0);
 if(next.phase==='racing'){
  if(!driveControls)onlineCockpit();
  else if(next.automaticCount>(previous?.automaticCount??0)&&!queuedInputs.length&&keys.some(Boolean))enqueueControls(keys);
  return;
 }
 stopCockpit();
 const fingerprint=JSON.stringify([next.phase,next.members,next.connected,next.settlement?.rank,next.settlement?.prize,next.reason]);
 if(fingerprint===roomViewKey)return;
 roomViewKey=fingerprint;
 page='比赛';dismiss();handlers.clear();header();
 const course=courseById(next.courseId);
 if(next.phase==='review'){
  const own=next.drivers.find(p=>p.id===wallet);
  const lines=next.drivers.map((p,i)=>row('车手 '+(i+1)+' · '+escape(walletLabel(p.id)),
   p.totalMs===null?'未完赛':'P'+p.rank+' · '+clock(p.totalMs/1000)));
  body.innerHTML='<section class="sheet"><h2>'+course.name+' · 联机结算</h2>'+lines.join('')+
   '<div class="actions">'+(own?.done?btn(next.settlement?'查看奖励':'读取链上奖励',finishRoom,true):'')+
   btn('返回发车区',()=>leaveRoom())+'</div></section>';
  return;
 }
 if(next.phase==='closed'){
  body.innerHTML='<section class="sheet"><h2>房间已关闭</h2><p>'+escape(next.reason??'本场已结束')+'</p>'+btn('返回发车区',()=>leaveRoom(),true)+'</section>';
  return;
 }
 const title=next.phase==='starting'?'正在确认链上发车':'等待车手入场';
 body.innerHTML='<section class="sheet multiplayer-room"><h2>'+title+'</h2>'+
  '<p>'+course.name+' · '+next.members.length+' / '+next.capacity+' 名真人 · '+(8-next.capacity)+' 辆 AI</p>'+
  '<p>房间码 <strong id="room-code">'+escape(next.code)+'</strong></p>'+
  next.members.map((address,i)=>row(escape(walletLabel(address))+(address===wallet?' · 你':''),
   carTypeName(next.carTypes[i])+(next.connected[i]?' · 在线':''))).join('')+
  '<div class="actions">'+btn('复制房间码',()=>navigator.clipboard.writeText(next.code),true)+btn('退出房间',()=>leaveRoom())+'</div></section>';
}
async function finishRoom(){
 const room=current;
 if(!room||busy)return;
 busy=true;
 try{
  const {settlement}=room.settlement?{settlement:room.settlement}:await api('multi/finish',{code:room.code});
  if(current?.id!==room.id)return;
  if(!settlement||settlement.pendingRandomness){
   notice(settlement?.requestId?'等待随机数返回 · 请求 '+settlement.requestId:'正在确认链上奖励');
   return;
  }
  await leaveRoom(false);
  if(!settlement.dnf)showReward(settlement);
 }finally{busy=false}
}
async function leaveRoom(withdraw=false){
 const room=current;
 if(!room)return;
 if(withdraw)await api('multi/withdraw',{code:room.code});
 await api('multi/leave',{code:room.code});
 stopRoom();await reload();page='比赛';render();
}
function onlineCockpit(){
 page='比赛';closeReward();dismiss();handlers.clear();header();
 root.classList.add('is-racing');
 const room=current,seat=room.manifest.players.findIndex(p=>p.id===wallet),entrant=room.manifest.players[seat];
 const course=courseById(room.courseId);
 const sound=btn(raceSound.muted?'声音关':'声音开',()=>{find('.race-actions button').textContent=raceSound.toggle()?'声音关':'声音开'});
 const quit=btn('退出比赛',()=>{
  driveControls?.clear();
  modal('退出本场比赛','<p>确认退赛后，本场记为未完赛。</p>'+btn('确认退赛',()=>leaveRoom(true),true));
 });
 const peers=room.members.filter(address=>address!==wallet);
 const peerPanel='<div class="peer-list">'+peers.map(address=>'<div>'+escape(walletLabel(address))+' <b></b></div>').join('')+'</div>';
 body.innerHTML=cockpitMarkup(peerPanel+sound+quit,true,course.id);
 const canvas=find('.race-world'),view=find('.raceview'),instruments=readInstruments(view,clock);
 const peerPositions=[...view.querySelectorAll('.peer-list b')];
 find('#race-car').textContent=raceCarName(entrant.config,entrant.carType)+(entrant.paint?' · '+paintFinishes[entrant.paint].name:'')+' · '+room.capacity+' 人联机';
 view.querySelectorAll('.rival-dot').forEach((dot,i)=>{if(i<room.capacity-1)dot.classList.add('human-dot')});
 driveControls=bindDriveControls(view,enqueueControls,()=>Boolean(find('.modal')));
 keys=[0,0,0,0];enqueueControls(keys);
 const raceGhost=ghostRec&&courseById(ghostRec.courseId).id===course.id?ghost:null;
 const ghostAppearance=raceGhost?carAppearance(ghostRec.config,ghostRec.spec,raceGhost.carType??ghostRec.carType??'gt',raceGhost.paint??0,raceGhost.sticker??0):null;
 function draw(now){
  if(current?.phase!=='racing'||!canvas.isConnected)return;
  const own=current.drivers[seat],elapsed=Math.min(.12,Math.max(0,(now-frameAt)/1000));
  const predict=driver=>({...driver,d:driver.done||driver.dnfStep!=null?driver.d:Math.min(course.length,driver.d+driver.v*elapsed)});
  const opponents=current.drivers.flatMap((driver,i)=>i===seat?[]:[{...current.manifest.players[i],...predict(driver)}]);
  peerPositions.forEach((node,i)=>{
   const rival=opponents[i],value=rival.dnfStep!=null?'已退赛':rival.done?'已完赛':'P'+rival.rank+' · '+Math.round(rival.d)+' m';
   if(node.textContent!==value)node.textContent=value;
  });
  opponents.push(...current.bots.map((bot,i)=>({...predict(bot),appearance:fleetAppearance(i,current.physicsVersion)})));
  const frame={...predict(own),keys,brake:keys[1],courseId:course.id,physicsVersion:current.physicsVersion,
   carType:entrant.carType,paint:entrant.paint??0,sticker:entrant.sticker??0,config:entrant.config,spec:entrant.spec,opponents};
  const peer=ghostAt(raceGhost?.trace,frame.t);
  if(peer)peer.appearance=ghostAppearance;
  paint(canvas,frame,peer);
  const cue=instruments(frame,own.rank??8,ghostGap(raceGhost?.trace,frame),(current.startMs-current.serverMs)/1000-elapsed);
  raceSound.update(frame,cue);
  if(own.done)find('#startlights').textContent='已完赛 · 等待全场结算';
  anim=requestAnimationFrame(draw);
 }
 anim=requestAnimationFrame(draw);
}
function ghostGap(trace,frame){
 if(!trace?.length||frame.d<=0||frame.d>trace.at(-1)[1])return null;
 let i=0,j=trace.length-1;
 while(j-i>1){const m=(i+j)>>1;if(trace[m][1]<frame.d)i=m;else j=m}
 const a=trace[i],b=trace[j],fraction=clamp((frame.d-a[1])/(b[1]-a[1]||1),0,1);
 return frame.t-(a[0]+(b[0]-a[0])*fraction);
}
function stopCockpit(){
 if(!driveControls)return;
 driveControls.destroy();driveControls=null;raceSound.stop();
 const canvas=find('.race-world');if(canvas)releaseTrack(canvas);
 root.classList.remove('is-racing');cancelAnimationFrame(anim);
}
function stopRoom(){
 roomGeneration++;clearTimeout(loop);stopCockpit();
 current=null;queuedInputs=[];roomViewKey='';keys=[0,0,0,0];
}


async function loadGhost(r){
 const course=courseById(r.courseId);
 if(!availableCourses().includes(course.id))throw Error('此节点暂未开放'+course.name);
 const replay=await api('replay',{id:r.id,address:r.address});
 selectCourse(course.id);ghost=replay;ghostRec=r;
}
let rewardView=null;
const viewedRewards=new Set();
function rewardKey(r){
 const registry=state.contracts.Archive;
 return ['rainport-revealed',registry,r.address,r.id].join('/');
}
function rewardSeen(r){
 const key=rewardKey(r);
 if(viewedRewards.has(key))return true;
 try{return localStorage.getItem(key)==='1'}catch{return false}
}
function markRewardSeen(r){
 const key=rewardKey(r);viewedRewards.add(key);
 try{localStorage.setItem(key,'1')}catch{}
}
function closeReward(){
 const view=rewardView;
 rewardView=null;
 if(view){view.reel?.destroy();raceSound.stopReward()}
}
function showReward(r,{replay=false,play=false}={}){
 if(!replay&&rewardSeen(r)){results(r);return}
 closeReward();dismiss();handlers.clear();page='比赛';header();notice('');
 writeRoute('#reward='+r.id+(replay?'&replay=1':''));
 const part=A(r.prize);
 if(r.prize&&!part){missingReward(r);return}
 const view={started:false,reel:null};rewardView=view;
 const reveal=()=>{if(rewardView===view)results(r,true)};
 function begin(){
  if(rewardView!==view||view.started)return;
  view.started=true;markRewardSeen(r);writeRoute('#result='+r.id);
  const host=find('.award-stage');host.dataset.rewardStage='opening';
  raceSound.armReward();
  const reel=mountRewardReel(host,{race:r,part:part||null,onReveal:reveal,sound:raceSound.rewardCue});
  if(rewardView===view){view.reel=reel;host.querySelector('.reward-skip')?.focus({preventScroll:true})}else reel.destroy();
 }
 const rowOdds=oddsForRank(r.rank);
 const probabilities=['未掉落',...rarity].map((name,i)=>'<li><i class="case-tier tier-'+i+'"></i>'+name+' <b>'+rowOdds[i]/100+'%</b></li>').join('');
 const crate='<div class="case-stage-art" aria-hidden="true"><img src="'+caseArt+'" alt="" draggable="false"></div>';
 const soundButton=btn(raceSound.muted?'声音关':'声音开',()=>{
  const muted=raceSound.toggle();
  find('.award-sound button').textContent=muted?'声音关':'声音开';
  if(!muted&&view.started)raceSound.armReward();
 });
 body.innerHTML='<section class="award-screen"><header class="award-header"><div><small>'+courseById(r.courseId).name+' · '+(replay?'开箱回放':'已完赛')+'</small><h2>赛后奖箱</h2></div><div class="award-rank"><b>P'+r.rank+'</b><small> / 8</small><strong>'+clock(r.total)+'</strong></div></header>'+
  '<div class="award-stage" data-reward-stage="sealed">'+crate+'<div class="case-open-actions">'+btn('开启奖箱',begin,true)+btn('直接查看结果',reveal)+'</div></div>'+
  '<div class="award-meta"><div><h3>第 '+r.rank+' 名掉率</h3><ul class="award-odds">'+probabilities+'</ul></div><div class="actions"><span class="award-sound">'+soundButton+'</span>'+btn('查看本场奖池',()=>oddsDialog(r.courseId))+'</div></div></section>';
 if(play)begin();else find('.case-open-actions button')?.focus({preventScroll:true});
}
function missingReward(r){
 body.innerHTML='<h2>正在读取配件 '+id(r.prize)+'</h2><p>赛事已经结算，重新读取可查看该编号的资料。</p>'+btn('重新读取奖励',async()=>{await reload();results(r)},true);
}
function results(r,focus=false){
 closeReward();
 lastResult=r;page='比赛';writeRoute('#result='+r.id);dismiss();handlers.clear();header();
 const part=A(r.prize);
 if(r.prize&&!part){missingReward(r);return}
 markRewardSeen(r);
 const course=courseById(r.courseId);
 const diff=(n,i)=>ghostRec&&ghostRec.id!==r.id&&courseById(ghostRec.courseId).id===course.id?'　'+(n>ghostRec.sectors[i]?'+':'')+(n-ghostRec.sectors[i]).toFixed(3)+' s':'';
 let reward='<section class="finish-reward empty" tabindex="-1" data-reward-result="0"><div><small>开箱结果</small><h3>本场未掉落部件</h3></div>'+btn('打开装配台',()=>openWorkshop({carId:r.config[0],race:r}))+'</section>';
 if(part?.model===0){
  const mine=part.owner===state.address;
  reward='<section class="finish-reward drop-finish tier-'+(part.edition+1)+'" tabindex="-1" data-reward-result="'+part.id+'"><div class="finish-part"><img src="'+rewardArt(0,part.id)+'" alt="车架"></div><div><small>本场掉落 · '+rarity[part.edition]+'</small><h3>H01 潮汐车架 '+id(part.id)+'</h3><p>比赛发放时带有三个空槽，可装引擎、轮胎和尾翼。</p>'+ (mine?btn('用这副车架组车',()=>openWorkshop({carId:part.id}),true):'')+btn('查看展签',()=>label(part.id))+'</div></section>';
 }else if(part){
  const owned=part.owner===state.address;
  const where=!owned?'当前车主 '+who(part.owner):part.mount?'已装在底盘 '+id(part.mount):'已收入钱包 '+wallet+' 的部件仓库';
  const open=(rerun=false)=>openWorkshop({partId:part.id,carId:part.mount||r.config[0],race:r,rerun});
  const action=part.mount?'查看已装配件':part.lock?'查看挂牌配件':'装配掉落部件';
  reward='<section class="finish-reward drop-finish tier-'+(part.edition+1)+'" tabindex="-1" data-reward-result="'+part.id+'"><div class="finish-part"><img src="'+rewardArt(part.model,part.id)+'" alt=""><small>'+rarity[part.edition]+'</small></div><div><small>本场掉落 · '+names[slot(part.model)]+' · '+partStyleName(part.model,part.id)+'</small><h3>'+badge(part)+'</h3><p>'+escape(where)+(part.lock?' · 已挂牌':'')+'</p><div class="actions">'+(owned?btn(action,()=>open(),true):'')+btn('查看展签',()=>label(part.id))+'</div></div></section>';
 }
 const retry=part?.model&&part.owner===state.address&&!part.lock&&ownedCars().some(c=>!c.lock&&c.busy<=Date.now()/1000)?
  btn('装车再跑',()=>openWorkshop({partId:part.id,carId:part.mount||r.config[0],race:r,rerun:true})):'';
 body.innerHTML='<h2>'+course.name+'完赛</h2><div class="stats">'+stat('最终名次','P'+r.rank+' / 8')+stat('总用时',clock(r.total))+stat('本场车型',carTypeName(r.carType))+'</div>'+
  course.sectors.map((name,i)=>row('S'+(i+1)+'　'+name,'<strong>'+clock(r.sectors[i])+diff(r.sectors[i],i)+'</strong>')).join('')+
  stickerAward(r)+reward+paintAward(r)+'<details><summary>八车完赛榜与赛事凭证</summary>'+r.standings.map((v,i)=>row('P'+(i+1)+'　'+escape(v.name),(v.time===null?'未完赛':clock(v.time)))).join('')+'<code>'+escape(r.id)+'</code>'+(r.tx||[]).map(h=>btn('回执 '+h.slice(0,10),()=>receipt(h))).join('')+'</details><div class="actions">'+retry+
  '<a href="/proof/'+encodeURIComponent(r.id)+'?driver='+encodeURIComponent(r.address)+'" target="_blank" rel="noopener">核验赛果与回放</a>'+
  btn('重看开箱',()=>showReward(r,{replay:true,play:true}))+btn('跟随本圈幽灵',async()=>{await loadGhost(r);render()})+btn('返回发车区',render)+'</div>';
 if(focus)find('[data-reward-result]').focus({preventScroll:true});
}
async function tx(fn,args,title,after){
 const owner=wallet;
 if(owner==='访客'){await connectWallet();return}
 const expectedSlot=fn==='fit'?A(args[0])?.parts[args[1]]:undefined;
 const need=['buy','bid'].includes(fn)?args[1]:0;
 if(need&&await paymentAllowance(walletProvider,state.network,state.contracts,owner)<BigInt(need)){
  if(wallet!==owner)return;
  modal('需要 CR 支付授权','<p>'+escape(title)+'</p><p>允许市场合约使用 '+cash(need)+'。钱包确认授权后，再签署本次订单。</p>'+
   '<p><code>'+escape(state.contracts.Archive)+'</code></p>'+btn('授权 '+cash(need),()=>tx('approveCR',[need],'授权市场使用 '+cash(need),()=>tx(fn,args,title,after)),true));return;
 }
 modal('等待签名','<p>'+escape(title)+'</p><p class="sub">请在 MetaMask 核对账户、合约地址和费用，再确认签名。</p>'+btn('签署并提交',submit,true));
 async function submit(){
  if(wallet!==owner)throw Error('钱包已切换，请重新核对订单');
  modal('正在处理','<p>等待签名</p>');
  const message=find('.dialog p');
  let result;
  try{
    if(fn==='fit'&&expectedSlot!==undefined){
     await reload();
     if(wallet!==owner||A(args[0])?.parts[args[1]]!==expectedSlot)throw Error('槽内配件已变化，请重新核对');
    }
    const hash=await sendWalletAction(walletProvider,state.network,state.contracts,owner,fn,args);
    message.textContent='已提交 · '+hash;
    const until=Date.now()+120000;
    result={status:'待核对',hash,error:'钱包已广播交易，节点回执暂未生成。可用交易哈希继续核对。'};
    do{
     let rc;
     try{rc=await api('receipt',{hash})}catch{await new Promise(ok=>setTimeout(ok,1500));continue}
     if(Number(rc.status)!==1)throw Error('节点已执行并回退此交易 · '+hash);
     result={status:'已确认',hash,block:Number(rc.blockNumber)};break;
    }while(Date.now()<until&&wallet===owner);
  }catch(e){
   if(wallet!==owner)return;
   if(fn==='fit'){try{await reload();render()}catch{}}
   modal('交易失败','<p>'+escape(e.message)+'</p>');
   return;
  }
  if(wallet!==owner)return;
  if(result.status==='待核对'){
   modal('交易已提交 · 待核对','<p>'+escape(result.error)+'</p><code>'+escape(result.hash)+'</code>'+
    '<div class="actions">'+btn('查询交易回执',()=>receipt(result.hash),true)+
    btn('重新读取库存',async()=>{await reload();render()})+'</div>');
   return;
  }
  try{await reload();render()}catch(e){
   modal(result.status,'<p>库存读取失败 · '+escape(e.message)+'</p>'+btn('重新读取库存',async()=>{await reload();render()}));return;
  }
  notice(result.status+(result.block?' · 区块 '+result.block:'')+(result.hash?' · '+result.hash.slice(0,14):''));
  if(after){try{await after()}catch(e){modal(fn==='fit'?'装配已确认':'操作已完成','<p>'+escape(e.message)+'</p>')}}
 }
}
function listing(t,kind){const a=A(t);const ids=kind===3?[t,...a.parts]:[t];modal('挂牌确认','<p>'+kinds[kind]+' · '+ids.map(n=>escape(badge(A(n)))).join(' / ')+'</p><label>总价（CR） <input type="number" id="askprice" min="1" step="1" value="'+(kind===3?500:68)+'"></label><p class="sub">有效期 7 天。成交手续费 2%，向下取整。</p>'+btn('预览订单',()=>{const p=Number(find('#askprice').value);if(!Number.isSafeInteger(p)||p<=0)throw Error('请输入正整数');return tx('list',[kind,t,p,expiry()],kinds[kind]+'　'+ids.map(id).join(' / ')+'　总价 '+cash(p)+'，手续费 '+cash(Math.floor(p*.02))+'，卖家实收 '+cash(p-Math.floor(p*.02)))},true))}
const expiry=()=>Math.floor(Date.now()/1000)+7*86400;
function openSeller(){tab=SELL_TAB;return switchPage('市场')}
function sellPart(partId){
 const part=A(partId);
 if(!part?.model||part.owner!==state.address||part.lock||part.mount)throw Error('部件状态已变化，请刷新后查看出售选项');
 modal('出售 '+badge(part),
  row('<b>指定编号</b><br><small>买家按此编号购买原件，可查看它的参赛履历。</small>',
   btn('按编号挂牌',()=>listing(part.id,2),true))+
  row('<b>同款撮合</b><br><small>与同型号、同版本的求购单按价格撮合。</small>',
   btn('按同款挂牌',()=>listing(part.id,1))));
}
function detachForSale(part,car){
 const index=car.parts.indexOf(part.id),seller=wallet;
 if(index<0)throw Error('装配已变化，请刷新后查看');
 return tx('fit',[car.id,index,0],'从底盘 '+id(car.id)+' 拆下 '+badge(part)+'。拆下后可选择挂牌方式和价格。',()=>{
  if(wallet===seller&&page==='市场'&&tab===SELL_TAB)sellPart(part.id);
 });
}
let workshopSlot=null, workshopPart=0, workshopRace=null, workshopRerun=false, workshopUpdate='';
function resetWorkshop(){
 workshopSlot=null;workshopPart=0;workshopRace=null;workshopRerun=false;workshopUpdate='';
}
function openWorkshop({partId=0,carId=0,race=null,slotIndex=null,rerun=false}={}){
 resetWorkshop();
 const part=A(Number(partId)),cars=ownedCars();
 const owned=part?.owner===state.address;
 const preferred=[owned&&part.mount,Number(carId),garageCar];
 const car=preferred.map(key=>cars.find(c=>c.id===key)).find(Boolean)||cars[0];
 garageCar=car?.id||0;
 workshopSlot=part?.model?slot(part.model)-1:[0,1,2].includes(slotIndex)?slotIndex:null;
 workshopPart=owned&&part.model?part.id:0;
 workshopRace=race;workshopRerun=!!rerun;
 if(part?.model&&!owned)workshopUpdate=badge(part)+' 当前归车手 '+who(part.owner)+' 所有。';
 page='车库';render();
}
function workshopRoute(){
 const params=new URLSearchParams();
 if(garageCar)params.set('car',garageCar);
 if(workshopSlot!==null)params.set('slot',workshopSlot);
 if(workshopPart)params.set('part',workshopPart);
 if(workshopRace)params.set('race',workshopRace.id);
 if(workshopRerun)params.set('rerun','1');
 return '#garage'+(params.size?'?'+params.toString():'');
}
function workshopLock(a){
 if(a.lock)return a.model===0?'整车已挂牌，撤单后可改装':'已挂牌，撤单后可装配';
 if(a.busy>Date.now()/1000)return '正在参赛，比赛结束后可改装';
 return '';
}
function workshopButton(key,title,handler,primary=false,disabled=false){
 return btn(title,handler,primary,disabled).replace('<button ','<button id="workshop-'+key+'" ');
}
function workshopMeasurements(model,edition=0){
 const spec=gradedPart(model,edition);
 if(spec.peakTorque)return [['峰值扭矩',spec.peakTorque,'N·m']];
 if(spec.wetFriction)return [['湿地摩擦系数',spec.wetFriction.toFixed(2),'']];
 const speed=100/3.6;
 return [['下压力',Math.round(spec.downforce*speed*speed),'N'],['空气阻力',Math.round(spec.drag*speed*speed),'N']];
}
function workshopComparison(equipped,candidate){
 const replacement=candidate&&candidate.id!==equipped?.id?candidate:null;
 if(!equipped&&!replacement)return '';
 const current=equipped?workshopMeasurements(equipped.model,equipped.edition):[];
 const preview=workshopMeasurements((replacement||equipped).model,(replacement||equipped).edition);
 const unit=(v,u)=>v+(u?' '+u:'');
 const visual=(part,label)=>'<div><small>'+label+'</small>'+partPicture(part.model,part.id)+'</div>';
 return '<div class="part-comparison">'+(equipped?visual(equipped,'当前装配'):'')+
  (replacement?visual(replacement,'待装配'):'')+'</div><div class="workshop-measures"><table><thead><tr><th>驾驶参数'+
  (slot((replacement||equipped).model)===3?' · 100 km/h':'')+'</th><th>当前装配</th>'+
  (replacement?'<th>换装后</th>':'')+'</tr></thead><tbody>'+preview.map(([name,value,u],i)=>
  '<tr><td>'+name+'</td><td>'+(current.length?unit(current[i][1],u):'空槽')+'</td>'+
  (replacement?'<td>'+unit(value,u)+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'+
  (replacement?'<p class="sub">'+(equipped?.model===replacement.model?'同型号按品质计算加成，表中显示换装前后的实际参数。':
   ['','港湾引擎使用标准扭矩曲线。','高速引擎提升驱动扭矩，有利于在沿岸直道加速。','公路胎使用标准湿路抓地。','雨胎缩短湿地制动距离，入弯时更容易保持走线。','短尾翼的直道风阻较低。','高下压力尾翼提高高速弯中的抓地，也增加直道风阻。'][replacement.model])+'</p>':'');
}
async function raceWorkshopCar(car,race){
 const config=car?[...car.parts]:null;
 await reload();
 const target=car?.id||0;
 if(car){
  const latest=A(car.id);
  if(!latest||!availableCars().some(c=>c.id===car.id)||config.some((n,i)=>n!==latest.parts[i])){
   render();throw Error('参赛配置已变动，请重新核对底盘与三个槽位。');
  }
 }
 if(race)await loadGhost(race);
 rememberRaceCar(target);page='比赛';writeRoute('');
 await startRace();
}
function changeWorkshopFit(car,slotIndex,part,again=false){
 const old=A(car.parts[slotIndex]),slotName=names[slotIndex+1],owner=wallet,race=workshopRace;
 const title=raceCarName([car.id])+' · '+slotName+'槽。'+
  (part?'装入 '+badge(part)+'。':'')+(old?'拆下 '+badge(old)+'，存入你的部件仓库。':'')+
  (again?'装配确认后使用新配置追逐本圈幽灵。':'');
 return tx('fit',[car.id,slotIndex,part?.id||0],title,async()=>{
  if(wallet!==owner||page!=='车库'||garageCar!==car.id)return;
  const updated=A(car.id),expected=part?.id||0;
  if(updated?.parts[slotIndex]!==expected)throw Error('配置已变更，请重新核对当前装配。');
  workshopPart=expected;
  workshopUpdate=part?badge(part)+' 已装入 '+id(car.id)+' 的'+slotName+'槽。':'已拆下'+slotName+'。';
  if(old)workshopUpdate+=badge(old)+' 已回到部件仓库。';
  render();
  if(again&&updated.parts.every(Boolean))await raceWorkshopCar(updated,race);
 });
}
function workshopInventory(loose){
 const items=[...loose].reverse();
 return '<details class="workshop-stock"><summary>我的独立部件 · '+items.length+' 件</summary>'+
  (items.map(a=>'<div class="row" data-stock-id="'+a.id+'"><div class="stock-part">'+partPicture(a.model,a.id)+'<div><b>'+badge(a)+'</b><br><small>'+
   names[slot(a.model)]+'槽 · '+rarity[a.edition]+(a.lock?' · 已挂牌':a.origin?' · 比赛掉落':'')+
   '</small></div></div><div class="flex">'+(garageCar?btn('装配预览',()=>{workshopSlot=slot(a.model)-1;workshopPart=a.id;workshopUpdate='';render()}):'')+
   btn('展签',()=>label(a.id))+(a.lock?btn('查看订单',()=>details(state.orders.find(o=>o.id===a.lock))):
   btn('同款出售',()=>listing(a.id,1))+btn('编号出售',()=>listing(a.id,2)))+'</div></div>').join('')||
   '<p class="muted">仓库里暂时没有独立部件。</p>')+'</details>';
}
function showPartCatalog(initialModel=1){
 let model=initialModel,variant=0;
 modal('配件图鉴','<label class="catalog-selector" for="catalog-model">配件型号<select id="catalog-model">'+
  models.slice(1).map((name,i)=>'<option value="'+(i+1)+'"'+(i+1===model?' selected':'')+'>'+name+'</option>').join('')+
  '</select></label><div id="catalog-study"></div><div class="catalog-variants" aria-label="选择造型"></div>');
 const selector=find('#catalog-model'),choices=find('.catalog-variants'),study=find('#catalog-study');
 function selectVariant(value){
  variant=value;study.innerHTML=inspectStyle(model,variant);
  for(const button of choices.children)button.setAttribute('aria-pressed',String(Number(button.dataset.variant)===value));
 }
 function showModel(){
  choices.innerHTML=partStyles[model].map((name,i)=>'<button type="button" data-variant="'+i+'"><img src="'+partThumbnail(model,i)+'" alt=""><span>'+name+'</span></button>').join('');
  selectVariant(0);
 }
 selector.onchange=()=>{model=Number(selector.value);showModel()};
 choices.onclick=event=>{const button=event.target.closest('button[data-variant]');if(button)selectVariant(Number(button.dataset.variant))};
 showModel();
}
function paintHex(color){return '#'+color.toString(16).padStart(6,'0')}
function paintPool(){
 return '<h3>完赛车漆</h3><p>每位有效完赛车手额外抽取一种车漆，六色各占 1/6。颜色永久解锁，可重复抽中。</p><div class="paint-pool">'+
  paintFinishes.slice(1).map(p=>'<span><i style="--finish:'+paintHex(p.color)+'"></i>'+p.name+'</span>').join('')+'</div>';
}
function paintAward(r){
 const finish=paintFinishes[r.paintReward];
 if(!r.paintReward||!finish)return '';
 const target=A(r.config[0])?.owner===state.address?r.config[0]:0;
 return '<section class="paint-award" data-earned-paint="'+r.paintReward+'"><i style="--finish:'+paintHex(finish.color)+'"></i>'+
  '<div><small>本场车漆</small><h3>'+finish.name+'</h3></div>'+btn('试喷本场车漆',()=>paintStudio(target,r.paintReward))+'</section>';
}
function stickerCatalog(){return state.contracts.StickerCases?stickerDesigns:stickerDesigns.slice(0,5)}
function stickerPool(){
 const boxes=!!state.contracts.StickerCases;
 return '<h3>'+(boxes?'贴纸宝箱':'完赛贴纸')+'</h3><p>'+
  (boxes?(state.network.stickerCaseRate===5?'有效完赛独立抽取，宝箱掉率 5%。':'首场有效完赛可得一箱，之后每场掉率 50%。')+'箱内 20 款各占 5%，可以重复。':'有效完赛额外获得一款贴纸，四款各占 25%。')+
  '</p><div class="sticker-pool">'+stickerCatalog().slice(1).map((s,i)=>'<span>'+stickerIcon(i+1)+s.name+'</span>').join('')+'</div>';
}
function openStickerCase(raceId,record){
 return tx('openStickerCase',[raceId],'开启本场获得的贴纸宝箱，抽取一款车身贴纸。',()=>{
  const opened=state.stickerCases.find(box=>box.raceId===raceId);
  if(!opened?.design)throw Error('请重新读取车库中的贴纸宝箱');
  if(record)results(record);
  const n=opened.design,car=(record?.config[0]??garageCar)||0;
  modal('贴纸宝箱已开启','<div class="case-reveal" data-opened-sticker="'+n+'">'+stickerIcon(n)+
   '<small>车身贴纸 · '+String(n).padStart(2,'0')+' / 20</small><h2>'+stickerDesigns[n].name+'</h2><p>已收入当前钱包的贴纸收藏</p></div>'+
   '<div class="actions">'+btn('试贴这款贴纸',()=>paintStudio(car,n,'sticker'),true)+btn('完成',dismiss)+'</div>');
 });
}
function stickerInbox(){
 const pending=(state.stickerCases??[]).filter(b=>!b.design);
 if(!pending.length)return '';
 return '<details class="case-inbox"><summary>待开启的贴纸宝箱 · '+pending.length+' 箱</summary>'+
  pending.slice().reverse().map(box=>row('赛事 '+escape(box.raceId.slice(0,12))+'…',btn('开启贴纸宝箱',()=>openStickerCase(box.raceId)))).join('')+'</details>';
}
function stickerAward(r){
 const box=state.stickerCases?.find(item=>item.raceId===r.id&&r.address===state.address);
 const n=box?.design||r.stickerReward;
 if(n){
  const target=A(r.config[0])?.owner===state.address?r.config[0]:0;
  return '<section class="paint-award" data-earned-sticker="'+n+'">'+stickerIcon(n)+'<div><small>'+
   (box?'贴纸宝箱 · 已开启':'本场贴纸')+'</small><h3>'+stickerDesigns[n].name+'</h3></div>'+btn('试贴本场贴纸',()=>paintStudio(target,n,'sticker'))+'</section>';
 }
 if(box||r.stickerCase>=2){
  return '<section class="paint-award crate-award" data-sealed-sticker-case>'+stickerCrateArt+
   '<div><small>赛后奖箱掉落</small><h3>贴纸宝箱 × 1</h3><p>内含一款贴纸，也可稍后在车库开启。</p></div>'+
   btn('开启贴纸宝箱',()=>openStickerCase(r.id,r),true)+'</section>';
 }
 return r.stickerCase===1?'<p class="muted">本场未抽到贴纸宝箱。</p>':'';
}
function paintStudio(carId=0,choice,mode='paint'){
 const cars=ownedCars(),car=cars.find(c=>c.id===carId),chassis=car?.id??0;
 const sticker=mode==='sticker',catalog=sticker?stickerCatalog():paintFinishes;
 const installed=(car?car[mode]:(sticker?state.loanerSticker:state.loanerPaint))??0;
 const collection=sticker?state.stickerCollection:state.palette;
 const title=sticker?'车身贴纸':'车身配色';
 let selected=choice??installed;
 const unlocked=n=>n===0||Boolean(collection&(1<<n));
 const locked=car?workshopLock(car):'';
 const target=car??{id:0,parts:[0,0,0]};
 const onCar=n=>n===installed?'使用中':unlocked(n)?'已解锁':'未获得';
 modal(title,'<div class="paint-studio"><label>选择车辆 <select id="paint-target"><option value="0">港务借用车</option>'+
  options(cars,chassis)+'</select></label><div class="car-studio">'+carPreview(target)+'</div>'+
  (sticker?'<p class="sticker-count">已解锁 '+catalog.slice(1).filter((_,i)=>unlocked(i+1)).length+' / '+(catalog.length-1)+' 款</p>':'')+'<div class="paint-options'+(sticker?' sticker-options':'')+'" role="group" aria-label="'+title+'">'+catalog.map((p,n)=>{
   const icon=sticker?stickerIcon(n):'<i style="--finish:'+paintHex(p.color??carAppearance([chassis]).color)+'"></i>';
   return '<button type="button" data-'+mode+'="'+n+'" aria-pressed="false">'+icon+'<span>'+p.name+
    '</span><small>'+onCar(n)+'</small></button>';
  }).join('')+'</div><div class="paint-footer"><p role="status"></p>'+btn(sticker?'应用贴纸':'应用车漆',()=>{
   const change=sticker?(selected?'贴上「'+catalog[selected].name+'」':'移除当前贴纸'):'喷涂为「'+catalog[selected].name+'」';
   return tx(sticker?'applySticker':'applyPaint',[chassis,selected],'为'+raceCarName([chassis])+change,()=>paintStudio(chassis,selected,mode));
  },true)+'</div></div>');
 const studio=find('.paint-studio'),selector=studio.querySelector('select'),canvas=studio.querySelector('canvas');
 const buttons=[...studio.querySelectorAll('[data-'+mode+']')],apply=studio.querySelector('.paint-footer button');
 selector.value=String(chassis);selector.onchange=()=>paintStudio(Number(selector.value),undefined,mode);
 function preview(n){
  selected=n;canvas.dataset[sticker?'previewSticker':'previewPaint']=String(n);
  canvas.setAttribute('aria-label',raceCarName([chassis])+' · '+catalog[n].name);
  for(const button of buttons)button.setAttribute('aria-pressed',String(Number(button.dataset[mode])===n));
  const status=locked||(!personalWallet(wallet)?'连接 MetaMask 后可使用比赛获得的'+(sticker?'贴纸。':'车漆。'):
   n===installed?'正在使用「'+catalog[n].name+'」。':!unlocked(n)?(sticker&&state.contracts.StickerCases?'仅供预览 · 开启贴纸宝箱有机会解锁。':'仅供预览 · 有效完赛有机会解锁。'):'预览中 · 确认后将保存到链上。');
  studio.querySelector('.paint-footer p').textContent=status;
  if(sticker)apply.textContent=n?'应用贴纸':'移除贴纸';
  apply.disabled=!!locked||!personalWallet(wallet)||n===installed||!unlocked(n);
  paintPreviews();
 }
 for(const button of buttons)button.onclick=()=>preview(Number(button.dataset[mode]));
 preview(selected);
 if(sticker){
  const list=studio.querySelector('.sticker-options'),active=buttons[selected];
  list.scrollTop+=Math.max(0,active.getBoundingClientRect().bottom-list.getBoundingClientRect().bottom);
 }
}
function garage(){
 const car=ownedCars().find(c=>c.id===garageCar),loose=mine().filter(a=>a.model&&!a.mount);
 const focused=A(workshopPart);
 if(workshopPart&&focused?.owner!==state.address){
  workshopUpdate=focused?badge(focused)+' 已转手，现由车手 '+who(focused.owner)+' 持有。':'此部件已不在当前钱包的库存中。';
  workshopPart=0;workshopRerun=false;
 }
 const statusMessage=workshopUpdate?'<p class="workshop-update" role="status">'+escape(workshopUpdate)+'</p>':'';
 const head='<div class="toolbar workshop-header"><h2>改装车库</h2><div class="flex"><label>自有底盘 <select id="garagecar"'+
  (car?'':' disabled')+'>'+(car?options(ownedCars(),car.id):'<option>暂无自有车</option>')+'</select></label>'+(state.contracts.PaintShop?btn('车身配色',()=>paintStudio(garageCar)):'' )+((state.contracts.StickerCases||state.contracts.StickerShop)?btn('车身贴纸',()=>paintStudio(garageCar,undefined,'sticker')):'')+btn('换车',showCarPicker)+btn('配件图鉴',()=>showPartCatalog())+btn('去市场出售',openSeller)+'</div></div>';
 if(!car){
  body.innerHTML=head+statusMessage+stickerInbox()+'<section class="sheet workshop-empty"><h3>需要一台自有底盘</h3><p>比赛掉落的配件保存在钱包里。借用车使用固定配置，购买整车后可以为它换装。</p>'+
   (workshopPart?'<p>已持有 '+badge(A(workshopPart))+'。</p>':'')+
   '<div class="actions">'+btn('去市场看整车',()=>{tab=3;return switchPage('市场')},true)+
   workshopButton('race',workshopRace?'用借用车追逐本圈幽灵':'使用借用车参赛',()=>raceWorkshopCar(null,workshopRace))+'</div></section>'+
   workshopInventory(loose);return;
 }
 if(workshopSlot===null){
  const empty=car.parts.indexOf(0),last=loose.filter(a=>!workshopLock(a)).at(-1);
  workshopSlot=empty>=0?empty:last?slot(last.model)-1:0;
 }
 const i=workshopSlot,slotName=names[i+1],equipped=A(car.parts[i]);
 const stock=loose.filter(a=>slot(a.model)===i+1).reverse();
 const candidate=stock.find(a=>a.id===workshopPart),locked=workshopLock(car);
 const available=candidate&&!locked&&!workshopLock(candidate);
 const missing=car.parts.map((n,index)=>n?'':names[index+1]).filter(Boolean);
 const currentInfo=locked||(!missing.length?'三个槽位已装齐 · 传动标称极速 '+setupSpeed(car)+' km/h':'待装 '+missing.join('、'));
 const afterSpeed=candidate?setupSpeed(car,car.parts.map((n,at)=>at===i?candidate.id:n)):null;
 const lastDrop=workshopRace?.prize;
 const setSlot=n=>{workshopSlot=n;workshopPart=car.parts[n]||0;workshopRerun=false;workshopUpdate='';render();find('.workshop-slot[data-slot="'+n+'"]').focus({preventScroll:true})};
 const pins=car.parts.map((n,j)=>'<span class="pin pin-'+j+(j===i?' active':'')+'" data-part-anchor="'+j+'"><button type="button" data-pick-slot="'+j+'">'+names[j+1]+' '+(n?id(n):'空槽')+'</button></span>').join('');
 const slots=car.parts.map((n,j)=>'<button type="button" class="workshop-slot" data-slot="'+j+'" aria-pressed="'+(j===i)+'"><span>'+names[j+1]+'</span><b>'+badge(A(n))+'</b></button>').join('');
 const carActions=car.lock?btn('查看整车订单',()=>details(state.orders.find(o=>o.id===car.lock))):
  btn('整车挂牌',()=>listing(car.id,3),false,!!locked||!!missing.length);
 const candidateInfo=candidate?(candidate.id===lastDrop?'本场掉落 · ':candidate.origin?'比赛掉落 · ':'')+rarity[candidate.edition]+' · '+id(candidate.id):'';
 const equippedStatus=equipped?(equipped.id===lastDrop?'本场掉落 · ':'')+rarity[equipped.edition]+' · 已装在 '+id(car.id):'尚未安装';
 const partOptions='<option value="'+(equipped?.id||0)+'">'+(equipped?'保留 '+badge(equipped):'选择仓库部件')+'</option>'+
  stock.map(a=>'<option value="'+a.id+'"'+(a.id===candidate?.id?' selected':'')+'>'+badge(a)+' · '+partStyleName(a.model,a.id)+' · '+rarity[a.edition]+(a.id===lastDrop?' · 本场掉落':'')+(a.lock?' · 已挂牌':'')+'</option>').join('');
 const canRace=!missing.length&&!locked;
 const ghostRace=workshopRace;
 const fitAndRace=workshopRerun&&candidate&&ghostRace&&car.parts.every((n,j)=>n||j===i);
 const raceTitle=ghostRace?'用此配置追逐本圈幽灵':'用此配置参赛';
 body.innerHTML=head+statusMessage+stickerInbox()+'<div class="workshop-grid"><section class="workshop-car"><div class="toolbar"><div><h3>'+raceCarName([car.id])+'</h3><small>'+rarity[car.edition]+'车架 · '+escape(currentInfo)+' · '+paintFinishes[car.paint??0].name+'</small></div>'+carActions+'</div>'+
  '<div class="car-studio">'+carPreview(car)+pins+'</div>'+
  '<div class="workshop-slots" aria-label="选择装配槽位">'+slots+'</div></section>'+
  '<section class="workshop-bench"><h3>'+slotName+'装配</h3><div class="workshop-mounted" data-equipped="'+(equipped?.id||0)+'"><div><small>'+equippedStatus+'</small><strong>'+badge(equipped)+'</strong></div>'+
  (equipped?btn('展签',()=>label(equipped.id)):'')+'</div>'+
  '<label for="workshop-part">仓库内的'+slotName+' · '+stock.length+' 件</label><select id="workshop-part"'+(!stock.length?' disabled':'')+'>'+partOptions+'</select>'+
  (candidate?'<p class="workshop-origin">'+candidateInfo+(candidate.lock?' · 部件已挂牌':'')+'</p>':'')+
  (!stock.length?'<p class="sub">暂无可替换的'+slotName+'。'+btn('查找同款',()=>{modelKey=(equipped?.model||i*2+1)*4;tab=1;return switchPage('市场')})+'</p>':'')+
  workshopComparison(equipped,candidate)+
  (afterSpeed&&afterSpeed!==setupSpeed(car)?'<p>换装后标称极速 <b>'+afterSpeed+' km/h</b></p>':'')+
  (candidate&&equipped?'<p class="sub">换下的 '+badge(equipped)+' 将回到部件仓库。</p>':'')+
  '<div class="actions workshop-tools">'+(candidate?workshopButton('fit','装入 '+id(candidate.id),()=>changeWorkshopFit(car,i,candidate),!fitAndRace,!available):'')+
  (fitAndRace?workshopButton('fit-race','装配并追逐本圈幽灵',()=>changeWorkshopFit(car,i,candidate,true),true,!available):'')+
  (equipped?workshopButton('remove','拆下 '+id(equipped.id),()=>changeWorkshopFit(car,i,null),false,!!locked):'')+'</div>'+
  (locked?'<p class="workshop-lock">'+escape(locked)+'。</p>':'')+
  '<div class="workshop-start">'+(ghostRace?'<small>本圈幽灵 · '+clock(ghostRace.total)+'</small>':'')+
  workshopButton('race',raceTitle,()=>raceWorkshopCar(car,ghostRace),!candidate,!canRace)+
  (!canRace?'<small>'+(locked||'还需安装'+missing.join('、')+'才能参赛')+'</small>':'')+
  '</div></section></div>'+workshopInventory(loose);
 find('#garagecar').onchange=e=>{
  garageCar=Number(e.target.value);
  if(!candidate)workshopPart=0;
  const next=A(garageCar),reason=raceBlock(next);
  if(!reason){rememberRaceCar(garageCar);workshopUpdate='下场参赛车辆已选为 '+raceCarName([garageCar])+'。'}
  else workshopUpdate=reason+'。';
  render();find('#garagecar').focus({preventScroll:true});
 };
 find('#workshop-part').onchange=e=>{workshopPart=Number(e.target.value);workshopUpdate='';render();find('#workshop-part').focus({preventScroll:true})};
 for(const button of body.querySelectorAll('[data-slot],[data-pick-slot]')){
  button.onclick=()=>setSlot(Number(button.dataset.slot??button.dataset.pickSlot));
 }
}
function recordFor(c){return state.records.filter(r=>r.config[0]===c).sort((a,b)=>a.total-b.total)[0]}
function compare(c,r){
 const config=[c.id,...c.parts];
 const exact=state.records.filter(v=>v.config.every((t,i)=>t===config[i])).sort((a,b)=>a.total-b.total)[0];
 const time=v=>v?clock(v.total)+' · 车手 '+escape(v.driver):'暂无成绩';
 return row('当前车漆',paintFinishes[A(c.id)?.paint??0].name)+(r?row('纪录用漆',paintFinishes[r.paint??0].name):'')+row('当前贴纸',stickerDesigns[A(c.id)?.sticker??0].name)+(r?row('纪录贴纸',stickerDesigns[r.sticker??0].name):'')+'<div class="config-records">'+stat('当前四件套最佳成绩',time(exact))+stat('底盘历史最佳成绩',time(r))+'</div>'+
 '<table><tr><th>槽位</th><th>创造纪录时的配置</th><th>当前配置</th></tr>'+config.map((n,i)=>{
  const old=r?.config[i],different=r&&old!==n;
  return '<tr'+(different?' class="changed"':'')+'><td>'+names[i]+'</td><td>'+(old?btn(badge(A(old)),()=>label(old)):'暂无纪录')+'</td><td>'+(n?btn(badge(A(n)),()=>label(n)):'空槽')+(different?' <small>已更换</small>':'')+'</td></tr>'
 }).join('')+'</table>';
}
function carPreview(car){
 const label=raceCarName([car.id])+' · '+car.parts.map((part,i)=>names[i+1]+' '+badge(A(part))).join('，');
 return '<canvas class="car-preview" data-car-preview="'+car.id+'" data-parts="'+car.parts.join(',')+'" role="img" aria-label="'+escape(label)+'"></canvas>';
}
function paintPreviews(){
 renderCarPreviews(root,canvas=>{
  const parts=canvas.dataset.parts.split(',').map(Number);
  const car=Number(canvas.dataset.carPreview);
  return carAppearance([car,...parts],car?carModels(parts):[1,3,5],canvas.dataset.carType??setupType(car),Number(canvas.dataset.previewPaint??(car?A(car)?.paint:state.loanerPaint)??0),Number(canvas.dataset.previewSticker??(car?A(car)?.sticker:state.loanerSticker)??0));
 });
}
function carDisplay(c){
 return '<div class="car-studio">'+carPreview(c)+c.parts.map((t,i)=>t?'<span class="pin pin-'+i+'" data-part-anchor="'+i+'">'+btn(names[i+1]+' '+id(t),()=>label(t))+'</span>':'').join('')+'</div>';
}
function museum(){
 const cars=state.assets.filter(c=>c.model===0).sort((a,b)=>Number(!!recordFor(b.id))-Number(!!recordFor(a.id)));
 body.innerHTML='<div class="label">COLLECTION HALL</div><h2>数字藏品展馆</h2><p class="muted">点选展车部件，查看原件履历。</p>'+cars.map(c=>{
  const r=recordFor(c.id),o=state.orders.find(v=>v.id===c.lock&&v.kind===3&&v.status===1);
  return '<section class="exhibit"><div>'+carDisplay(c)+'</div><div class="exhibit-info"><small>车主 '+escape(who(c.owner))+'</small><h3>'+raceCarName([c.id])+'</h3>'+compare(c,r)+'<div class="actions">'+
   btn('挑战圈速',async()=>{await loadGhost(r);page='比赛';render()},false,!r)+
   btn('查看配置',()=>modal('展车配置 · '+id(c.id),compare(c,r)))+
   btn(o?'购买整车 '+cash(o.price):'整车未挂牌',()=>details(o),!!o,!o)+'</div></div></section>';
 }).join('');
}
function artFor(m,e,t){return '<div class="artbox edition-'+e+'"><span class="part-id">'+rarity[e]+' · '+id(t)+'</span>'+(m?partPicture(m,t):'<img src="'+rewardArt(0,t)+'" alt="潮汐车架">')+'</div>'}
function label(t){const a=A(t),source=state.records.find(r=>r.id===a.origin&&r.address===a.first),uses=state.records.filter(r=>r.config.includes(t)),trades=state.orders.filter(o=>o.status===2&&o.kind!==4&&o.ids.includes(t)),o=state.orders.find(o=>o.id===a.lock);
 modal('藏品展签 · '+badge(a),(a.model?partInspector(a.model,a.id):artFor(a.model,a.edition,a.id))+'<p><b>'+rarity[a.edition]+'</b> · '+effect[a.model]+'</p>'+row('获得记录',a.origin?'第 '+a.originRank+' 名 · '+escape(who(a.first))+'<br><code>'+escape(a.origin)+'</code>':'创世发行 · '+escape(who(a.first)))+(source?btn('回看获得赛事',()=>viewReplay(source)):'')+'<h3>实际参赛</h3>'+(uses.map(r=>row(escape(r.driver)+' · '+id(r.config[0])+' · 第 '+r.rank+' 名<br><small>'+escape(r.id)+'</small>',btn('回放 '+clock(r.total),()=>viewReplay(r)))).join('')||'<p class="muted">尚无参赛记录</p>')+'<h3>车主与成交</h3>'+row('首任 '+escape(who(a.first))+'　现任 '+escape(who(a.owner)))+(trades.map(o=>row(stamp(o.when)+' · '+kinds[o.kind]+' · '+escape(who(o.maker))+' → '+escape(who(o.buyer)),btn(cash(o.paid),()=>details(o)))).join('')||'<p class="muted">暂无成交</p>')+(state.transfers||[]).filter(v=>v.id===t&&v.from&&v.from!=='0x0000000000000000000000000000000000000000'&&!trades.some(s=>s.hashes?.includes(v.hash))).map(v=>row('直接转移 · '+escape(who(v.from))+' → '+escape(who(v.to)),btn('区块 '+v.block,()=>receipt(v.hash)))).join('')+'<div class="actions">'+(o?.kind===2?btn(o.maker===state.address?'查看我的订单':'购买原件 '+id(t),()=>details(o),true):'')+(a.model&&a.owner===state.address?btn('在车库查看配件',()=>openWorkshop({partId:a.id,carId:a.mount||garageCar})):a.model===0&&a.owner===state.address?btn('改装这辆车',()=>openWorkshop({carId:a.id})):'' )+(a.model?btn('查找同款',()=>{modelKey=a.key;tab=1;page='市场';render()}):'')+'</div>')}
async function viewReplay(r){
 const replay=await api('replay',{id:r.id,address:r.address,includeTraffic:true}),track=replay.trace;
 const duration=track.at(-1)[0];
 const course=courseById(replay.courseId??r.courseId);
 modal(course.name+'赛事回放','<canvas id="playback" style="width:100%"></canvas><p>链上三项摘要校验通过 · '+carTypeName(replay.carType)+' · '+escape(r.driver)+' · '+clock(r.total)+'</p><input aria-label="回放进度" type="range" min="0" max="'+duration+'" step="0.01" value="0" style="width:100%">');
 const canvas=find('#playback'),slider=find('.dialog input');
 const ref=newRun(0,r.id,r.driver,r.config,r.spec,replay.physicsVersion??(track.at(-1).length>=9?2:1),replay.carType??'gt',course.id,replay.grades);
 const traffic=replay.traffic,grid=traffic?.grid.map(p=>Number.isInteger(p.bot)?{appearance:fleetAppearance(p.bot,replay.physicsVersion)}:p);
 let origin=performance.now(),cursor=0,inputIndex=0,raf=0,lastSlider=-Infinity;
 function draw(now){
  if(!canvas.isConnected)return;
  const t=clamp((now-origin)/1000,0,duration);
  while(cursor<track.length-2&&track[cursor+1][0]<t)cursor++;
  const a=track[cursor],b=track[Math.min(cursor+1,track.length-1)],mix=clamp((t-a[0])/(b[0]-a[0]||1),0,1);
  const lerp=i=>(a[i]||0)+((b[i]||0)-(a[i]||0))*mix;
  const inputs=replay.inputs||[];
  while(inputIndex+1<inputs.length&&inputs[inputIndex+1][0]<=t)inputIndex++;
  const keys=inputs[inputIndex]?.[0]<=t?inputs[inputIndex].slice(1):[0,0,0];
  const opponents=grid?.map((p,i)=>{
   const from=traffic.positions[cursor][i],to=traffic.positions[Math.min(cursor+1,track.length-1)][i];
   const value=k=>from[k]+(to[k]-from[k])*mix;
   return {...p,d:value(0),x:value(1),v:value(2),yaw:value(3),nitroActive:!!from[4]};
  });
  paint(canvas,{...ref,paint:replay.paint??0,sticker:replay.sticker??0,t,d:lerp(1),x:lerp(2),v:lerp(3),yaw:lerp(4),steer:lerp(5),slip:lerp(6),rumble:lerp(7),impact:lerp(8),rivalDelay:a[9]||[],opponents,keys,brake:keys[1],nitroMs:lerp(10),nitroActive:!!a[11]},null);
  if(now-lastSlider>75||t>=duration){slider.value=t;lastSlider=now}
  if(t<duration)raf=requestAnimationFrame(draw);
 }
 slider.oninput=()=>{const time=Number(slider.value);cancelAnimationFrame(raf);cursor=0;inputIndex=0;origin=performance.now()-time*1000;raf=requestAnimationFrame(draw)};
 raf=requestAnimationFrame(draw);
}
function sellerView(){
 const orders=state.orders.filter(o=>o.maker===state.address&&o.status===1).reverse();
 const activeOrders=orders.map(o=>row('<b>'+kinds[o.kind]+' · '+cash(o.price)+'</b><br><small>'+
  (o.ids.length?o.ids.map(id).join(' / '):badgeModel(o.key))+'</small>',btn('订单 '+o.id,()=>details(o)))).join('');
 const parts=mine().filter(a=>a.model&&!a.lock).reverse();
 const partRows=parts.map(part=>{
  const car=A(part.mount);
  const blocked=car&&workshopLock(car);
  const location=blocked||(car?'装在底盘 '+id(car.id):'未装车')+' · '+rarity[part.edition]+'版';
  const action=car?btn('拆下并出售',()=>detachForSale(part,car),false,!!blocked):btn('出售部件',()=>sellPart(part.id),true);
  return '<div class="seller-item" data-sell-id="'+part.id+'">'+row('<div class="stock-part">'+partPicture(part.model,part.id)+'<div><b>'+badge(part)+'</b><br><small>'+escape(location)+'</small></div></div>',action)+'</div>';
 }).join('');
 const cars=ownedCars().filter(c=>!c.lock);
 const carRows=cars.map(car=>{
  const blocked=workshopLock(car)||(car.parts.every(Boolean)?'':'装齐引擎、轮胎和尾翼后可挂牌');
  const configuration=[car.id,...car.parts].filter(Boolean).map(id).join(' / ');
  return '<div class="seller-item" data-sell-id="'+car.id+'">'+row('<b>'+raceCarName([car.id])+'</b><br><small>'+
   escape(blocked||configuration)+'</small>',btn('整车挂牌',()=>listing(car.id,3),false,!!blocked))+'</div>';
 }).join('');
 return '<div class="seller-stock"><section class="box"><h3>我的部件</h3>'+
  (partRows||'<p class="muted">当前没有未挂牌的部件。</p>')+'</section><section class="box"><h3>我的赛车</h3>'+
  (carRows||'<p class="muted">当前没有未挂牌的自有赛车。</p>')+'</section></div>'+
  '<section class="box"><h3>我的在挂订单</h3>'+(activeOrders||'<p class="muted">当前没有在挂订单。</p>')+'</section>';
}
function badgeModel(key){return models[Math.floor(key/4)]+' · '+rarity[key%4]+'版'}
function market(){body.innerHTML='<div class="label">RAINPORT EXCHANGE</div><div class="toolbar"><h2>交易市场</h2><b class="price">'+cash(state.balance)+'</b></div><div class="flex market-tabs">'+['按型号买部件','按编号买藏品','买整车','我要出售'].map((n,i)=>btn(n,()=>{tab=i+1;render()},tab===i+1)).join('')+'</div><div id="marketbody"></div>';const box=find('#marketbody');
 if(tab===SELL_TAB){box.innerHTML=sellerView();return}
 if(tab===1){const m=Math.floor(modelKey/4),e=modelKey%4;const open=state.orders.filter(o=>o.key===modelKey&&o.status===1),asks=open.filter(o=>o.kind===1).sort((a,b)=>a.price-b.price||a.id-b.id),bids=open.filter(o=>o.kind===4).sort((a,b)=>b.price-a.price||a.id-b.id),ask=asks.find(o=>o.maker!==state.address),bid=bids.find(o=>o.maker!==state.address);const sales=state.orders.filter(o=>o.key===modelKey&&[1,2].includes(o.kind)&&o.status===2&&o.when>=Date.now()/1000-604800).map(o=>o.paid).sort((a,b)=>a-b),median=sales.length?(sales[(sales.length-1)>>1]+sales[sales.length>>1])/2:null;
 const c=A(garageCar),equipped=c?A(c.parts[slot(m)-1]):null;
 const currentModel=equipped?.model||(!c?[1,3,5][slot(m)-1]:null);
 const currentStats=currentModel?workshopMeasurements(currentModel,equipped?.edition??0):null;
 const difference=workshopMeasurements(m,e).map(([name,value,unit],i)=>name+' '+(currentStats?currentStats[i][1]+' → ':'')+value+' '+unit).join(' / ');

 box.innerHTML='<div class="box"><div class="toolbar"><select id="model">'+models.slice(1).map((v,i)=>'<option value="'+(i+1)+'" '+(m===i+1?'selected':'')+'>'+v+'</option>').join('')+'</select><select id="edition">'+rarity.map((v,i)=>'<option value="'+i+'" '+(e===i?'selected':'')+'>'+v+'版</option>').join('')+'</select></div><p>'+names[slot(m)]+'槽 · '+effect[m]+'</p><small>当前 '+(equipped?badge(equipped):c?'空槽':'借用车 · '+models[currentModel])+' · '+difference+'</small><div class="stats">'+stat('最低卖价',asks.length?cash(asks[0].price):'暂无挂单')+stat('最高求购',bids.length?cash(bids[0].price):'暂无求购')+stat('七日中位价',median===null?'暂无成交':cash(median))+stat('七日成交',sales.length+' 笔')+'</div><div class="actions">'+btn(ask?'买最低价 '+cash(ask.price):'暂无可买同款',()=>details(ask),true,!ask)+btn('挂求购单',()=>modal('求购 '+models[m]+' · '+rarity[e],'<p>最高愿付价将进入托管。低价成交会退回差额，撤单会退还剩余托管款。</p><input id="bidprice" aria-label="最高愿付价" type="number" min="1" value="50"> '+btn('预览求购',()=>{const p=Number(find('#bidprice').value);if(!Number.isSafeInteger(p)||p<1)throw Error('请输入正整数');return tx('bid',[modelKey,p,expiry()],'求购 '+models[m]+' · '+rarity[e]+'版，托管 '+cash(p))},true)))+btn('按最高求购卖出',()=>{const choices=mine().filter(a=>a.key===modelKey&&!a.lock&&!a.mount);modal('选择交付编号',choices.map(a=>row(badge(a),btn('以 '+cash(bid.price)+' 出售',()=>tx('list',[1,a.id,bid.price,expiry()],'按同款出售 '+badge(a)+'，最低成交价 '+cash(bid.price))))).join('')||'没有可出售的空闲同款部件。')},false,!bid)+'</div></div>'+[...asks,...bids].map(o=>row('<div class="stock-part">'+(o.kind===1&&o.ids[0]?partPicture(m,o.ids[0]):'')+'<span>'+kinds[o.kind]+' · '+escape(who(o.maker))+' · 订单 '+o.id+'</span></div>',btn(cash(o.price),()=>details(o)))).join('');
 find('#model').setAttribute('aria-label','部件型号');find('#edition').setAttribute('aria-label','发行版本');find('#model').onchange=ev=>{modelKey=4*+ev.target.value+e;market()};find('#edition').onchange=ev=>{modelKey=m*4+ +ev.target.value;market()};}
 else{const all=state.orders.filter(o=>o.status===1&&o.kind===tab);box.innerHTML=all.map(o=>{const a=A(o.ids[0]);return '<div class="box">'+(tab===2?artFor(a.model,a.edition,a.id):carDisplay({id:o.ids[0],parts:o.ids.slice(1)}))+'<div class="toolbar"><h3>'+badge(a)+'</h3><span class="price">'+cash(o.price)+'</span></div><p class="sub">'+(tab===3?'交付 '+o.ids.map(id).join(' / '):rarity[a.edition]+' · 当前车主 '+escape(who(a.owner)))+'</p>'+btn(tab===2?'查看原件展签':'查看整车交付清单',()=>tab===2?label(a.id):details(o),true)+'</div>'}).join('')||'<p>当前没有有效挂单。</p>'}}
async function receipt(h){
 const rc=await api('receipt',{hash:h});
 const code=v=>'<code>'+escape(v)+'</code>';
 modal('节点交易回执',row('区块号',parseInt(rc.blockNumber,16))+row('状态',Number(rc.status)?'已确认':'执行回退')+
  row('交易哈希',code(rc.transactionHash))+row('发起地址',code(rc.from))+row('合约地址',code(rc.to))+row('事件条数',rc.logs.length)+
  (state.network?.chainId===11155111?'<p><a href="https://sepolia.etherscan.io/tx/'+encodeURIComponent(rc.transactionHash)+'" target="_blank" rel="noopener">在 Sepolia 浏览器核对</a></p>':''));
}
function details(o){const a=A(o.ids[0]),r=o.kind===3?recordFor(a.id):null;const own=o.maker===state.address,p=o.paid||o.price,fee=Math.floor(p*.02);
 modal(kinds[o.kind]+' · 订单 '+o.id,(a?.model?partInspector(a.model,a.id):'')+'<div class="stats">'+stat('总价',cash(p))+stat('手续费',cash(fee))+stat('卖家实收',cash(p-fee))+'</div>'+row('订单状态',status[o.status])+row('有效至',stamp(o.expires))+row('交付清单',o.ids.length?o.ids.map(n=>badge(A(n))).join(' / '):badgeModel(o.key))+(o.kind===3?compare({id:o.ids[0],parts:o.ids.slice(1)},r):'')+'<div class="actions">'+(o.status===1&&own?btn('撤销订单',()=>tx('close',[o.id],'撤销订单 '+o.id+(o.kind===4?'，退回 '+cash(o.price):'，释放挂牌资产'))):o.status===1&&o.kind!==4?btn('购买 '+(o.kind===3?'整车 ':'')+id(o.ids[0]),()=>tx('buy',[o.id,o.price],'购买 '+o.ids.map(id).join(' / ')+'，总价 '+cash(p)+'，手续费 '+cash(fee)+'，卖家实收 '+cash(p-fee)),true):'')+(o.hashes||[]).map(h=>btn('回执 '+h.slice(0,9),()=>receipt(h))).join('')+'</div>')}
function storeWallet(next){
 wallet=next;raceToken='';raceLogin=null;
 if(!personalWallet(next))bindWallet();
 try{sessionStorage.setItem('rp-wallet',wallet)}catch{}
}
async function changeWallet(next){
 storeWallet(next);selectedCar=0;garageCar=0;resetWorkshop();lastResult=null;ghost=null;ghostRec=null;
 await reload();render();
}
let connectingWallet=false;
async function connectWallet(){
 if(connectingWallet)return;
 connectingWallet=true;
 try{
  const provider=await findMetaMask();
  if(!provider){
   modal('连接 MetaMask','<p>请在装有 MetaMask 扩展的桌面浏览器中打开游戏。</p>'+
    '<div class="actions"><a href="https://metamask.io/download/" target="_blank" rel="noopener">安装 MetaMask</a>'+
    btn('重新检测',()=>connectWallet(),true)+'</div>');
   return;
  }
  const address=await selectPersonalWallet(provider,state.network);
  bindWallet(provider);
  await changeWallet(address);
  notice('已连接 MetaMask · '+walletLabel(address));
 }catch(error){
  if(error.code!=='RAINPORT_UNKNOWN_NETWORK')throw error;
  const network=state.network;
  modal('选择游戏网络','<p>'+escape(error.message)+'</p>'+
   (network.localRpcUrl?row('网络名称','弯道档案本地链')+row('RPC 地址','<code>'+escape(network.localRpcUrl)+'</code>')+
    row('链 ID',escape(network.chainId))+row('代币符号','ETH'):'')+
   '<div class="actions">'+btn('重新连接',()=>connectWallet(),true)+'</div>');
 }
 finally{connectingWallet=false}
}
function bindWallet(provider){
 if(walletProvider===provider)return;
 for(const event of ['accountsChanged','chainChanged','disconnect']){
  walletProvider?.removeListener?.(event,walletChanged);
  provider?.on?.(event,walletChanged);
 }
 walletProvider=provider;
}
async function walletChanged(){
 if(connectingWallet||!personalWallet(wallet))return;
 const provider=walletProvider,previous=wallet;
 const next=await visibleWallet(provider,state?.network);
 if(provider!==walletProvider||wallet!==previous||next===previous)return;
 storeWallet(next);location.reload();
}
function walletView(){
 const myOrders=state.orders.filter(o=>o.maker===state.address||o.buyer===state.address).slice().reverse();
 const escrow=myOrders.filter(o=>o.kind===4&&o.status===1&&o.maker===state.address).reduce((n,o)=>n+o.price,0);
 const ledgerInfo=ledgerName()+' · chainId '+state.network.chainId+' · 区块 '+state.block;
 const fields=Object.entries(state.contracts);
 const transactions='<details><summary>合约地址与近期签名</summary>'+
  fields.map(([k,v])=>row(escape(k),'<code>'+escape(v)+'</code>')).join('')+
  state.history.filter(j=>j.w===wallet).slice(0,15).map(j=>row(escape(j.fn)+' · 区块 '+escape(j.b),btn('回执',()=>receipt(j.h)))).join('')+'</details>';
 const connect=btn(personalWallet(wallet)?'重新连接 MetaMask':'连接 MetaMask',connectWallet,true);
 const disconnect=personalWallet(wallet)?btn('断开连接',()=>changeWallet('访客')):'';
 body.innerHTML='<div class="label">DRIVER WALLET</div><div class="toolbar"><h2>'+(personalWallet(wallet)?'MetaMask 钱包':'钱包')+'</h2>'+
  '<div class="actions">'+connect+disconnect+'</div></div>'+
  '<div class="stats">'+stat('可用余额',cash(state.balance))+stat('求购托管',cash(escrow))+stat('持有编号',mine().length)+'</div>'+
  (wallet==='访客'?'<p>连接 MetaMask 后可参赛、装配和交易。</p>':'<p><code>'+escape(state.address)+'</code></p>')+'<small>'+escape(ledgerInfo)+'</small>'+
  (state.network?.localRpcUrl?row('钱包 RPC','<code>'+escape(state.network.localRpcUrl)+'</code>'):'')+
  (personalWallet(wallet)?row('市场 CR 授权额度',escape(state.allowance)+' CR '+(BigInt(state.allowance)>0n?btn('撤销额度',()=>tx('approveCR',[0],'将市场的 CR 授权额度设为零')):'')):'')+'<h3>我的订单</h3>'+
  (myOrders.map(o=>row(kinds[o.kind]+' · '+status[o.status]+' · '+cash(o.paid||o.price),btn('订单 '+o.id,()=>details(o)))).join('')||'<p class="muted">暂无订单。</p>')+transactions;

}
function waitForNode(error){
 closeReward();dismiss();handlers.clear();state=null;
 find('nav').replaceChildren();
 find('.account').textContent='等待节点连接';
 body.innerHTML='<h2>等待本地节点</h2><p>启动游戏服务后即可重新读取链上库存和赛事记录。</p>'+btn('重新连接',openGame,true);
 notice('连接失败 · '+error.message);
}
async function openGame(){
 try{
  closeReward();
  await reload();
  if(personalWallet(wallet)){
   const provider=await findMetaMask();
   const account=await visibleWallet(provider,state.network);
   if(personalWallet(account))bindWallet(provider);
   if(account!==wallet){storeWallet(account);await reload()}
  }
  notice('');
  if(personalWallet(wallet)){
   let token;
   try{token=sessionStorage.getItem('rp-login:'+wallet)}catch{}
   if(token){
    const saved=await requestApi('multi/current',{},wallet,token).catch(()=>null);
    if(saved?.room&&saved.room.phase!=='closed'){acceptRoom(saved.room);scheduleRoom();return}
   }
  }
  if(location.hash.startsWith('#reward=')){
   const params=new URLSearchParams(location.hash.slice(1));
   const race=state.records.find(r=>r.driver===wallet&&r.id===params.get('reward'));
   if(race){showReward(race,{replay:params.get('replay')==='1'});return}

  }
  if(location.hash==='#garage'||location.hash.startsWith('#garage?')){
   const q=new URLSearchParams(location.hash.split('?')[1]);
   const part=A(Number(q.get('part'))),car=A(Number(q.get('car')));
   const race=state.records.find(r=>r.id===q.get('race')&&r.driver===wallet);
   openWorkshop({partId:part?.owner===state.address?part.id:0,carId:car?.owner===state.address?car.id:0,
    slotIndex:/^[012]$/.test(q.get('slot')||'')?Number(q.get('slot')):null,race,rerun:q.get('rerun')==='1'});
   return;
  }
  const resultId=new URLSearchParams(location.hash.slice(1)).get('result');
  const target=state.records.find(r=>r.driver===wallet&&r.id===resultId);
  if(target)results(target);else {page='比赛';render()}
 }catch(e){
  waitForNode(e);
 }
}
window.addEventListener('hashchange',()=>{if(!current&&!busy)openGame()});
openGame();

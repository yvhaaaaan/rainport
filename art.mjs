import {botD,botX} from './physics.mjs';
import {courseById} from './courses.mjs';
import {alignmentFor} from './course-alignment.mjs';
import {inlandCanvasBackdrop,inlandCanvasObjects} from './upland-canvas.mjs';
import {drawHarborBackdrop,drawHarborObjects,drawCourseLights} from './canvas-scenery.mjs';
import {createTrackScene} from './track-scene.mjs';
import {carAppearance,opponentAppearance,fleetAppearance} from './car-appearance.mjs';
import {compatibleRearCar} from './car-preview.mjs';
function fallbackPaint(canvas,r,ghost,attract=false){
 const ctx=canvas.getContext('2d'),w=900,h=450;
 if(canvas.width!==w){canvas.width=w;canvas.height=h}
 const d=r?.d||0,x=r?.x||0,t=r?.t||0,hz=162;
 const poly=(pts,color)=>{ctx.fillStyle=color;ctx.beginPath();pts.forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v));ctx.closePath();ctx.fill()};
 const line=(pts,color,size)=>{ctx.strokeStyle=color;ctx.lineWidth=size;ctx.beginPath();pts.forEach(([u,v],i)=>i?ctx.lineTo(u,v):ctx.moveTo(u,v));ctx.stroke()};
 const hash=i=>{const n=Math.sin(i*127.1+33.79)*43758.5453;return n-Math.floor(n)};
 const course=courseById(r?.courseId),harbor=course.id==='rainport',alpine=course.id==='alpine';
 canvas.dataset.courseId=course.id;
 const station=alignmentFor(course.id),origin=station(d),look=station(d+9),sample={};
 const heading=Math.atan2(look.x-origin.x,origin.z-look.z),co=Math.cos(heading),si=Math.sin(heading);
 const grade=(look.y-origin.y)/9;
 function project(z){
   if(attract){const s=1/(1+z/26);return {x:w*.5-Math.max(0,1-s)**1.8*.52*178-x*384*s,y:hz+(h-hz)*s,wide:420*s+4,s};}
   const p=station(d+Math.min(z,510),sample),dx=p.x-origin.x,dz=p.z-origin.z;
   const ahead=dx*si-dz*co,across=dx*co+dz*si-x*6.30;
   const s=10.5/Math.max(4.8,10.5+ahead);
   return {x:w*.5+s*61*across,y:hz+(h-hz)*s-(p.y-origin.y-grade*ahead)*s*52,wide:420*s+.5,s};
 }
 if(harbor)drawHarborBackdrop(ctx,d,w,h,hz,project);
 else inlandCanvasBackdrop(ctx,course.id,d,heading,w,h,hz,project);
 const far=project(4200),join=project(83*5.2);
 poly([[far.x-2,hz+1],[far.x+2,hz+1],[join.x+join.wide,join.y],[join.x-join.wide,join.y]],'#4a6067');
 for(let n=82;n>=0;n--){const z=n*5.2,a=project(z+5.2),b=project(z),strip=Math.floor((d+z)/12)%2;
  const band=(left,right,color)=>poly([[a.x+left*a.wide,a.y],[a.x+right*a.wide,a.y],[b.x+right*b.wide,b.y],[b.x+left*b.wide,b.y]],color);
  band(-1.095,1.095,harbor?(strip?'#cb713c':'#c5c6bb'):alpine?'#979885':'#b49777');
  band(-1,1,harbor?(strip?'#34474d':'#35484d'):alpine?(strip?'#626c6e':'#646d6d'):(strip?'#806f5d':'#837360'));
  if(strip){if(harbor){band(-.34,-.331,'#c1c7bc');band(.331,.34,'#c1c7bc')}else band(-.010,.010,alpine?'#e4dcad':'#e0b16a')}
  band(-.96,-.95,'#abb4ac');band(.95,.96,'#abb4ac');
 }
 const wet=harbor?Math.max(0,Math.min(1,(2040-d)/360)):0,marker=Math.floor(d/12);
 for(let i=marker+32;i>=marker&&wet>0;i--){
  const z=i*12+hash(i+27)*8-d;if(z<0)continue;
  const q=project(z),rx=q.x+(hash(i)-.5)*q.wide*1.8;
  line([[rx,q.y],[rx+q.wide*.09,q.y]],'rgba(169,192,193,'+(.19*wet)+')',Math.max(.5,q.s*1.7));
 }
 if(harbor){drawHarborObjects(ctx,d,project);drawCourseLights(ctx,d,project);}
 else inlandCanvasObjects(ctx,course.id,course,d,project);
 const liveryColor=appearance=>'#'+appearance.color.toString(16).padStart(6,'0');
 function car(cx,cy,size,col,alpha=1,player=false,appearance,nitroActive=false){
  ctx.save();ctx.translate(cx,cy);ctx.scale(size,size);ctx.globalAlpha=alpha;
  const shape=(pts,c)=>poly(pts,c);ctx.fillStyle='#06111799';ctx.beginPath();ctx.ellipse(0,4,99,12,0,0,Math.PI*2);ctx.fill();
  if(appearance&&r&&!attract){
   const rear=compatibleRearCar(appearance);
   const left=-134,top=-112,width=268,height=134;
   ctx.drawImage(rear.canvas,left,top,width,height);
   if(nitroActive)for(const [x,y] of rear.exhaust){
    const sx=left+x*width,sy=top+y*height;
    const plume=ctx.createRadialGradient(sx,sy,0,sx,sy,8);
    plume.addColorStop(0,'#e2fcff');plume.addColorStop(.37,'#48a9ff');plume.addColorStop(1,'#227bed00');
    ctx.fillStyle=plume;ctx.fillRect(sx-8,sy-8,16,16);
   }
   if(player&&r.keys[1]){
    ctx.shadowColor='#ff563d';ctx.shadowBlur=12;
    for(const points of rear.lights)line(points.map(([x,y])=>[left+x*width,top+y*height]),'#ff694e',2.3);
   }
   ctx.restore();
   return;
  }
  if(appearance?.spec[1]!==0)for(const side of [-1,1]){
   const rain=appearance?.spec[1]===4;
   ctx.fillStyle='#11191c';ctx.fillRect(side<0?-91:rain?64:68,-20,rain?27:23,27);
  }
  shape([[-93,-25],[-83,-41],[-53,-49],[-33,-69],[28,-70],[54,-51],[77,-46],[93,-29],[89,-9],[72,0],[-76,0],[-91,-9]],col);
  shape([[-50,-49],[-30,-65],[26,-66],[47,-50],[24,-45],[-28,-46]],'#162a34');
  shape([[-37,-51],[-26,-62],[22,-63],[36,-54],[3,-56]],'#536976');
  shape([[-87,-32],[-51,-40],[55,-39],[86,-32],[71,-24],[-72,-24]],'#39474b');
  if(appearance?.spec[2]){
   const high=appearance.spec[2]===6,height=high?-54:-43,width=high?93:78;
   for(const side of [-1,1])line([[side*52,-37],[side*54,height+3]],'#151d23',5);
   shape([[-width,height],[width-4,height],[width+1,height+4],[-width+3,height+6]],'#1a252c');
  }
  shape([[-92,-23],[-64,-24],[-56,-12],[57,-12],[64,-24],[91,-22],[86,-9],[62,-3],[-69,-3],[-88,-10]],'#182328');
  for(const side of [-1,1]){line([[side*83,-31],[side*62,-34],[side*28,-33]],'#b73b24',6);line([[side*81,-32],[side*63,-34],[side*31,-33]],'#ff9a5f',2)}
  shape([[-18,-20],[18,-20],[20,-11],[-19,-11]],'#c3bca4');
  ctx.fillStyle='#26333a';ctx.font='bold 6px monospace';ctx.textAlign='center';ctx.fillText(appearance?.plate||'RAIN',0,-14);
  line([[0,-8],[0,-1]],'#778181',2);ctx.restore()
 }
 if(r&&!attract){const rivals=r.opponents??r.bots.map((b,i)=>{const time=Math.max(0,t-(r.rivalDelay?.[i]||0));return {d:botD(time,b,course.id),x:botX(time,b,i),appearance:fleetAppearance(i,r.physicsVersion)}});
  const colors=[0xe3ab66,0x9baeb4,0xa85645,0x768572,0xb5b5a5,0x9c839b,0x82aaa9];
  const cars=rivals.map((driver,i)=>({...driver,c:'#'+colors[i].toString(16),appearance:opponentAppearance(driver,colors[i])}));
  if(ghost)cars.push({...ghost,c:'#78e6db',appearance:ghost.appearance||carAppearance(ghost.config,ghost.spec,ghost.carType,ghost.paint,ghost.sticker),g:1});
  cars.filter(v=>v.d>d-2&&v.d-d<420).sort((a,b)=>b.d-a.d).forEach(v=>{const q=project(Math.max(0,v.d-d+8));car(q.x+q.wide*v.x*.8,q.y-8,q.s*.93,v.c,v.g?.47:1,false,v.appearance,v.nitroActive)});
 }
 const appearance=carAppearance(r?.config,r?.spec,r?.carType,r?.paint,r?.sticker);
 canvas.dataset.carType=appearance.carType;
 car(attract?655:450+x*36,attract?396:415,attract?1.8:1.15,liveryColor(appearance),1,true,appearance,r?.nitroActive);
 for(let i=0;i<Math.ceil(42*wet);i++){const yy=(hash(i+90)*h+t*(70+i%6*17))%h,xx=(hash(i+2)*w+t*42)%w;line([[xx,yy],[xx-3,yy+8]],'rgba(202,228,231,'+(.16*wet)+')',1)}
}
let sceneCanvas=null,activeScene=null,removalWatcher=null;
const fallbackCanvases=new WeakSet();
const replacementCanvases=new WeakMap();
function useFallback(canvas){
 fallbackCanvases.add(canvas);canvas.dataset.renderer='canvas2d';
 if(replacementCanvases.has(canvas))return;
 // The race loop still holds the original canvas. Keep it attached so a lost
 // graphics context does not stop rendering and input feedback for the race.
 if(!canvas.getContext('2d')){
  const replacement=canvas.cloneNode(false);
  replacement.removeAttribute('id');
  canvas.after(replacement);
  canvas.hidden=true;canvas.setAttribute('aria-hidden','true');
  replacementCanvases.set(canvas,replacement);
 }
}
function releaseTrack(canvas){
 if(canvas&&canvas!==sceneCanvas)return;
 removalWatcher?.disconnect();removalWatcher=null;
 activeScene?.dispose();activeScene=null;sceneCanvas=null;
}
function sceneFor(canvas,r){
 if(!fallbackCanvases.has(canvas)){
  if(canvas!==sceneCanvas){
   releaseTrack();
   try{
    activeScene=createTrackScene(canvas,r);sceneCanvas=canvas;
    removalWatcher=new MutationObserver(()=>{if(!canvas.isConnected)releaseTrack(canvas)});
    removalWatcher.observe(document.body,{childList:true,subtree:true});
    canvas.addEventListener('webglcontextlost',()=>{
     if(sceneCanvas!==canvas)return;
     sceneCanvas=null;removalWatcher?.disconnect();removalWatcher=null;
     activeScene?.dispose();activeScene=null;useFallback(canvas);
    },{once:true});
   }catch(error){
    console.warn('当前图形设备使用兼容赛道画面',error);useFallback(canvas);
   }
  }
  return activeScene;
 }
 return null;
}
async function prepareTrack(canvas,frame){
 const world=sceneFor(canvas,frame);
 if(world){
  try{await world.prepare(frame);if(activeScene===world)return;}
  catch(error){
   console.warn('赛道图形预热失败，切换兼容画面',error);
   releaseTrack(canvas);useFallback(canvas);
  }
 }
 fallbackPaint(replacementCanvases.get(canvas)||canvas,frame,null);
}
function paint(canvas,r,ghost,attract=false){
 if(!r||attract){fallbackPaint(canvas,r,ghost,attract);return;}
 const world=sceneFor(canvas,r);
 if(world){
  try{world.render(r,ghost);return;}
  catch(error){
   console.warn('赛道图形中断，继续使用兼容画面',error);
   releaseTrack(canvas);useFallback(canvas);
  }
 }
 fallbackPaint(replacementCanvases.get(canvas)||canvas,r,ghost);
}
export {paint,prepareTrack,releaseTrack};


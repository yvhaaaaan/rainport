import {COURSE_LANDMARKS,districtAt} from './course-scenery.mjs';
import {addCoastLandmark} from './coast-landmarks.mjs';

const smooth=(a,b,n)=>{const t=Math.max(0,Math.min(1,(n-a)/(b-a)));return t*t*(3-2*t)};
const noise=n=>{const x=Math.sin(n*127.1+33.79)*43758.5453;return x-Math.floor(x)};
const mix=(a,b,t)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')';
const seaEdge=d=>76-60*smooth(880,2380,d)-5*smooth(2960,3550,d)+3*Math.sin(d/130);

function polygon(ctx,points,color){
 ctx.fillStyle=color;ctx.beginPath();
 points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
}
function stroke(ctx,points,color,width){
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
 points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
}

export function drawHarborBackdrop(ctx,d,w,h,hz,project){
 const open=smooth(1380,3520,d),sky=ctx.createLinearGradient(0,0,0,hz+3);
 sky.addColorStop(0,mix([19,32,48],[29,49,70],open));sky.addColorStop(.68,mix([68,90,106],[92,119,137],open));
 sky.addColorStop(1,mix([127,142,145],[155,168,169],open));ctx.fillStyle=sky;ctx.fillRect(0,0,w,hz+3);
 const sx=697-d*.018,sy=51+open*6;
 const moon=ctx.createRadialGradient(sx,sy,2,sx,sy,42);moon.addColorStop(0,'#f7eac9');moon.addColorStop(.17,'#e3dfc8');
 moon.addColorStop(.20,'#d1d9c73d');moon.addColorStop(1,'#d1d9c700');
 ctx.fillStyle=moon;ctx.fillRect(sx-43,sy-43,86,86);
 for (const [level,shade] of [[0,'#788d95'],[1,'#556e79']]){
  const hills=[[-12,hz+2]];
  for(let x=-12;x<=w+12;x+=12){
   const a=x+d*(level?.077:.032)+level*191;
   const height=(10+Math.sin(a*.009)*7+Math.sin(a*.022+1.6)*5+Math.sin(a*.043)*2)*(level?.72:1);
   hills.push([x,hz-3-height*(.72+.62*open)]);
  }
  hills.push([w+12,hz+2]);polygon(ctx,hills,shade);
 }
 const floor=ctx.createLinearGradient(0,hz,0,h);
 floor.addColorStop(0,mix([81,99,104],[86,106,108],open));floor.addColorStop(1,mix([27,41,46],[43,58,54],open));
 ctx.fillStyle=floor;ctx.fillRect(0,hz,w,h-hz);
 const edge=[];
 for(let z=1250;z>1;z*=.84){
  const p=project(z);edge.push([p.x+seaEdge(d+z)*p.s*61,p.y]);
 }
 edge.push([project(0).x+seaEdge(d)*61,h], [w+5,h],[w+5,hz+1],[edge[0][0],hz+1]);
 const water=ctx.createLinearGradient(0,hz,0,h);water.addColorStop(0,'#738e99');water.addColorStop(.4,'#496c78');water.addColorStop(1,'#2c4d5a');
 polygon(ctx,edge,water);
 // Each ripple is fixed to a patch of water, so it moves with the shore.
 const start=Math.floor(d/16);
 for(let i=start+51;i>=start;i--){
  const z=i*16+noise(i)*10-d;if(z<0)continue;
  const p=project(z),x=p.x+(seaEdge(d+z)+3+noise(i+9)*36)*p.s*61;
  if(x<w+10)stroke(ctx,[[x,p.y],[x+(3+noise(i+28)*8)*p.s*32,p.y]],'rgba(189,204,202,.4)',Math.max(.55,p.s*1.4));
 }
 const first=Math.floor(d/18);
 for(let i=first+38;i>=first;i--){
  const m=i*18,near=project(Math.max(0,m-d)),far=project(m+18-d),zone=districtAt(m+9);
  const edgePoint=(p,x)=>[p.x+x*p.s*61,p.y];
  const strip=(lo,hi,color)=>polygon(ctx,[edgePoint(near,lo),edgePoint(far,lo),edgePoint(far,hi),edgePoint(near,hi)],color);
  if(zone==='terminal'||zone==='shipyard'||zone==='market'){
   const edge=zone==='market'?16.3:23.5;
   for(const sign of [-1,1]){
    strip(sign*7.4,sign*edge,zone==='market'?'#596561':'#53636a');
    if(i%4===0)stroke(ctx,[edgePoint(near,sign*9.2),edgePoint(near,sign*(edge-.6))],'#718084',Math.max(.5,near.s*1.4));
   }
  }else if(zone==='ferry'){
   strip(7.6,10.4,'#73817d');
  }else if(zone==='headland'){
   strip(-7.35,-8.7,'#676e60');strip(7.35,8.65,'#777d6b');
  }
  if(zone==='bridge'||zone==='ferry'){
   const p=edgePoint(near,seaEdge(m)),q=edgePoint(far,seaEdge(m+18));
   stroke(ctx,[p,q],'#859396',Math.max(.6,near.s*4));
  }
 }
}

// Coordinates are road-relative metres. Boxes, roof gables and window reveals
// all use the same projection as the road rather than a screen-fixed skyline.
function painter(ctx,project,d,object){
 const near=Math.max(-15,object.d-d),side=Math.sign(object.x)||1;
 const rotation=object.id==='ferry'?-.96:object.id==='market'?-.64:
  object.id==='customs'?-.23:object.id==='drydock'?.55:0;
 const sn=Math.sin(rotation),cs=Math.cos(rotation);
 function point(x,y,z){
  const p=project(Math.max(-15,object.d+z*cs-x*sn-d));
  return [p.x+(object.x+x*cs+z*sn)*p.s*61,p.y-y*p.s*54];
 }
 const face=(vertices,color)=>polygon(ctx,vertices.map(v=>point(...v)),color);
 const wire=(vertices,color,metres)=>stroke(ctx,vertices.map(v=>point(...v)),color,
   Math.max(.58,metres*54*project(near).s));
 function block(x,y,z,w,h,l,front,wall,top){
  const a=x-w/2,b=x+w/2,e=z-l/2,f=z+l/2,q=side>0?a:b;
  face([[q,y,e],[q,y+h,e],[q,y+h,f],[q,y,f]],wall);
  face([[a,y,e],[b,y,e],[b,y+h,e],[a,y+h,e]],front);
  face([[a,y+h,e],[b,y+h,e],[b,y+h,f],[a,y+h,f]],top);
 }
 const disc=(x,y,z,r,c)=>{
  const [cx,cy]=point(x,y,z),radius=Math.max(.5,r*54*project(Math.max(-15,object.d+z-d)).s);
  ctx.fillStyle=c;ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.fill();
 };
 return {point,face,wire,block,disc,side};
}
const metal='#344b55',sunMetal='#778e91',dark='#273b45',brick='#a47962',gold='#eacb93';
function customs({block,face,disc,wire}){
 block(0,0,1,13,6.9,21,brick,'#826253','#6e7777');
 block(0,.1,1,13.37,.45,21.5,'#647574','#667475','#98a094');
 block(0,6.82,1,13.7,.36,21.6,'#bfaa8e','#b7a28b','#d5c0a1');
 face([[-6.8,7,11.8],[0,10,10.8],[0,10,-8.8],[-6.8,7,-9.8]],'#445d62');
 face([[-6.8,7,-9.8],[0,10,-8.8],[6.8,7,-9.8]],'#9e7961');
 for(let i=-2;i<=2;i++){
  block(i*2.3,3.9,-9.53,1.35,1.8,.18,'#394c54',dark,'#cdb995');
  wire([[i*2.3-.45,4.72,-9.65],[i*2.3+.45,4.72,-9.65]],gold,.09);
 }
 for(let z=-6;z<=10;z+=4)block(-6.55,1.3,z,.22,3.4,1.5,'#a39980','#4b6268','#beb39c');
 block(0,.5,-9.6,2.35,2.77,.38,'#374c54',metal,'#d1b39a');
 block(0,3.2,-9.9,3.6,.37,1.65,'#445b64',metal,'#98a5a1');
 block(-3.7,6.9,-2.4,4.1,6.8,4.8,'#b69073','#9c775f','#d2b793');
 block(-3.7,13.4,-2.4,4.8,.45,5.4,dark,metal,sunMetal);
 face([[-6.1,13.85,-5.1],[-3.7,16.7,-2.4],[-1.3,13.85,-5.1]],'#4a666d');
 face([[-6.1,13.85,-5.1],[-3.7,16.7,-2.4],[-6.1,13.85,.3]],'#759093');
 disc(-3.7,11.9,-4.85,.85,'#f1d6a1');wire([[-3.7,12.5,-4.91],[-3.7,11.9,-4.91],[-3.23,11.8,-4.91]],dark,.13);
}
function drydock({block,face,wire}){
 // Hull on its keel blocks under the travelling gantry.
 for(const z of [-12,-3,6,15])block(2,0,z,6,1.2,1.2,'#514a41','#66706a','#918b74');
 face([[-3,4.8,-15],[7,4.8,-15],[7,4.8,16],[3,4.8,20],[-3,4.8,16]],'#849898');
 face([[7,4.8,-15],[4,1.1,-10],[4,1.1,13],[7,4.8,16]],'#985e4c');
 face([[-3,4.8,-15],[7,4.8,-15],[4,1.1,-10],[1,1.1,-10]],'#956953');
 for(let z=-12;z<=12;z+=4)wire([[7,4.8,z],[5.9,3.4,z+.4],[4,1.1,z+1.4]],'#6d534a',.15);
 for(const z of [-7,8]){
  for(const x of [-11,11]){
   block(x,0,z,1.55,19.5,1.4,'#ae784d','#815f47','#c19c73');
   wire([[x-2,.45,z],[x,13,z],[x+2,.45,z]],'#967454',.55);
  }
  block(0,18,z,28,2.7,1.85,'#b8885e','#8d684d','#d0a77a');
  for(let x=-11;x<10;x+=4)wire([[x,18.2,z-1],[x+2,20.2,z-1],[x+4,18.2,z-1]],'#6e5749',.15);
 }
 for(const x of [-11,11]){
  block(x,18.3,.5,1.3,1.8,18,'#a17e58','#a27151','#c29566');
  wire([[x,18.3,-7],[x,20.3,.5],[x,18.3,8]],'#745c4e',.26);
 }
 block(0,20.6,-3,2.4,1.4,17,metal,dark,sunMetal);
 block(6,15.7,-7,2.05,2.1,2,'#8e9a8f','#647a7b','#a7a88e');
 block(6,16.6,-8.03,1.55,.74,.06,'#304c59',metal,sunMetal);
 wire([[2,18.7,-5],[2,9,-5],[3,8.8,-5]],dark,.1);
}
function market({block,face,wire}){
 block(0,0,0,12,4.5,28,'#a08365','#957b64','#918673');
 for(const x of [-4,0,4])block(x,1.25,-14.1,2.5,2.3,.18,'#3d5154',dark,'#b4a88c');
 block(0,3.72,-14.26,12.3,.38,.64,'#b8b194','#8f947d','#cbbf9f');
 for(let z=-12;z<=12;z+=6){
  face([[-6.5,4.45,z-3],[6.5,4.45,z-3],[6.5,6.6,z],[-6.5,6.6,z]],'#566e72');
  face([[-6.5,6.6,z],[6.5,6.6,z],[6.5,4.45,z+3],[-6.5,4.45,z+3]],'#829493');
  block(-6.05,.4,z,.2,2.7,3.7,'#574d43','#4c5050','#aca58c');
  face([[-6.1,3.8,z-2.5],[-6.1,3.8,z+2.5],[-9,2.95,z+2.5],[-9,2.95,z-2.5]],z%12?'#ba7863':'#c3ad83');
  wire([[-8.9,0,z-2.5],[-8.9,2.95,z-2.5]],'#5e5146',.12);
  block(-7.25,0,z,1.7,.75,2.8,'#ab8d5d','#85744f','#bdad77');
 }
}
// Reuse the surveyed WebGL pylons, cable fans and deck-edge anchors. Bake
// their draw order once. Thin stays and rails need just one stroke in Canvas.
function bridgeDrawing(){
 const pieces=[];
 const css=(c,f=1)=>'rgb('+[16,8,0].map(s=>Math.round(((c>>s)&255)*f)).join(',')+')';
 function add(points,color,width=0){
  const depths=points.map(p=>p[2]),lo=Math.min(...depths),hi=Math.max(...depths);
  pieces.push({points,color,width,lo,hi,mid:(lo+hi)/2});
 }
 function box(x,y,z,w,h,l,c){
  const x0=x-w/2,x1=x+w/2,y0=y-h/2,y1=y+h/2,z0=z-l/2,z1=z+l/2,inside=x>0?x0:x1;
  if(w<.31&&h<.4){add([[x,y,z0],[x,y,z1]],css(c),Math.max(w,h));return;}
  const slices=Math.ceil(l/16),deck=y<5.3?y1:y0;
  for(let i=0;i<slices;i++){
   const a=z0+i*l/slices,b=z0+(i+1)*l/slices;
   add([[inside,y0,a],[inside,y0,b],[inside,y1,b],[inside,y1,a]],css(c,.83));
   add([[x0,deck,a],[x1,deck,a],[x1,deck,b],[x0,deck,b]],css(c));
  }
  add([[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0]],css(c,.93));
 }
 addCoastLandmark('bridge',{
  box,light:box,face:(points,c)=>add(points,css(c)),
  beam:(a,b,w,c)=>add([a,b],css(c),w)
 });
 pieces.sort((a,b)=>b.mid-a.mid);
 return {pieces,start:Math.min(...pieces.map(p=>p.lo)),end:Math.max(...pieces.map(p=>p.hi))};
}
let canvasBridge;
function bridge(ctx,project,distance){
 const {pieces,start,end}=canvasBridge??=bridgeDrawing();
 const near=-15-distance;
 if(end<=near||distance+start>660)return;
 const slices=new Map();
 function slice(z){
  if(!slices.has(z))slices.set(z,project(distance+z));
  return slices.get(z);
 }
 ctx.save();ctx.globalAlpha=1-smooth(345,660,distance+start);
 for(const {points,color,width,lo,hi} of pieces){
  if(hi<=near)continue;
  let visible=points;
  if(lo<near){
   visible=[];
   for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    if(a[2]>=near)visible.push(a);
    if((!width||i===0)&&(a[2]<near)!==(b[2]<near)){
     const t=(near-a[2])/(b[2]-a[2]);
     visible.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near]);
    }
   }
  }
  const screen=visible.map(([x,y,z])=>{
   const p=slice(z);
   return [p.x+x*61*p.s,p.y-y*54*p.s];
  });
  if(width){
   const mid=(visible[0][2]+visible[1][2])/2;
   stroke(ctx,screen,color,Math.max(.55,width*54*slice(mid).s));
  }else polygon(ctx,screen,color);
 }
 ctx.restore();
}
function ferry({block,face,wire,disc}){
 face([[-4.7,2.8,-14],[0,3.35,-19],[0,.55,-16],[-3.6,.30,-11],
  [-3.7,.31,13],[-4.9,3,15]],'#344f60');
 face([[-4.7,2.8,-14],[0,3.35,-19],[0,2.98,-18.72],[-4.6,2.54,-13.8],[-4.8,2.71,14.7],[-4.9,3,15]],'#c6c4a8');
 face([[-4.7,2.8,-14],[4.7,2.8,-14],[4.9,3,13],[-4.9,3,13]],'#adaca0');
 block(0,2.8,0,8.5,3.4,24,'#d6d7c9','#bdc7c2','#e0dfcd');
 block(0,6.2,-2.5,6.6,2.3,13,'#d6d8c9','#b7c3be','#d7dbcd');
 for(let z=-10;z<11;z+=2.6)block(-4.28,4.2,z,.13,1.05,1.55,dark,'#3d5661','#93a5a6');
 for(const x of [-2.2,0,2.2])block(x,6.67,-9.04,1.65,1.05,.12,metal,dark,'#95b0b2');
 for(let z=-7;z<4;z+=2.3)block(-3.34,6.7,z,.14,.95,1.45,metal,'#465f6b',sunMetal);
 wire([[-4.45,3.85,-13.1],[-4.62,3.98,13.2]],'#e4dbc2',.1);
 block(.8,6.25,6.8,2.5,4.8,2.7,'#bd7153','#9e604f','#424e56');
 wire([[-1,8.5,-4],[-1,12,-4]],gold,.14);disc(-1,12,-4,.25,'#f6d999');
}
function lighthouse({block,face,disc}){
 face([[-15,0,-7],[-11,.7,-10],[-7,1.7,-8],[-2,2.2,-8],[5,.8,-8],[10,.4,-4],[14,0,3],[7,0,10],[-7,0,13]],'#4c6166');
 face([[-15,0,-7],[-7,1.7,-8],[-2,2.2,-8],[4,2.2,-4],[-4,2.9,4],[-10,1,6]],'#788479');
 face([[-7,1.7,-8],[-4,2.4,-4],[-10,1,6]],'#92a094');
 const rings=[[2.5,1.3],[2.1,6.9],[1.95,10.1],[1.58,16.8],[1.54,18.1]];
 for(let j=1;j<rings.length;j++){
  const [a,y]=rings[j-1],[b,h]=rings[j];
  for(let k=0;k<8;k++){
   const p=.1+k*Math.PI/4,q=p+Math.PI/4;
   if(Math.cos((p+q)/2)+Math.sin((p+q)/2)>.4)continue;
   const dark=Math.cos(p)<-.4;
   face([[a*Math.cos(p),y,a*Math.sin(p)],[a*Math.cos(q),y,a*Math.sin(q)],
    [b*Math.cos(q),h,b*Math.sin(q)],[b*Math.cos(p),h,b*Math.sin(p)]],j===2?(dark?'#a65747':'#bb6850'):(dark?'#b9beb2':'#e0dbc6'));
  }
 }
 block(0,17.8,0,4.1,.55,4.1,metal,dark,sunMetal);block(0,18.35,0,2.9,2.15,2.9,'#607679','#435d63','#b58363');
 block(0,20.45,0,3.8,.55,3.8,'#9d604c','#85574a','#b57758');disc(0,19.35,-1.5,.52,'#ffe9b5');
 block(5,0,3,5.8,2.8,6.9,'#d0c6aa','#aaac9b','#8b6a58');
 face([[1.7,2.8,-.8],[5,4.5,-.8],[8.3,2.8,-.8]],'#b3a68e');
 face([[1.7,2.8,-.8],[5,4.5,-.8],[5,4.5,6.7],[1.7,2.8,6.7]],'#956a51');
}
const landmarks={customs,drydock,market,ferry,lighthouse};

function roadside(p,district,index,back){
 const {block,face,wire,side}=p;
 if(back){
  if(district==='terminal'||district==='shipyard'){
   const w=12+noise(index)*7,len=15+noise(index+2)*10,ht=5+noise(index+4)*4;
   block(0,0,0,w,ht,len,'#657578','#536669','#8b9390');
   face([[-w*.53,ht,-len*.51],[0,ht+2.3,-len*.51],[w*.53,ht,-len*.51]],'#83918e');
   face([[-side*w*.53,ht,-len*.51],[0,ht+2.3,-len*.51],[0,ht+2.3,len*.51],[-side*w*.53,ht,len*.51]],'#78898b');
   for(let x=-w*.38;x<w*.45;x+=2.8)block(x,ht*.62,-len*.51,1.7,.92,.16,'#a8b4aa',metal,'#687a7e');
   if(district==='shipyard'){
    block(w*.28,ht,4,.9,ht*.83,1,'#63777a','#56686c','#a8aea1');
    block(w*.28,ht*1.81,4,1.22,.25,1.32,'#9b7764','#896c5e','#a5a48d');
   }
  }else if(district==='headland'){
   for(const [x,h,z] of [[-2,4.4,2],[.5,5.7,-.4],[3,3.6,1.3]]){
    block(x,0,z,.3,h*.6,.3,'#4e625c','#465951','#768174');
    face([[x-h*.29,h*.18,z],[x-1,h*.55,z],[x-.35,h,z],[x+.36,h*.86,z],[x+h*.27,h*.25,z]],'#576e65');
   }
  }
  return;
 }
 if(district==='terminal'||district==='shipyard'){
  const length=9+noise(index)*8,height=2.45,fill=index%3?'#6b7d78':'#9d6a57';
  block(0,0,0,3.3,height,length,fill,'#596e70','#8c9b8f');
  for(let z=-length*.43;z<length*.47;z+=1.2)wire([[-side*1.67,.2,z],[-side*1.67,2.25,z]],'#788380',.06);
  for(const x of [-1.28,-.18,.18,1.28])wire([[x,.18,-length/2],[x,2.25,-length/2]],'#756f61',.06);
  if(index%3===1)block(.25,height,.4,3,2.1,length-2,'#99785e','#786957','#b49c77');
 }else if(district==='market'){
  block(0,0,0,4.8,2.6,5.2,'#927867','#817a6a','#9c9280');
  face([[-2.8,2.6,-3],[0,4.1,-3],[0,4.1,3],[-2.8,2.6,3]],'#698184');
 }else if(district==='ferry'){
  for(let z=-3;z<=3;z+=3){block(0,0,z,.38,1.6,.38,'#a59b79','#797c70','#cac2a2');}
  wire([[0,1.1,-3],[0,.8,-1.5],[0,1.1,0],[0,.8,1.5],[0,1.1,3]],'#606e6d',.05);
 }else if(district==='headland'){
  face([[-2,0,-1.7],[-1.4,1.1,-.9],[.1,1.55,0],[2.2,.8,1],[2.6,0,2]],'#586968');
  face([[-1.4,1.1,-.9],[.1,1.55,0],[2.2,.8,1],[.7,.8,-.5]],'#8d9789');
  face([[2.1,0,-2.8],[3.4,.74,-2.5],[4.1,.49,-2],[4.6,0,-1.8]],'#657975');
 }
}
const objects=[...COURSE_LANDMARKS];
for(let i=0;i<49;i++){
 const d=36+i*78+noise(i+12)*34, district=districtAt(d);
 if(district==='bridge'||COURSE_LANDMARKS.some(k=>Math.abs(k.d-d)<51))continue;
 const side=i%3===1?-1:1,x=side*(13+noise(i+31)*13);
 if(side>0&&x>seaEdge(d)-2)continue;
 objects.push({d,x,index:i,district});
}
for(let i=0;i<42;i++){
 const d=72+i*92+noise(i+53)*51, district=districtAt(d);
 if(!['terminal','shipyard','headland'].includes(district)||COURSE_LANDMARKS.some(k=>Math.abs(k.d-d)<63))continue;
 const x=(district==='headland'||i%2?-1:1)*(31+noise(i+86)*19);
 objects.push({d,x,index:i,district,back:true});
}
objects.sort((a,b)=>b.d-a.d);

export function drawHarborObjects(ctx,d,project){
 for(const object of objects){
  const z=object.d-d;
  if(object.id==='bridge'){bridge(ctx,project,z);continue;}
  if(z< -28||z>660)continue;
  ctx.save();ctx.globalAlpha=(1-smooth(345,660,z))*smooth(-28,-15,z);
  const p=painter(ctx,project,d,object);
  if(object.id==='customs'||object.id==='market'||object.id==='drydock'){
   p.face([[-7,0,-8],[9,0,-10],[13,0,14],[-7,0,14]],'rgba(21,36,43,.32)');
  }else if(object.id==='ferry'){
   p.wire([[-5.3,-.05,-13],[-5.8,-.05,5],[-5.2,-.05,15]],'rgba(193,205,196,.58)',.17);
  }
  if(object.id)landmarks[object.id]?.(p);else roadside(p,object.district,object.index,object.back);
  ctx.restore();
 }
}

export function drawCourseLights(ctx,d,project){
 const base=Math.floor(d/36);
 for(let i=base+13;i>=base;i--){
  const distance=i*36,z=distance-d;if(z<0)continue;
  const q=project(z),district=districtAt(distance);
  for(const side of [-1,1]){
   if(district==='headland' || (district==='ferry'&&side>0)){
    if(i%2===1)continue;
    const x=q.x+side*q.wide*1.17,h=q.s*39;
    stroke(ctx,[[x,q.y],[x,q.y-h]],'#cad0bf',Math.max(1,3*q.s));
    stroke(ctx,[[x,q.y-h],[x,q.y-h*.76]],'#d2956e',Math.max(1.2,3.4*q.s));
    continue;
   }
   if((district==='market'||district==='ferry')&&(side>0)!==(i%2===0))continue;
   const x=q.x+side*q.wide*1.2,h=q.s*(district==='market'?143:208),tip=x-side*h*.16;
   stroke(ctx,[[x,q.y],[x,q.y-h*.95],[tip,q.y-h]],'#334a54',Math.max(1,3.6*q.s));
   stroke(ctx,[[tip,q.y-h],[tip+side*h*.055,q.y-h]],district==='shipyard'?'#d6e9e2':'#ffe0ac',Math.max(1.1,3.25*q.s));
  }
 }
}

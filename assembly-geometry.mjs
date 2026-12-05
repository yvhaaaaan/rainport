import {carFixtures} from './car-appearance.mjs';
import {makePartBuilder} from './part-tooling.mjs';

const alloy=[0xaab8bc,.34,.73], raw=[0xb2b4ae,.52,.64], composite=[0x6c747a,.70,.19];
const rubber=[0x252b30,.85,.04], dark=[0x303a40,.56,.39], carbon=[0x272d31,.47,.22];
const brass=[0xbb904b,.42,.66], copper=[0xa45b3a,.49,.61], red=[0x8e322d,.49,.28], blue=[0x456e92,.44,.42];
const bright=[0xd1d8d4,.29,.79];

// Each installed assembly uses the same chassis coordinate system as the bare frame.
export const assemblyMounts={
 gt:{cabin:[0,.33,.37],frontLip:[0,.16,2.27],rear:[0,.30,-2.33],width:.80},
 rally:{cabin:[0,.36,-.10],frontLip:[0,.18,1.91],rear:[0,.27,-1.99],width:.72},
 classic:{cabin:[0,.35,-.04],frontLip:[0,.21,2.08],rear:[0,.28,-2.12],width:.69},
 prototype:{cabin:[0,.23,.02],frontLip:[0,.16,2.04],rear:[0,.37,-2.16],width:.72},
};

function fastener(b,x,y,z,material=bright){b.rod([x,y,z],[x,y+.017,z],.022,material,6)}
function skin(b,points,material){
 const under=points.map(([x,y,z])=>[x,y-.025,z]);
 b.face(points,material);b.face([...under].reverse(),material);
 for(let i=0;i<points.length;i++){
  const next=(i+1)%points.length;
  b.face([points[next],points[i],under[i],under[next]],material);
 }
}

function shell(b,m,model,style){
 const finish=model===7?raw:composite, width=m.width;
 for(const side of [-1,1]){
  const x=side*width;
  const panelZ=m.frontLip[2]-.36;
  const skirt=model===7?.055:.126;
  b.box([x+side*.091,.254,style*.09],[.145,skirt,1.55-style*.15],finish);
  if(style===1)b.box([x+side*.117,.235,.11],[.14,.023,1.29],finish);
  if(style===2){
   for(const z of [-.61,-.46,-.31])b.box([x+side*.13,.275,z],[.054,.044,.063],carbon,[0,.20*side,0]);
  }
  for(let i=0;i<=style;i++){
   b.box([x*.84,.28, panelZ-i*.12],[.095,.067,.055],finish);
  }
 }
}

function cabin(b,m,model,style,type){
 const [cx,y,z]=m.cabin, light=model===10;
 const seatFinish=[red,blue,dark][style], cushion=light?carbon:rubber;
 const seats=type==='prototype'||light?[-.25]:[-.28,.28];
 b.box([cx,y-.04,z],[.99,.09,1.08],dark);
 b.box([cx,y+.43,z+.59],[.98,.12,.19],cushion);
 b.box([-.23,y+.51,z+.585],[.24,.064,.11],alloy);
 b.box([-.23,y+.552,z+.577],[.17,.022,.06],blue);
 b.box([cx,y+.21,z+.075],[.107,.13,.64],carbon);
 const wheel=[];
 for(let i=0;i<=24;i++){
  const a=i*Math.PI/12;
  wheel.push([-.24+.129*Math.cos(a),y+.427+.128*Math.sin(a),z+.35+.036*Math.sin(a)]);
 }
 b.tube(wheel,.018,rubber,9);
 for(const x of [-.348,-.129])b.rod([-.24,y+.427,z+.35],[x,y+.439,z+.355],.017,alloy,8);
 b.rod([-.24,y+.32,z+.319],[-.24,y+.427,z+.35],.019,alloy,8);
 for(const x of seats){
  const wide=light?.26:.36;
  b.box([x,y+.074,z-.078],[wide,.15,.43],seatFinish);
  skin(b,[[x-wide/2,y+.12,z-.26],[x-wide*.45,y+.64,z-.37],[x+wide*.45,y+.64,z-.37],[x+wide/2,y+.12,z-.26]],cushion===carbon?.075:.105,cushion);
  for(const side of [-1,1]){
   b.box([x+side*wide*.5,y+.20,z-.07],[.074,.15,.38],seatFinish,[.02,0,side*.15]);
   b.tube([[x+side*wide*.47,y+.17,z-.05],[x+side*wide*.48,y+.26,z-.25],
    [x+side*wide*.51,y+.40,z-.29],[x+side*wide*.50,y+.56,z-.37]],light?.035:.044,seatFinish,9);
   b.rod([x+side*.068,y+.49,z-.32],[x+side*.095,y+.165,z+.02],.018,style===0?brass:red,8);
  }
  b.box([x,y+.57,z-.39],[.185,.17,.082],seatFinish);
 }
}

function handling(b,f,model,style){
 const wet=model===4,body=wet?blue:red;
 const axle=f.axle;
 for(const z of [f.front,f.rear]){
  b.rod([-f.track*.52,axle,z],[f.track*.52,axle,z],.041,dark);
  for(const side of [-1,1]){
   const x=f.track*side,hub=[x-side*.133,axle,z];
   const top=[x-side*.32,axle+.37+style*.045,z+.068];
   b.rod([x-side*.45,axle-.065,z-.24],hub,.025,alloy);
   b.rod([x-side*.45,axle-.065,z+.24],hub,.025,alloy);
   b.rod(hub,top,.037,body);
   const spring=[];
   for(let i=0;i<=28;i++){
    const t=i/28,a=t*Math.PI*10;
    spring.push([hub[0]+(top[0]-hub[0])*t+.048*Math.cos(a),hub[1]+(top[1]-hub[1])*t,hub[2]+(top[2]-hub[2])*t+.048*Math.sin(a)]);
   }
   b.tube(spring,.010,wet?brass:bright,6);
   b.box([x-side*.088,axle+.127,z+.082],[.095,.13,.11],body);
  }
 }
 const front=f.front-.18;
 b.box([0,axle+.045,front],[.74,.105,.092],body);
 for(const s of [-1,1])b.rod([s*.36,axle+.04,front],[s*(f.track-.18),axle,front+.14],.022,bright);
}

function aero(b,m,model,style){
 const [,y,z]=m.frontLip,w=m.width*(model===6?1.14:1.01),length=(model===6?.40:.23)+style*.045;
 skin(b,[[-w,y,z-.18],[-w*.93,y,z+length],[-w*.58,y,z+length+.02],[w*.58,y,z+length+.02],[w*.93,y,z+length],[w,y,z-.18]],carbon);
 for(const s of [-1,1]){
  b.box([s*w*.90,y+.052,z], [.038,.10,length+.10],style===0?carbon:alloy,[0,0,s*.12]);
  b.rod([s*w*.51,y+.018,z+length*.65],[s*w*.42,y+.21,z-.13],.017,bright,7);
  if(model===6)b.box([s*w*.79,y+.086,z+.04],[.11,.024,.29],carbon,[s*.12,0,0]);
 }
}

function acceleration(b,m,f,model,style,installed){
 const long=model===12,color=long?blue:red;
 const [,y,tail]=m.rear;
 const nose=m.frontLip[2],engineRear=f.engine[2]<0;
 const boxZ=engineRear?f.engine[2]-.44:f.engine[2]-.45;
 const shaftEnd=engineRear?f.rear:f.rear+.12;
 // Gearbox and final drive.
 b.box([0,.29,boxZ],[.40,.29,.43],alloy);
 b.rod([0,.29,boxZ-.26],[0,.29,boxZ+.26],.18,dark,10,.13);
 for(const z of [-.15,-.07,.03,.13])b.box([0,.34,boxZ+z],[.43,.23,.028],alloy);
 b.rod([0,.236,boxZ-.19],[0,.236,shaftEnd],.045,bright,10);
 b.rod([-.46,.29,f.rear],[.46,.29,f.rear],.048,alloy,10);
 b.box([0,.29,f.rear],[.22,.19,.21],dark);
 // Fuel cell on one side, battery and ECU on the other.
 const tankZ=engineRear?.35:-.67;
 b.box([.40,.31,tankZ],[long?.35:.31,.23,.44],alloy);
 for(const z of [-.12,.12])b.box([.40,.43,tankZ+z],[.36,.027,.037],carbon);
 b.rod([.44,.422,tankZ+.08],[.44,.49,tankZ+.08],.041,brass,12);
 b.tube([[.44,.32,tankZ],[.58,.25,tankZ],[.58,.24,f.engine[2]],[.30,.32,f.engine[2]]],.015,copper,7);
 b.box([-.44,.31,tankZ],[.26,.21,.31],dark);
 for(const x of [-.51,-.39])fastener(b,x,.42,tankZ+.09,x<-.45?bright:red);
 b.box([-.44,.30,tankZ-.36],[.23,.10,.21],color);
 for(let i=0;i<4;i++)b.box([-.44,.359,tankZ-.434+i*.043],[.23,.022,.014],alloy);
 b.tube([[-.39,.43,tankZ+.09],[-.56,.28,tankZ+.02],[-.55,.28,tankZ-.36],[-.55,.25,f.engine[2]]],.017,rubber,7);
 // Cooling lines run to the textured radiator behind the nose.
 const radZ=nose-.37,radWidth=long?.73:.60;
 b.box([0,.386,radZ],[radWidth,.37,.11],dark,[style*.08,0,0]);
 for(let i=0;i<9;i++)b.box([0,.23+i*.036,radZ+.064],[radWidth-.026,.014,.018],alloy);
 if(style===1){
  b.box([0,.355,radZ-.132],[radWidth*.84,.29,.094],alloy);
  for(let i=0;i<6;i++)b.box([0,.217+i*.046,radZ-.188],[radWidth*.76,.017,.025],dark);
 }
 if(style===2)for(const x of [-.13,.13])b.rod([x,.325,radZ-.10],[x,.325,radZ-.182],.119,alloy,12);
 for(const s of [-1,1]){
  b.tube([[s*radWidth*.44,.39,radZ],[s*.52,.23,radZ-.24],[s*.61,.23,f.engine[2]],[s*.31,.39,f.engine[2]]],.028,color,8);
  const outlets=long?[-.103,.103]:[0];
  for(const dx of outlets){
   const x=s*(long?.46:.36)+dx;
   b.tube([[s*.36,.26,f.engine[2]],[x,.22,tail+.52],[x,y,tail+.14],[x,y,tail-(installed?.06:.02)]],long?.042:.062,bright,10);
   b.rod([x,y,tail-.065],[x,y,tail+.021],long?.045:.065,alloy,14);
   b.rod([x,y,tail-.068],[x,y,tail-.065],long?.035:.052,carbon,14);
  }
 }
}

export function assemblyGeometry(T,model,style,type,installed=false){
 const b=makePartBuilder(T),m=assemblyMounts[type],f=carFixtures[type];
 if(model===3||model===4)handling(b,f,model,style);
 else if(model<=6)aero(b,m,model,style);
 else if(model<=8)shell(b,m,model,style);
 else if(model<=10)cabin(b,m,model,style,type);
 else acceleration(b,m,f,model,style,installed);
 return b.finish('Assembly '+model);
}

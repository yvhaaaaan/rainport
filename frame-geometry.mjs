import {carFixtures} from './car-appearance.mjs';
import {makePartBuilder} from './part-tooling.mjs';

const alloy=[0xabbeca,.32,.80], alloyWeb=[0x617f90,.39,.61], machined=[0xdce3e2,.25,.82];
const gold=[0xc39557,.32,.68], titanium=[0xaab3bd,.32,.74];
const cageTube=[0xd0d8d3,.36,.35], cagePlates=[0x416e92,.54,.51], skid=[0x818b87,.51,.67];
const steel=[0x653b33,.46,.62], steelFloor=[0x414a50,.58,.55], steelBrackets=[0x434143,.38,.60];
const carbon=[0x1c2530,.29,.23], resin=[0x384b58,.32,.32];
const braid=[[0x1d2832,.27,.22],[0x2d3943,.34,.22],[0x25313d,.30,.21],[0x46525b,.31,.25]];

function link(b,points,r,material,sides=10){
  for(let i=1;i<points.length;i++)b.rod(points[i-1],points[i],r,material,sides);
}
function bolts(b,x,z,y,material,spacing=.16){
  for(const dx of [-spacing*.5,spacing*.5])b.rod([x+dx,y,z],[x+dx,y+.018,z],.025,material,6);
}
function pickup(b,x,z,y,material){
  b.box([x,y,z],[.18,.092,.26],material);
  b.box([x,y+.065,z],[.18,.045,.11],material);
  for(const dz of [-.080,.081])bolts(b,x,z+dz,y+.048,machined,.096);
}
function plate(b,points,depth,material){
  const base=points.map(([x,y,z])=>[x,y-depth,z]);
  b.face(points,material);b.face([...base].reverse(),material);
  for(let i=0;i<points.length;i++){
    const j=(i+1)%points.length;
    b.face([points[j],points[i],base[i],base[j]],material);
  }
}
function deck(b,width,z0,z1,y,material){
  plate(b,[[-width,y,z0],[-width,y,z1],[width,y,z1],[width,y,z0]],.028,material);
}
function wovenPanel(b,points,rows,columns){
  const [a,d,c,f]=points;
  const point=(i,j)=>{
    const u=i/rows,v=j/columns;
    return a.map((value,k)=>(value+(d[k]-value)*u)*(1-v)+(f[k]+(c[k]-f[k])*u)*v);
  };
  for(let i=0;i<rows;i++)for(let j=0;j<columns;j++){
    const thread=(i+2*j)%4<2?1:0;
    b.face([point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1)],braid[thread*2+(i+j)%2]);
  }
}

function gtFrame(b,f){
  const front=f.front,rear=f.rear;
  deck(b,.68,-.87,1.12,.177,alloyWeb);
  for(const z of [-.86,.05,.89])b.box([0,.204,z],[1.37,.085,.115],alloy);
  for(const s of [-1,1]){
    const x=s*.75,rail=s*.56,pick=s*(f.track-.193);
    b.box([x,.255,.109],[.15,.195,1.94],alloy);
    b.box([x,.356,.109],[.18,.022,1.98],machined);
    for(const z of [-.74,.80]){
      plate(b,[[x,.365,z-.12],[x,.365,z+.12],[s*.52,.365,z+.12]],.038,alloyWeb);
      bolts(b,x,z+.058,.365,gold,.09);
    }
    link(b,[[x,.27,.97],[rail,.39,front],[s*.47,.31,1.99]],.053,alloy);
    link(b,[[x,.28,-.86],[pick,.40,rear],[s*.44,.33,-2.04]],.058,alloy);
    link(b,[[x,.24,-.70],[s*.39,.27,-1.45],[s*.44,.33,-2.04]],.044,alloyWeb);
    link(b,[[x,.33,-.67],[s*.65,.92,-.69],[s*.42,.42,-1.72]],.042,alloy);
    link(b,[[s*.65,.92,-.69],[s*.39,.56,-.78],[x,.33,-.87]],.033,alloyWeb);
    pickup(b,pick,front,.34,gold);pickup(b,pick,rear,.35,gold);
    b.box([s*.35,f.engine[1],f.engine[2]+.14],[.17,.12,.35],gold);
    bolts(b,s*.35,f.engine[2]+.17,f.engine[1]+.065,machined,.082);
  }
  for(const [y,z,w] of [[.39,front,1.16],[.29,1.97,.98],[.39,rear,1.37],[.33,-2.04,.90],[.92,-.69,1.29]]){
    b.rod([-w/2,y,z],[w/2,y,z],.043,alloy);
  }
  b.rod([-.53,.23,1],[.53,.255,1.71],.030,alloyWeb);
  b.rod([.53,.23,1],[-.53,.255,1.71],.030,alloyWeb);
}

function rallyFrame(b,f){
  deck(b,.65,-1.58,1.36,.185,steelFloor);
  deck(b,.58,1.20,1.92,.158,skid);
  for(const x of [-.46,-.25,0,.25,.46]){
    b.box([x,.179,1.53],[.049,.036,.55],machined);
    b.rod([x,.199,1.79],[x,.218,1.79],.026,steelBrackets,6);
  }
  const footY=.28,rearPost=-.63,frontPost=.64,topRear=-.62,topFront=.36;
  for(const s of [-1,1]){
    const x=s*.68,roof=s*.51,pick=s*(f.track-.185);
    b.box([x,.25,-.05],[.135,.18,2.95],cagePlates);
    b.tube([[x,footY,frontPost],[x,.67,.72],[roof,1.24,topFront],[roof,1.29,.21]],.041,cageTube);
    b.tube([[x,footY,rearPost],[x,.82,-.67],[roof,1.29,topRear],[s*.40,1.31,-.66]],.044,cageTube);
    link(b,[[roof,1.29,.24],[roof,1.31,topRear],[s*.59,.32,-1.51]],.039,cageTube);
    b.rod([x,.33,rearPost],[x,.74,frontPost],.032,cageTube);
    b.rod([x,.33,frontPost],[x,.83,rearPost],.032,cageTube);
    b.rod([x,.37,frontPost],[pick,.45,f.front],.054,cagePlates);
    b.rod([x,.33,rearPost],[pick,.42,f.rear],.049,cagePlates);
    for(const [y,z] of [[.44,f.front],[.40,f.rear]])pickup(b,pick,z,y,cagePlates);
    b.box([s*.38,f.engine[1],f.engine[2]],[.18,.13,.28],cagePlates);
    for(const z of [frontPost,rearPost,-1.51]){
      b.box([x,.309,z],[.20,.056,.20],cagePlates);
      bolts(b,x,z+.062,.336,machined,.145);
    }
  }
  for(const [z,y,w] of [[topRear,1.31,.52],[topFront,1.24,.51],[rearPost,.73,.67],[f.front,.37,.64],[f.rear,.31,.64],[1.83,.32,.52]]){
    b.rod([-w,y,z],[w,y,z],.039,cageTube);
  }
  b.rod([-.50,1.25,topFront],[.50,1.31,topRear],.030,cageTube);
  b.rod([.50,1.25,topFront],[-.50,1.31,topRear],.030,cageTube);
  b.rod([-.49,1.26,topRear],[.67,.32,rearPost],.033,cageTube);
}

function steelRail(b,points,material){
  for(let i=1;i<points.length;i++){
    const [a,d]=[points[i-1],points[i]];
    const left=[],right=[];
    for(const [x,y,z] of [a,d]){
      left.push([x-.089,y+.105,z],[x-.089,y-.092,z]);
      right.push([x+.089,y+.105,z],[x+.089,y-.092,z]);
    }
    const [lt,lb,lt2,lb2]=left,[rt,rb,rt2,rb2]=right;
    b.face([lt,lt2,rt2,rt],material);b.face([lb,rb,rb2,lb2],material);
    b.face([lt,lb,lb2,lt2],material);b.face([rt,rt2,rb2,rb],material);
    if(i===1)b.face([lt,rt,rb,lb],steelBrackets);
    if(i===points.length-1)b.face([lt2,lb2,rb2,rt2],steelBrackets);
  }
}
function classicFrame(b,f){
  for(const z of [-1.83,-1.05,-.38,.52,1.27,1.82]){
    const width=z>1.55?.93:z<-1.75?1.02:1.29;
    b.box([0,.247,z],[width,.11,.154],z===.52?steelBrackets:steel);
  }
  b.tube([[0,.21,-1.67],[0,.249,-1.18],[0,.31,.13],[0,.337,.97]],.098,steelBrackets,12);
  b.rod([0,.258,-1.66],[0,.333,.97],.043,machined,12);
  for(const s of [-1,1]){
    const x=s*.65;
    steelRail(b,[[s*.49,.26,-2.05],[s*.58,.41,f.rear],[x,.245,-.79],[x,.232,.76],
      [s*.52,.33,f.front],[s*.46,.285,2.02]],steel);
    b.box([s*.40,.208,-.16],[.50,.044,1.83],steelFloor);
    for(const dx of [.22,.34,.46,.58])b.box([s*dx,.239,-.16],[.033,.026,1.56],steelFloor);
    for(const z of [-.69,.56]){
      b.box([s*.70,.326,z],[.23,.088,.27],steelBrackets);
      bolts(b,s*.70,z,.376,machined,.163);
    }
    pickup(b,s*(f.track-.16),f.front,.40,steelBrackets);
    pickup(b,s*(f.track-.14),f.rear,.44,steelBrackets);
    b.box([s*.38,f.engine[1]+.035,f.engine[2]],[.20,.11,.28],titanium);
    bolts(b,s*.38,f.engine[2],f.engine[1]+.091,machined,.11);
  }
}

function prototypeFrame(b,f){
  deck(b,.49,-.98,1.07,.156,carbon);
  const rear=-.88,front=.62;
  const bulk=[[rear,.60,.56],[front,.45,.42],[1.10,.35,.32]];
  for(const [z,y,w] of bulk)b.box([0,(y+.20)/2,z],[w*2,y-.20,.102],carbon);
  for(const s of [-1,1]){
    const inner=.31,outer=.69;
    const sideTop=[[inner,.60,rear],[.28,.46,front],[outer,.42,front],[outer,.56,rear]].map(([x,y,z])=>[s*x,y,z]);
    const outerWall=[[outer,.19,rear],[outer,.19,front],[outer,.42,front],[outer,.56,rear]].map(([x,y,z])=>[s*x,y,z]);
    if(s===-1){sideTop.reverse();outerWall.reverse()}
    plate(b,sideTop.map(([x,y,z])=>[x,y-.004,z]),.032,carbon);
    wovenPanel(b,sideTop,37,14);
    wovenPanel(b,outerWall,37,14);
    const wall=[[s*inner,.19,rear],[s*.28,.19,front],[s*.28,.46,front],[s*inner,.60,rear]];
    b.face(s===1?wall:[...wall].reverse(),resin);
    link(b,[[s*inner,.61,rear],[s*.28,.468,front],[s*.22,.37,1.12]],.023,resin);
    link(b,[[s*outer,.185,rear],[s*outer,.185,front],[s*.35,.169,1.16]],.028,carbon);
    plate(b,[[s*.12,.37,1.13],[s*.28,.46,front],[s*.56,.42,front],[s*.35,.37,1.14]],.08,resin);
    b.rod([s*.32,.31,1.04],[s*(f.track-.19),.33,f.front],.045,titanium);
    link(b,[[s*.51,.47,rear],[s*.34,.35,-1.15],[s*(f.track-.18),.31,f.rear],[s*.41,.24,-2.04]],.042,titanium);
    b.rod([s*.51,.21,rear],[s*.41,.24,-2.04],.033,titanium);
    for(const z of [f.front,f.rear])pickup(b,s*(f.track-.18),z,.31,titanium);
    b.box([s*.29,f.engine[1]+.022,f.engine[2]],[.13,.09,.25],gold);
    bolts(b,s*.29,f.engine[2],f.engine[1]+.071,titanium,.085);
    bolts(b,s*.50,-.81,.552,gold,.14);
  }
  b.tube([[-.315,.54,-.79],[-.25,.81,-.77],[-.15,.95,-.77],[.15,.95,-.77],[.25,.81,-.77],[.315,.54,-.79]],.042,resin);
  b.rod([-.52,.32,f.front],[.52,.32,f.front],.043,titanium);
  b.rod([-.44,.25,-2.04],[.44,.25,-2.04],.039,titanium);
  b.box([0,.196,1.66],[.47,.16,.62],carbon);
  wovenPanel(b,[[-.235,.278,1.35],[-.235,.278,1.97],[.235,.278,1.97],[.235,.278,1.35]],20,13);
}

const builders={gt:gtFrame,rally:rallyFrame,classic:classicFrame,prototype:prototypeFrame};
export function frameGeometry(T,type){
  const builder=makePartBuilder(T);
  builders[type](builder,carFixtures[type]);
  return builder.finish(type+' frame');
}

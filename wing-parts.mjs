import {makePartBuilder} from './part-tooling.mjs';

const laminate=[0x394348,.36,.32], carbon=[0x30393e,.43,.25];
const graphite=[0x434c50,.39,.61], alloy=[0x818786,.36,.74], fastener=[0xa5abad,.31,.78];
const wingNames=[
  ['燕尾短翼','桥架短翼','鸥翼短翼'],
  ['双层赛道翼','鹅颈悬吊翼','三联耐力翼'],
];

// Half-span stations: fraction, leading-edge Z, chord, leading-edge height,
// trailing-edge rise. +Z points towards the nose and Y=0 is the mounting pad.
const swallow=[[0,.146,.245,.229,.035],[.24,.149,.292,.227,.039],
  [.55,.135,.296,.222,.041],[.80,.071,.234,.216,.036],[1,-.021,.139,.211,.028]];
const bridge=[[0,.144,.298,.247,.043],[.45,.145,.300,.247,.043],
  [.80,.137,.287,.243,.042],[1,.115,.267,.242,.039]];
const gull=[[0,.137,.294,.194,.042],[.43,.133,.282,.195,.043],
  [.70,.087,.253,.210,.041],[.89,.037,.205,.278,.038],[1,-.015,.154,.378,.033]];
const twin=[[0,.211,.363,.319,.056],[.52,.201,.361,.310,.059],[.83,.153,.323,.308,.055],[1,.131,.306,.310,.056]];
const twinFlap=[[0,-.062,.228,.392,.093],[.53,-.073,.226,.389,.092],[.84,-.100,.207,.385,.092],[1,-.107,.198,.384,.090]];
const swan=[[0,.145,.418,.350,.079],[.48,.160,.403,.347,.076],[.78,.139,.383,.343,.073],[1,.083,.314,.334,.065]];
const swanFlap=[[0,-.155,.141,.443,.063],[.48,-.151,.154,.440,.066],[.80,-.148,.151,.436,.066],[1,-.151,.137,.428,.063]];
const cascade=[[0,.219,.299,.297,.044],[.52,.200,.291,.304,.046],[.83,.166,.262,.310,.043],[1,.134,.243,.313,.042]];
const cascadeMiddle=[[0,-.004,.192,.353,.065],[.55,-.018,.187,.360,.068],[1,-.038,.169,.366,.066]];
const cascadeRear=[[0,-.123,.177,.430,.087],[.55,-.129,.177,.438,.090],[1,-.143,.162,.441,.083]];

function sectionAt(stations,spanRatio){
  const u=Math.abs(spanRatio);
  let i=1;
  while(i<stations.length-1&&stations[i][0]<u)i++;
  const a=stations[i-1],b=stations[i],t=(u-a[0])/(b[0]-a[0]);
  return a.slice(1).map((v,k)=>v+(b[k+1]-v)*t);
}

// Inverted, cambered aerofoil with a rounded nose, thick spar section, and
// thin finite trailing edge. End faces have their own normals at the tip.
function blade(T,b,span,stations,material,thickness=.113,camber=.043){
  const bands=22,half=14,count=2*half+1,points=[],faces=[];
  for(let j=0;j<=bands;j++){
    const ratio=2*j/bands-1,x=ratio*span,[z,chord,y,rise]=sectionAt(stations,ratio);
    for(let k=0;k<count;k++){
      const u=(1+Math.cos(Math.PI*k/half))*.5;
      const mid=y+rise*u-4*camber*chord*u*(1-u);
      const h=chord*5*thickness*(.2969*Math.sqrt(u)-.1260*u-.3516*u*u+.2843*u**3-.1015*u**4)+.001*u;
      points.push(x,mid+(k<half?h:-h),z-u*chord);
    }
  }
  for(let j=0;j<bands;j++){
    for(let k=0;k<count-1;k++){
      const a=j*count+k,c=a+count;
      faces.push(a,a+1,c,a+1,c+1,c);
    }
  }
  function duplicate(i){points.push(...points.slice(3*i,3*i+3));return points.length/3-1}
  const edges=[];
  for(let j=0;j<=bands;j++)edges.push([duplicate(j*count+count-1),duplicate(j*count)]);
  for(let j=0;j<bands;j++){
    const [a,b]=edges[j],[c,d]=edges[j+1];faces.push(a,b,c,b,d,c);
  }
  for(const end of [0,bands]){
    const cap=Array.from({length:count},(_,i)=>duplicate(end*count+i));
    const tri=(a,b,c)=>end===0?faces.push(a,b,c):faces.push(a,c,b);
    for(let k=0;k<half;k++){
      const lo=count-1-k;
      tri(cap[k],cap[lo],cap[k+1]);
      if(k+1!==half)tri(cap[k+1],cap[lo],cap[lo-1]);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(faces);
  g.computeVertexNormals();b.add(g,material);g.dispose();
}

// Blank sheet stock follows the (z,y) side elevation. Rounded waterjet
// apertures go through the stock and the bevel, including at oblique angles.
function plate(T,b,x,outline,thickness,material,slots=[],corner=.012){
  const shape=new T.Shape();
  function tangent(p,q){
    const dz=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dz,dy);
    const t=Math.min(corner/len,.24);
    return [p[0]+dz*t,p[1]+dy*t];
  }
  outline.forEach((p,i)=>{
    const a=tangent(p,outline[(i+outline.length-1)%outline.length]);
    const c=tangent(p,outline[(i+1)%outline.length]);
    if(i===0)shape.moveTo(...a);else shape.lineTo(...a);
    shape.quadraticCurveTo(...p,...c);
  });
  shape.closePath();
  for(const [z,y,rx,ry,angle=0] of slots){
    const hole=new T.Path();
    hole.absellipse(z,y,rx,ry,0,Math.PI*2,true,angle);shape.holes.push(hole);
  }
  const bevel=Math.min(.0018,thickness*.12);
  const g=new T.ExtrudeGeometry(shape,{depth:thickness-2*bevel,steps:1,bevelSegments:1,
    bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,curveSegments:6});
  g.translate(0,0,-thickness*.5+bevel);g.rotateY(-Math.PI/2);
  b.add(g,material,[x,0,0]);g.dispose();
}

function shoe(b,x,z,width=.089,depth=.178){
  b.box([x,.006,z],[width,.016,depth],graphite);
  for(const dz of [-1,1])b.rod([x,.013,z+dz*depth*.37],[x,.020,z+dz*depth*.37],.009,fastener,6);
}
function pin(b,x,y,z,s,r=.010){
  b.rod([x,y,z],[x+s*.005,y,z],r*1.38,graphite,12);
  b.rod([x+s*.005,y,z],[x+s*.010,y,z],r,fastener,6);
}
function endplates(T,b,span,outline,slots,bolts,material=carbon){
  for(const s of [-1,1]){
    plate(T,b,s*span,outline,.015,material,slots);
    for(const [z,y] of bolts)pin(b,s*(span+.007),y,z,s,.008);
  }
}

function swallowWing(T,b,pad){
  blade(T,b,.865,swallow,laminate,.106,.041);
  for(const s of [-1,1]){
    const x=s*pad;
    shoe(b,x,.024);
    plate(T,b,x,[[-.043,.012],[.097,.012],[.046,.088],[-.009,.190],[.010,.213],
      [.020,.224],[-.084,.238],[-.092,.204],[-.055,.132]],.028,alloy,
      [[-.026,.115,.032,.008,-1.18]]);
    pin(b,x+s*.014,.211,-.057,s,.009);
  }
}

function bridgeWing(T,b,pad){
  const span=.914;
  blade(T,b,span,bridge,carbon,.12,.047);
  for(const s of [-1,1]){
    const x=s*pad,top=x+s*.099;
    shoe(b,x,.012,.085,.261);
    // The aft view sees two outward-raked trestles; the side view reveals
    // the third leg and the open triangle beneath the alloy saddle.
    b.rod([x,.014,.086],[top,.238,-.071],.017,alloy,10,.014);
    b.rod([x,.014,-.076],[top,.238,-.071],.018,graphite,10,.014);
    b.rod([x,.014,.086],[top,.235,.071],.016,alloy,10,.014);
    b.box([top,.238,.001],[.065,.017,.187],graphite);
  }
  endplates(T,b,span,[[.132,.250],[.112,.279],[-.151,.316],[-.189,.298],
    [-.173,.233],[-.061,.209],[.096,.216]],[],[[-.105,.266],[.052,.243]],graphite);
}

function gullWing(T,b,pad){
  blade(T,b,.875,gull,laminate,.13,.044);
  for(const s of [-1,1]){
    const inner=s*(pad-.082),outer=s*(pad+.073),top=s*(pad+.083);
    shoe(b,inner,.023,.081,.159);shoe(b,outer,.014,.063,.138);
    b.rod([inner,.010,.024],[top,.194,-.023],.021,graphite,12,.018);
    b.rod([outer,.010,.008],[top,.194,-.023],.015,alloy,10,.013);
    b.box([top,.194,-.027],[.084,.021,.118],graphite);
    pin(b,top+s*.040,.194,-.027,s,.009);
  }
}

function twinWing(T,b,pad){
  const span=1.044;
  blade(T,b,span,twin,laminate);
  blade(T,b,span,twinFlap,carbon,.086,.044);
  for(const s of [-1,1]){
    const x=s*pad;
    shoe(b,x,.013,.106,.240);
    plate(T,b,x,[[-.100,.011],[.111,.011],[.066,.064],[-.003,.145],
      [-.045,.227],[-.013,.299],[.014,.308],[-.123,.334],[-.134,.303],[-.112,.239],[-.079,.148]],
      .035,graphite,[[-.071,.206,.054,.010,-1.18],[-.011,.078,.037,.009,-.94]]);
    pin(b,x+s*.017,.302,-.073,s);
  }
  endplates(T,b,span,[[.154,.323],[.110,.345],[-.035,.381],[-.102,.438],
    [-.249,.482],[-.315,.481],[-.309,.372],[-.225,.289],[-.138,.267],[.097,.271]],
    [[-.245,.405,.036,.008,-.35]],[[.056,.312],[-.116,.340],[-.215,.429]]);
}

function swanWing(T,b,pad){
  const span=1.071;
  blade(T,b,span,swan,laminate,.124,.050);
  blade(T,b,span,swanFlap,carbon,.093,.039);
  for(const s of [-1,1]){
    const x=s*(pad+.022);
    shoe(b,x,.082,.111,.209);
    // The upright passes ahead of the wing nose and returns down onto its
    // upper surface. The low-pressure underside runs between the endplates.
    plate(T,b,x,[[.002,.011],[.146,.011],[.218,.172],[.262,.298],[.257,.366],
      [.226,.418],[.162,.454],[.063,.463],[-.010,.443],[-.051,.408],[-.065,.366],
      [-.032,.354],[-.006,.390],[.057,.410],[.150,.399],[.191,.373],[.197,.343],
      [.178,.293],[.120,.202],[.038,.091]],.037,alloy,
      [[.139,.174,.069,.012,1.12],[.109,.433,.034,.007,-.07]],.017);
    b.box([x,.358,-.045],[.097,.021,.089],graphite,[-.12,0,0]);
    pin(b,x+s*.019,.401,-.015,s,.010);
  }
  endplates(T,b,span,[[.106,.335],[.074,.367],[-.067,.396],[-.108,.469],
    [-.206,.528],[-.292,.507],[-.303,.467],[-.248,.391],[-.232,.326],[-.162,.292],[.045,.300]],
    [[-.172,.469,.035,.008,-.51],[-.190,.448,.034,.007,-.49]],[[.025,.336],[-.174,.380],[-.237,.463]],graphite);
}

function cascadeWing(T,b,pad){
  const span=1.036;
  blade(T,b,span,cascade,carbon,.124,.044);
  blade(T,b,span,cascadeMiddle,laminate,.102,.048);
  blade(T,b,span,cascadeRear,carbon,.094,.040);
  for(const s of [-1,1]){
    const x=s*(pad-.060);
    shoe(b,x,.029,.097,.209);
    plate(T,b,x,[[-.056,.012],[.115,.012],[.084,.068],[.055,.088],[.031,.198],
      [.064,.286],[.089,.301],[-.074,.320],[-.089,.285],[-.053,.183],[-.026,.097]],
      .030,alloy,[[.001,.180,.052,.010,1.52]]);
    pin(b,x+s*.015,.294,-.031,s,.009);
    // Small intermediate ribs carry the two trailing elements. The vane
    // passages are open everywhere between the ribs and the outer sails.
    plate(T,b,s*.731,[[-.035,.325],[-.071,.335],[-.179,.414],[-.209,.477],
      [-.186,.474],[-.143,.432],[-.105,.401],[-.033,.351]],.013,graphite,[],.003);
  }
  endplates(T,b,span,[[.155,.315],[.123,.354],[.041,.378],[-.055,.430],
    [-.124,.493],[-.235,.553],[-.310,.540],[-.322,.500],[-.274,.471],
    [-.265,.434],[-.309,.401],[-.294,.320],[-.149,.271],[-.029,.279],[.106,.285]],
    [[-.149,.457,.036,.008,-.65],[-.200,.482,.033,.008,-.55]],
    [[.050,.322],[-.104,.386],[-.240,.482]]);
}

const compact=[swallowWing,bridgeWing,gullWing],competition=[twinWing,swanWing,cascadeWing];

function fitRallyRoof(g){
  // The hatch roof slopes forward and crowns slightly across the car. Let
  // the adapters follow it at their feet, tapering out below the aerofoil.
  const p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y>=.18)continue;
    const t=Math.max(0,y)/.18,w=1-t*t*(3-2*t);
    const offset=.003+.36*z+.056*(.515-Math.abs(x));
    p.setY(i,y+w*offset);
    const ny=n.getY(i)/(1-6*t*(1-t)*offset/.18);
    const nx=n.getX(i)+ny*w*.056*Math.sign(x),nz=n.getZ(i)-ny*w*.36;
    const length=Math.hypot(nx,ny,nz);
    n.setXYZ(i,nx/length,ny/length,nz/length);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
}
export function wingGeometry(T,model,variant,type='gt'){
  const high=model===6,index=Number.isInteger(variant)&&variant>=0&&variant<3?variant:0;
  const b=makePartBuilder(T);
  const pad=type==='prototype'?.468:type==='classic'?.497:.515;
  (high?competition:compact)[index](T,b,pad);
  const g=b.finish(wingNames[Number(high)][index]);
  if(type==='rally')fitRallyRoof(g);
  return g;
}

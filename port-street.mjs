// [use, station along the racing line, lateral offset, design variant], in metres.
export const STREET_LOTS = [
  ['gate', 83, 17, 0], ['shops', 109, -19, 0], ['yard', 189, 18, 0],
  ['cargo', 277, -18, 0], ['yard', 421, 18, 1], ['cargo', 594, 18, 1],
  ['yard', 694, -19, 2], ['cargo', 843, 18, 2], ['yard', 1009, -18, 0],
  ['shops', 1143, 19, 1], ['shops', 1257, -19, 2], ['stalls', 1291, -17, 0],
  ['shops', 1367, -19, 3], ['shops', 1397, -20, 4], ['bondstore', 1460, 60, 0],
  ['backlane', 1468, -39, 0], ['stalls', 1496, 17, 1],
  ['shops', 1587, 19, 5], ['stalls', 1705, -17, 2],
  ['shelter', 2394, 18, 0], ['landing', 2518, 19, 0],
  ['landing', 2609, 19, 1], ['shelter', 2641, -17, 1],
  ['shelter', 2796, 18, 2], ['landing', 2851, -19, 2]
];

const iron = 0x33454a, zinc = 0x9da9a1, timber = 0xad8255, rubber = 0x283334;
const ivory = 0xe0d1aa, amber = 0xffc16d, quay = 0x838785, curb = 0xb5ae98;

// Local +X looks towards the circuit on either side. A second frame can turn a vehicle on its lot.
function frame(b, sign = 1, x = 0, z = 0, yaw = 0) {
  const co = Math.cos(yaw), si = Math.sin(yaw);
  const p = ([u, y, v]) => [x + sign * (u * co + v * si), y, z - u * si + v * co];
  return {
    box(u, y, v, w, h, l, c, a = 0) { b.box(...p([u,y,v]), w,h,l,c,sign*(yaw+a)); },
    light(u, y, v, w, h, l, c, a = 0) { b.light(...p([u,y,v]), w,h,l,c,sign*(yaw+a)); },
    cylinder(u,y,v,rb,rt,h,c,n) { b.cylinder(...p([u,y,v]),rb,rt,h,c,n); },
    beam(a,d,w,c,t=w) { b.beam(p(a),p(d),w,c,t); },
    face(points,c) { b.face((sign < 0 ? [...points].reverse() : points).map(p),c); }
  };
}

function pavement(b,w,l,tone=quay) {
  b.box(0,.09,0,w,.18,l,tone);
  b.box(w/2-.12,.14,0,.24,.24,l,curb);
  for (let z=-l/2+3; z<l/2-.4; z+=4.25) b.box(0,.185,z,w-.38,.012,.033,0x656a67);
}

function gate(b) {
  pavement(b,11.5,22.6,0x87918c);
  // A drive-through island, glazed on the approaching end and on the driver's side.
  b.box(-.6,.32,4.1,3.15,.28,5.95,0xc5b9a0);
  b.box(-.6,.91,4.35,2.5,.95,4.3,0xb6c4b4);
  b.box(-.6,1.99,4.35,2.39,1.27,4.19,0x42616a);
  for (const x of [-1.85,.65]) for (const z of [2.2,4.35,6.5]) b.box(x,2.02,z,.096,1.42,.11,ivory);
  b.box(-.6,2.03,2.17,.1,1.38,.1,ivory);
  b.box(-.6,2.75,4.35,3.23,.23,5.22,0x3e6e70);
  b.box(-.6,2.91,4.35,3.29,.09,5.27,0xb6c2b7);
  b.light(-.6,2.61,2.22,1.85,.07,.08,amber);
  b.box(1.79,.87,1, .45,1.38,.55,0xcfac57);
  b.cylinder(1.79,1.66,1,.13,.11,.22,0xf8ad3c,8);
  // The arm crosses a side entrance parallel to the main road, clear of the kerb.
  b.box(1.79,1.29,-1.81,.13,.16,6.05,ivory);
  for (const z of [-4.18,-2.95,-1.72,-.49]) b.box(1.79,1.29,z,.143,.172,.54,0xad4e42);
  for (const z of [-8.75,-6.15]) {
    const h=z < -8 ? 7.2 : 5.9, x=-2.35;
    b.cylinder(x,h/2+.18,z,.075,.048,h,zinc,10);
    b.cylinder(x,.36,z,.25,.17,.36,curb,8);
    const c=z < -8 ? 0xca5545 : 0xe3c477;
    const fold=[[0,0],[.7,.22],[1.25,-.04],[2,.22]];
    for(let i=0;i<fold.length-1;i++) {
      const [v,u]=fold[i],[vv,uu]=fold[i+1], y1=h-.12-v*.13,y2=h-.12-vv*.13;
      b.face([[x+u,y1,z+v],[x+uu,y2,z+vv],[x+uu,y2-.83,z+vv],[x+u,y1-.83,z+v]],c);
    }
  }
}

function fence(b,x,z,len) {
  const n=Math.round(len/2.55), span=len/n, steel=0x6c8481;
  for (let i=0;i<=n;i++) b.box(x,1.14,z-len/2+i*span,.09,1.95,.09,steel);
  for (const y of [.48,1.77]) b.box(x,y,z,.06,.08,len,steel);
  // Open steel mesh frames, with continuous diagonals in each panel.
  for (let i=0;i<n;i++) {
    const a=z-len/2+i*span;
    for (const part of [0,.5]) {
      b.beam([x,.53,a+part*span],[x,1.72,a+(part+.5)*span],.033,steel);
      b.beam([x,1.72,a+part*span],[x,.53,a+(part+.5)*span],.033,steel);
    }
  }
}

function pallet(b,x,z,level,loaded) {
  const y=.2+level*.2;
  for (const u of [-.55,0,.55]) b.box(x+u,y+.075,z,.16,.15,1.48,0x83684d);
  for (let i=0;i<5;i++) b.box(x,y+.175,z-.62+i*.31,1.42,.07,.24,timber);
  if (loaded) {
    const h=loaded===1?.87:1.22;
    b.box(x,y+.21+h/2,z,1.28,h,1.37,loaded===1?0xb99a6c:0xafb5a3);
    for (const v of [-.4,.42]) {
      b.box(x,y+.224+h,z+v,1.29,.035,.048,iron);
      b.box(x+.65,y+.21+h/2,z+v,.035,h,.048,iron);
    }
  }
}

// Tyre sidewalls and wheel hubs lie in YZ planes. The axle passes through the vehicle in X.
function wheel(b,x,y,z,r,w) {
  const s=Math.sign(x), inner=x-s*w/2,outer=x+s*w/2;
  const ring=(u,rad)=>Array.from({length:12},(_,i)=>{
    const a=i*Math.PI/6;
    return [u,y+rad*Math.cos(a),z+rad*Math.sin(a)];
  });
  const a=ring(inner,r), d=ring(outer,r);
  for(let i=0;i<12;i++) b.face([a[i],d[i],d[(i+1)%12],a[(i+1)%12]],rubber);
  b.face(d,rubber);
  b.face(ring(outer+s*.012,r*.57),0xb3b3a0);
  b.face(ring(outer+s*.024,r*.25),iron);
}

function forklift(b) {
  // Chamfered cast counterweight, open operator's cell, twin-channel mast and carriage.
  const yellow=0xd9a448;
  b.box(0,.65,.01,1.25,.50,2.18,iron);
  const plan=[[-.69,-.83],[.69,-.83],[.69,.74],[.48,1.14],[-.48,1.14],[-.69,.74]];
  const ring=h=>plan.map(([x,z])=>[x,h,z]);
  const a=ring(.69),d=ring(1.30);
  b.face(d,yellow);
  for(let i=0;i<6;i++) b.face([a[i],a[(i+1)%6],d[(i+1)%6],d[i]],yellow);
  for(const side of [-1,1]) {
    wheel(b,side*.68,.65,-.73,.46,.24);
    wheel(b,side*.63,.52,.77,.33,.19);
    b.box(side*.64,1.4,-.66,.19,.15,.81,yellow);
    b.beam([side*.57,1.25,.55],[side*.55,2.46,.46],.065,iron);
    b.beam([side*.57,1.14,-.64],[side*.55,2.46,-.47],.07,iron);
    b.beam([side*.49,.51,-1.16],[side*.49,3.01,-1.03],.12,iron,.18);
    b.beam([side*.36,.92,-1.28],[side*.36,3.37,-1.18],.08,zinc);
    b.box(side*.39,.63,-1.40,.10,.74,.12,iron);
    b.face([[side*.39-.065,.30,-1.4],[side*.39+.065,.30,-1.4],[side*.39+.046,.265,-2.5],[side*.39-.046,.265,-2.5]],zinc);
    b.light(side*.52,2.47,-.62,.22,.16,.07,0xffe2a4);
  }
  b.box(0,2.53,-.03,1.35,.12,1.36,yellow);
  b.box(0,1.43,.17,.56,.13,.56,rubber);
  b.box(0,1.68,.42,.56,.49,.12,rubber);
  b.beam([0,1.24,-.58],[0,1.65,-.43],.06,iron);
  b.cylinder(0,1.67,-.43,.15,.16,.036,rubber,10);
  b.box(0,2.99,-1.03,1.06,.12,.15,iron);
  b.box(0,.93,-1.36,1.18,.18,.14,iron);
}

function yard(b,variant,vehicle) {
  const len=vehicle?22.8:26;
  pavement(b,11.8,len,variant===1?0x8c9085:0x858b88);
  fence(b,-5.47,.2,len-1.4);
  fence(b,4.70,len/2-3.85,6.95);
  // The short lines mark pallet lanes, and leave a turning circle for the truck.
  for(const z of [-6.7,-2.5,2.2]) {
    b.box(-2,.197,z,4.6,.016,.095,0xcfb77b);
    b.box(.22,.198,z+.61,.095,.016,1.3,0xcfb77b);
  }
  pallet(b,-2.95,-4.62,0,2);
  pallet(b,-1.05,-4.62,0,1);
  pallet(b,-2.88,.13,0,1);
  if(variant!==0) pallet(b,-1.13,.13,0,2);
  if(vehicle) forklift(frame(b,1,2.0,variant===1?1.68:-.65,[-.62,-.91,.61][variant]));
  else {
    for(let i=0;i<3;i++) pallet(b,1.83,-4.5,i,false);
    // Weathered cable reel on a timber cradle.
    const reel=frame(b,1,.3,4.53,.31);
    for(const x of [-.62,.62]) {
      const disk=Array.from({length:12},(_,i)=>[x,1.03+.8*Math.cos(i*Math.PI/6),.8*Math.sin(i*Math.PI/6)]);
      reel.face(disk,timber);
      for (const angle of [0,Math.PI/3,2*Math.PI/3]) {
        const y=.64*Math.cos(angle), z=.64*Math.sin(angle),edge=x+Math.sign(x)*.02;
        reel.beam([edge,1.03-y,-z],[edge,1.03+y,z],.055,0x6d6150);
      }
    }
    for(let i=0;i<12;i++) {
      const a=i*Math.PI/6, d=(i+1)*Math.PI/6;
      reel.face([[-.62,1.03+.53*Math.cos(a),.53*Math.sin(a)],[.62,1.03+.53*Math.cos(a),.53*Math.sin(a)],
        [.62,1.03+.53*Math.cos(d),.53*Math.sin(d)],[-.62,1.03+.53*Math.cos(d),.53*Math.sin(d)]],0x5b6260);
    }
  }
}

const facades = [
  // Masonry, trim, canvas, reflected glass, roof.
  [0xb87659,0xe7cb9e,0x416d68,0x667f83,0x765a50],
  [0xbda66e,0xf0d5ae,0xa14f41,0x657d7c,0x605b50],
  [0x909f8d,0xe0ccab,0xad9153,0x516f75,0x75564a],
  [0xb58876,0xe1c2a2,0x527b87,0x607d82,0x645a52],
  [0xc8a07e,0xf3d7bb,0x9f594a,0x587075,0x685550],
  [0xacaa91,0xded5bc,0x547971,0x5a7276,0x7f644e]
];

function shopAwning(b,z,width,color) {
  const n=Math.round(width/.72);
  for(let i=0;i<n;i++) {
    const a=z-width/2+i*width/n,d=z-width/2+(i+1)*width/n, c=i%3===1?0xdbcca6:color;
    b.face([[1.37,3.15,a],[1.37,3.15,d],[3.05,2.61,d],[3.05,2.61,a]],c);
    b.box(3.05,2.51,(a+d)/2,.055,.20,d-a,c);
  }
  for(const v of [z-width/2+.16,z+width/2-.16]) b.beam([1.38,1.97,v],[3.03,2.60,v],.045,iron);
}

function shophouse(b,z,w,floors,style) {
  const [wall,trim,canvas,glass,roof]=facades[style], height=3.67+floors*2.55;
  const edge=1.26,back=-5.42,endA=z-w/2,endB=z+w/2;
  // The trading floor is recessed between piers, with a projecting transom and clerestory above.
  b.box(-2.5,1.92,z,5.83,3.51,w,wall);
  b.box((edge+back)/2,(3.55+height)/2,z,edge-back,height-3.55,w,wall);
  b.box(.52,1.60,z,.15,2.78,w-.46,glass);
  const door=z+(style%2?-1:1)*w*.28;
  if(style===1 || style===3 || style===4) {
    // A lit shop window on the other side of the doorway, with a shelf and goods silhouetted inside.
    const display=z+(style%2?1:-1)*w*.19, displayWidth=w*.31;
    b.light(.622,1.74,display,.022,1.28,displayWidth,style===1?0xce9b64:0xd7b585);
    b.box(.646,1.41,display,.029,.074,displayWidth,0x706451);
    for(const [offset,height] of [[-.26,.29],[0,.21],[.23,.32]]) {
      b.box(.667,1.49+height/2,display+offset*displayWidth,.035,height,.14,0x746853);
    }
    b.box(.674,1.77,display+.09,.039,1.26,.053,0x786e57);
  }
  b.box(.62,1.46,door,.11,2.45,1.08,iron);
  b.box(.70,1.64,door,.05,1.78,.73,0x668384);
  for(const v of [endA+.18,z+.15,endB-.18]) b.box(.88,1.94,v,.94,3.48,.34,trim);
  for(const v of [endA+w*.24,endA+w*.62,endA+w*.80]) b.box(.64,1.72,v,.09,2.81,.065,0xb8ae8f);
  b.box(.91,.40,z,.88,.35,w,0x9b8974);
  b.box(1.29,3.5,z,.32,.44,w+.04,0x6c6355);
  b.box(1.48,3.51,z,.09,.27,w-.44,canvas);
  b.light(.63,2.82,z,.09,.13,w-.73,0xf3b86b);
  shopAwning(b,z,w-.56,canvas);

  for(let floor=0;floor<floors;floor++) {
    const y=4.79+2.55*floor;
    const bays=w>6.8?3:2;
    for(let i=0;i<bays;i++) {
      const v=endA+(i+.5)*w/bays,ww=bays===2?1.24:1.10;
      b.box(edge+.045,y,v,.09,1.63,ww+.22,trim);
      b.box(edge+.105,y,v,.06,1.41,ww,glass);
      b.box(edge+.145,y+.06,v,.041,.07,ww,trim);
      b.box(edge+.145,y,v,.041,1.4,.065,trim);
      b.box(edge+.20,y-.83,v,.39,.12,ww+.35,trim);
    }
    if(floor===0 && (style===1 || style===4)) {
      b.box(1.71,3.91,z,.97,.15,w*.62,trim);
      b.box(2.15,4.51,z,.065,.065,w*.62,iron);
      for(let i=0;i<9;i++) b.box(2.15,4.22,z-w*.30+i*w*.075,.043,.65,.043,iron);
    }
  }
  // Tile roofs and stepped party-wall caps change the skyline across each address.
  for(const [u,h] of [[edge+.2,height+.08],[back-.12,height+.02]]) {
    b.face([[u,h,endA-.12],[-2.05,height+1.17,endA-.12],[-2.05,height+1.17,endB+.12],[u,h,endB+.12]],roof);
  }
  for(const v of [endA,endB]) {
    b.face([[back,height,v],[edge,height,v],[-2.05,height+1.17,v]],wall);
    b.box(edge+.17,height-.08,v,.34,.43,.38,trim);
  }
  b.box(edge+.12,height-.03,z,.5,.18,w+.29,trim);
  b.box(-2.05,height+1.2,z,.17,.13,w+.33,roof);
  if(style%3!==0) {
    b.box(-3.35,height+.98,z+w*.24,.50,1.26,.69,0x936958);
    b.box(-3.35,height+1.63,z+w*.24,.60,.13,.8,trim);
  }
  if(style%2===0) {
    // A sign hung perpendicular to the storefront reads in silhouette from a moving car.
    b.beam([edge,4.18,endA+.47],[3.05,4.18,endA+.47],.065,iron);
    b.box(2.62,3.71,endA+.47,.84,.78,.12,trim);
    b.box(2.62,3.71,endA+.39,.63,.57,.062,canvas);
  }
  // Side elevation faces approaching traffic at the first address on each block.
  b.box(-2.42,.47,endA-.052,5.95,.52,.07,0x978675);
  if(style%2===0) {
    b.box(-2.57,1.88,endA-.055,1.85,1.40,.085,trim);
    b.box(-2.57,1.88,endA-.111,1.63,1.18,.043,glass);
    b.box(-2.57,1.88,endA-.14,.092,1.18,.038,trim);
  }
  for(const u of [-4.22,-1.79]) {
    b.box(u,4.78,endA-.04,.98,1.53,.08,trim);
    b.box(u,4.78,endA-.10,.80,1.31,.05,glass);
    b.box(u,4.78,endA-.14,.80,.078,.04,trim);
  }
}

function shops(b,variant) {
  const widths=variant%2?[7.6,5.7,6.6]:[6.3,7.25], sum=widths.reduce((a,w)=>a+w,0);
  pavement(b,13.35,sum+2.65,variant%2?0xb6a391:0xb4a997);
  // Flagstone pavement and front steps keep the strip between shop door and kerb legible.
  for(const x of [3.67,5.28]) b.box(x,.193,0,.043,.012,sum+2.4,0x8c8072);
  let z=-sum/2;
  for(let i=0;i<widths.length;i++) {
    const w=widths[i], style=(variant+i*2)%facades.length;
    shophouse(b,z+w/2,w,1+((variant+i)%3===0?1:0),style);
    z+=w;
  }
}

// The former workers' lane sits behind the trading street. Narrow plots run back from its
// lane, so the ridges meet the street at right angles. Several brick fire gables outlast the tiles.
function backLane(b) {
  const houses=[
    [6.4,6.6,8.0,4.7,0x9f8571,0x685b55],
    [6.1,7.5,9.3,4.7,0xac9279,0x675953],
    [7.9,7.5,9.0,4.4,0x968879,0x6a6057],
    [5.6,6.7,8.7,4.8,0xa78470,0x695650],
    [7.1,7.0,8.8,4.6,0xb39c85,0x665d57],
    [6.8,6.4,7.9,4.6,0x978a78,0x716157]
  ];
  let near=-19.95;
  houses.forEach(([w,eave,ridge,front,wall,tile],i)=>{
    const far=near+w,mid=(near+far)/2,back=-5.1-(i%3)*.50;
    b.box((back+front)/2,eave/2,mid,front-back,eave,w,wall);
    b.face([[front,eave,near],[front,ridge,mid],[front,eave,far]],wall);
    for(const end of [near,far]) b.face([[back,eave,end],[front+.04,eave,end],[front+.04,ridge,mid],[back,ridge,mid]],tile);
    if(i===0 || i===1 || i===4) {
      for(const [width,h] of [[w,.3],[w*.74,.72],[w*.48,1.16],[w*.24,ridge-eave+.36]]) {
        b.box(front+.13,eave+h/2,mid,.23,h,width,wall);
        b.box(front+.13,eave+h,mid,.32,.095,width+.08,0xb2a38e);
      }
    } else b.box(front+.11,eave-.07,mid,.25,.16,w,0xb1a18b);
    for(const z of [mid-w*.22,mid+w*.22]) {
      b.box(front+.03,eave-1.56,z,.065,1.39,.93,0x596565);
      b.box(front+.10,eave-2.28,z,.24,.11,1.10,0xb3a592);
    }
    b.box(front+.04,1.25,mid+.40,.085,2.48,1.15,0x655f56);
    if(i===0) {
      b.box((back+front)/2,.53,near-.055,front-back,1.06,.12,0x8f7a69);
      for(const u of [-3,.40,2.87]) {
        b.box(u,4.72,near-.06,1.05,1.43,.12,0x6b706b);
        b.box(u,4.02,near-.11,1.22,.12,.21,0xb19c86);
      }
      b.box(back+.24,3.29,near-.13,.095,6.58,.095,0x736e63);
    }
    if(i===1 || i===4) {
      b.box(-1.8,ridge-.05,mid+1.07,.67,1.92,.73,0x907460);
      b.box(-1.8,ridge+.92,mid+1.07,.79,.1,.85,0xa18c76);
    }
    near=far;
  });
}

// Two long cold stores share a loading court. The shallower annex sits beyond the main ridge.
function bondStore(b) {
  for(const [x,near,far,w,eave,ridge,wall,tile] of [
    [2.55,-15.7,12.7,8.6,6.35,8.25,0x957867,0x675a52],
    [-5.4,-11.2,16.5,7.3,5.55,7.02,0x968276,0x68615a]
  ]) {
    const front=x+w/2,mid=(near+far)/2;
    b.box(x,eave/2,mid,w,eave,far-near,wall);
    for(const u of [x-w/2-.16,front+.16]) b.face([[u,eave,near-.20],[x,ridge,near-.20],[x,ridge,far+.20],[u,eave,far+.20]],tile);
    for(const z of [near,far]) {
      b.face([[x-w/2,eave,z],[x,ridge,z],[front,eave,z]],wall);
      for(const u of [x-w/2,front]) b.beam([u,eave+.18,z],[x,ridge+.18,z],.17,0xa89681,.29);
    }
    b.box(x,2.06,near-.05,2.9,4.12,.10,0x66685d);
    b.box(x,4.18,near-.15,3.4,.26,.26,0xad9880);
    for(const v of [-.56,-.28,0,.28,.56]) b.box(x+v*1.98,5.57,near-.05,.39,.71,.10,0x677475);
    for(let z=near+2;z<far-1;z+=5.8) {
      b.box(front+.065,2.93,z,.15,5.86,.42,0xa48c76);
      b.box(front+.045,4.60,z+1.78,.095,.96,1.64,0x65716f);
    }
  }
}

function fishCounter(b,x,z,canvas) {
  const wood=0x9d805e;
  for(const u of [-1.08,1.08]) for(const v of [-1.55,1.55]) b.box(x+u,1.53,z+v,.10,2.65,.10,wood);
  // Peaked canvas in two planes, with a short hanging valance on the customer side.
  for(const u of [-1.39,1.39]) b.face([[x+u,2.50,z-1.84],[x,3.12,z-1.84],[x,3.12,z+1.84],[x+u,2.50,z+1.84]],canvas);
  b.box(x+1.39,2.40,z,.048,.20,3.68,canvas);
  for(const v of [-1.25,1.25]) {
    b.beam([x-.15,.23,z+v],[x+.87,1.05,z+v],.11,wood);
    b.beam([x+.87,.23,z+v],[x-.15,1.05,z+v],.11,wood);
  }
  b.box(x+.38,1.02,z,1.30,.13,3.12,wood);
  for(const v of [-.77,.77]) {
    b.box(x+.42,1.14,z+v,1.12,.12,1.32,0x72919a);
    b.box(x+.42,1.22,z+v,.99,.057,1.19,0xced0bd);
    for(let i=0;i<3;i++) {
      const fv=z+v+(i-1)*.32,y=1.256, fish=i%2?0x83989a:0x657e84;
      b.face([[x+.13,y,fv],[x+.33,y,fv+.09],[x+.63,y,fv+.07],[x+.75,y,fv],[x+.52,y,fv-.085],[x+.29,y,fv-.065]],fish);
      b.face([[x+.16,y,fv],[x+.036,y,fv+.078],[x+.036,y,fv-.078]],fish);
    }
  }
  b.light(x,2.74,z,.12,.10,1.1,amber);
}

function stalls(b,variant) {
  pavement(b,10.5,variant===1?13:16.4,0xa69c85);
  fishCounter(b,.64,-2.92,[0xa3644a,0x547e7a,0xa68b4a][variant]);
  fishCounter(b,-1.14,2.21,[0x637f77,0xb99556,0x956458][variant]);
  for(const [x,z,h] of [[-3.26,-3.91,.84],[-3.28,-2.77,.50],[-2.5,4.81,.54]]) {
    b.box(x,.22+h/2,z,.90,h,.98,0x527a79);
    b.box(x,.22+h,z,1.0,.10,1.08,0x83978b);
  }
}

function bench(b,x,z) {
  for(const v of [-1,1]) {
    b.box(x,.48,z+v,.49,.52,.12,iron);
    b.beam([x-.23,.58,z+v],[x-.33,1.18,z+v],.060,iron);
  }
  for(const u of [-.18,0,.18]) b.box(x+u,.76,z,.15,.074,2.52,timber);
  for(const y of [.94,1.13]) b.box(x-.31,y,z,.076,.13,2.5,timber);
}

function shelter(b,variant) {
  const l=variant===1?15.2:11.75, teal=0x477c7d, white=0xd8d6bf;
  pavement(b,10.7,l+5.1,0xa79e8e);
  // The roof rises towards the street. Its thin folded edges are separate from the supports.
  const section=[[-3.55,3.13],[-2.40,3.39],[-.3,3.90],[2.1,4.10],[3.62,4.03]];
  for(let i=0;i<section.length-1;i++) {
    const [a,y]=section[i],[d,h]=section[i+1],v=l/2;
    b.face([[a,y,-v],[d,h,-v],[d,h,v],[a,y,v]],white);
    for(const z of [-v,v]) b.face([[a,y,z],[d,h,z],[d,h-.14,z],[a,y-.14,z]],teal);
  }
  for(const [x,y] of [section[0],section.at(-1)]) b.box(x,y-.072,0,.10,.16,l,teal);
  for(const z of [-l/2+.55,0,l/2-.55]) {
    b.box(-1.55,1.73,z,.14,3.08,.16,teal);
    b.beam([-1.55,2.48,z],[1.76,4.02,z],.10,teal,.13);
    b.beam([-1.55,2.81,z],[-3.40,3.13,z],.095,teal);
  }
  // Half-height wind baffles keep the ferry visible through the waiting area.
  for(const z of [-l*.29,l*.29]) {
    b.box(-2.66,1.29,z,.087,1.55,l*.32,0x78979a);
    b.box(-2.66,2.09,z,.12,.08,l*.32+.10,zinc);
    bench(b,-1.04,z);
  }
  b.box(2.49,1.40,-l/2-.77,.12,2.45,.12,teal);
  b.box(2.49,2.19,-l/2-.76,1.40,1.25,.14,white);
  b.box(2.49,2.19,-l/2-.85,1.16,1.02,.064,teal);
  for(let i=0;i<3;i++) b.box(2.35,2.32-.18*i,-l/2-.89,.73-.11*i,.045,.022,white);
  b.light(-.23,3.75,0,.15,.08,l*.70,0xffdf9a);
}

function landing(b,variant) {
  const l=[17.4,21.6,15.1][variant],deck=0xb29b79, navy=0x38676e;
  // Short timber queue pier, with piles passing beyond the deck and steel toe plates.
  b.box(0,.26,0,9.8,.48,l,0x786e5c);
  b.box(0,.51,0,9.91,.12,l,deck);
  for(let z=-l/2+.42;z<l/2;z+=.82) b.box(0,.576,z,9.76,.012,.032,0x897863);
  for(const x of [-4.65,4.65]) {
    const count=variant===1?4:3;
    for(let i=0;i<count;i++) {
      const z=-l/2+.55+i*(l-1.1)/(count-1),h=x>0?.79:1.45;
      b.cylinder(x,.57+h/2,z,.155,.144,h,0x7e7158,9);
      b.cylinder(x,.56+h,z,.164,.151,.075,zinc,9);
    }
    if(x<0) for(const y of [1.08,1.65]) b.box(x,y,0,.065,.065,l-.95,zinc);
  }
  // A gangway gate and specific boarding marks face the near end.
  b.box(-1.18,1.32,-l/2+1,.11,1.5,.11,navy);
  b.box(-3.97,1.32,-l/2+1,.11,1.5,.11,navy);
  b.box(-2.58,1.75,-l/2+1,2.78,.10,.095,navy);
  b.box(-2.58,1.30,-l/2+1,2.78,.075,.095,navy);
  for(const x of [-3.48,-2.90,-2.31,-1.73]) b.box(x,1.52,-l/2+1,.055,.42,.075,navy);
  for(const z of [-l*.26,l*.24]) {
    b.box(0,.582,z,6.9,.012,.14,0xd8bb71);
    bench(b,-2.13,z+.76);
  }
  b.box(3.12,1.56,l/2-.97,.14,1.98,.14,navy);
  b.light(3.12,2.57,l/2-.97,.23,.16,.23,0xf4cc8b);
}

export function drawStreetLot([use, , side, variant], builder) {
  const b=frame(builder,-Math.sign(side));
  switch(use) {
    case 'gate': return gate(b);
    case 'cargo': return yard(b,variant,true);
    case 'yard': return yard(b,variant,false);
    case 'shops': return shops(b,variant);
    case 'backlane': return backLane(b);
    case 'bondstore': return bondStore(b);
    case 'stalls': return stalls(b,variant);
    case 'shelter': return shelter(b,variant);
    case 'landing': return landing(b,variant);
  }
}

// Surveyed coastal groups, in the same [kind, course metres, lateral metres,
// site] form as the secondary harbour lots. The waterway at the ferry and the
// seaward sightline to the lighthouse are kept open between these groups.
export const COAST_LOTS=[
  ['outcrop',2394,-76,'approach'],['island',2516,122,'shoal'],
  ['windwood',2704,-48,'harbour'],['buoy',2817,58,'entry'],
  ['island',2910,142,'headland'],['outcrop',3033,-65,'slate'],
  ['reef',2977,48,'shoals'],
  ['sail',3114,75,'cutter'],['windwood',3246,-58,'hollow'],
  ['stacks',3308,112,'offshore'],['outcrop',3466,-39,'foot'],
  ['windwood',3506,-56,'cape'],['sail',3643,93,'yawl'],
  ['reef',3691,185,'outer-reef'],['buoy',3724,59,'outer'],['island',3859,91,'longbank'],
  ['windwood',3890,-58,'point'],['island',3922,197,'notch']
];

const TAU=Math.PI*2, mix=(a,b,t)=>a+(b-a)*t;
const sm=(x,a,b)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const roadY=d=>.55*Math.sin(d/175)+.32*Math.sin(d/74);
const hash=(n,seed)=>{const v=Math.sin(n*51.517+seed*19.639)*19749.247;return v-Math.floor(v);};
const quad=(b,a,c,d,e,tone)=>{b.face([a,c,d],tone);b.face([a,d,e],tone);};
const wet=[0x586663,0x62706d,0x52615f],slate=[0x747b72,0x7d8277,0x69766e,0x828378],
  heath=[0x6c775e,0x65725d,0x747d64],pine=[0x354e43,0x405b4b,0x4c6651,0x536c55],
  oak=[0x455b42,0x52694b,0x627653,0x71805b];

// The inland edge is 236m from the racing line throughout these lots. Match
// the two intermediate slope breaks and vertical racing alignment used in
// coastal-ground and track-scene, including the elevation at the group origin.
function inland(d,x){
  const lateral=Math.abs(x),ridge=(14+6*Math.sin(d/93)+4*Math.cos(d/41))*sm(d,2850,3200);
  const cuts=[[0,-.085],[7.1,-.085],[10.3,-.13],[94.268,-.18+.34*ridge],[235.75,-.19+ridge]];
  for(let i=1;i<cuts.length;i++)if(lateral<=cuts[i][0]){
    const [a,ya]=cuts[i-1],[c,yc]=cuts[i];
    return mix(ya,yc,(lateral-a)/(c-a));
  }
  return cuts.at(-1)[1];
}

// Low, fractured plates have broad offset summit facets and a dark wet foot.
// They serve both as loose scree inland and as exposed rock at the tideline.
function boulder(b,x,y,z,rx,rz,h,angle,seed,tones=slate){
  const n=7,cs=Math.cos(angle),sn=Math.sin(angle),rings=[[],[],[]];
  for(let i=0;i<n;i++){
    const a=i*TAU/n+.18*(hash(i,seed)-.5),r=.80+.26*hash(i+10,seed);
    const u=rx*Math.cos(a)*r,v=rz*Math.sin(a)*r;
    for(let j=0;j<3;j++){
      const scale=[.86,1,.67][j],du=u*scale-.13*rx*(j===2),dv=v*scale+.07*rz*(j===2);
      const up=j===0?-.24:j===1?.54+.16*hash(i+21,seed):.83+.12*hash(i+28,seed);
      rings[j].push([x+du*cs-dv*sn,y+h*up,z+du*sn+dv*cs]);
    }
  }
  const crown=[x-.17*rx*cs,y+h,z-.17*rx*sn];
  for(let i=0;i<n;i++){
    const k=(i+1)%n;
    quad(b,rings[0][i],rings[0][k],rings[1][k],rings[1][i],tones[(i+1)%tones.length]);
    quad(b,rings[1][i],rings[1][k],rings[2][k],rings[2][i],tones[i%tones.length]);
    b.face([rings[2][i],rings[2][k],crown],tones[(i+2)%tones.length]);
  }
}

const islands={
  // Length, mean beam, crest elevation, bearing, and surveyed ridge profile.
  shoal:[105,37,15,-.25,[.04,.17,.40,.47,.41,.68,.87,.82,.50,.29,.24,.04]],
  headland:[165,78,36,.21,[.03,.19,.22,.39,.76,.81,.73,.58,.61,.77,1,.93,.59,.29,.12,.03]],
  longbank:[127,52,25,-.17,[.04,.20,.64,.71,.78,.72,.48,.42,.64,.59,.51,.31,.12,.03]],
  notch:[173,73,43,.15,[.03,.18,.36,.64,.89,1,.87,.52,.38,.49,.72,.82,.76,.46,.25,.10,.03]]
};
function island(b,d,site){
  const [length,width,height,bearing,ridge]=islands[site],cs=Math.cos(bearing),sn=Math.sin(bearing);
  const water=-2-roadY(d),seed=Math.round(d/5),rows=[[],[]];
  const orient=(x,y,z)=>[x*cs-z*sn,y,x*sn+z*cs];
  for(let i=0;i<ridge.length;i++){
    const t=i/(ridge.length-1),f=Math.pow(Math.sin(Math.PI*t),.55);
    const x=(t-.5)*length,drift=width*.08*Math.sin(5.7*t+seed);
    const peak=height*ridge[i],half=width*(.035+.465*f);
    const crest=orient(x-.012*length,water+peak,drift+half*(.02+.19*Math.sin(6*t)));
    for(let j=0;j<2;j++){
      const side=j?1:-1,r=half*(.85+.25*hash(i+24*j,seed));
      const cliff=(site==='shoal'?.30:.47)+.14*Math.sin(t*6.4+.6)+.09*hash(i+32,seed);
      const p=(u,h,v)=>orient(x+u,water+h,drift+side*v);
      rows[j].push([p(0,-1.8,r*1.03),p(0,.40+f*.34,r*1.05),
        p(-.35,peak*cliff*.30,r*.92),p(-.54,peak*cliff*.32+.19,r*.924),
        p(-1.05,peak*cliff,r*.86),p(-1.4,peak*(cliff+.16),r*.55),crest]);
    }
  }
  for(let j=0;j<2;j++){
    const row=rows[j];
    for(let i=1;i<row.length;i++){
      const tones=[wet[i%3],slate[(i+1)%4],0x939186,slate[i%4],heath[i%3],heath[(i+1)%3]];
      for(let k=0;k<6;k++)quad(b,row[i-1][k],row[i][k],row[i][k+1],row[i-1][k+1],tones[k]);
    }
  }
  for(const i of [0,ridge.length-1]){
    const a=rows[0][i],c=rows[1][i];
    for(let k=0;k<5;k++)quad(b,a[k],c[k],c[k+1],a[k+1],slate[k%4]);
    b.face([a[5],c[5],a[6]],heath[0]);
  }
  // Skerries detach from one end of the main ridge and cast distinct,
  // low silhouettes across the water before the full headland comes into view.
  for(const [t,off,rx,rz,h] of [[.11,-.31,10,4,3.6],[.23,-.54,7.1,4.8,3.1],[.78,-.50,12,4.9,4.2]]){
    const p=orient((t-.5)*length,water,width*off);
    boulder(b,p[0],water-.68,p[2],rx,rz,h,bearing+.22,seed+t*10,wet);
  }
}

// Broad wind-pruned crowns. Two uneven rings, a flat lower shade and several
// ridge facets keep the trees legible at speed without conical tree sprites.
function crown(b,x,y,z,rx,rz,h,seed,tones){
  const low=[],rim=[],high=[],n=11;
  for(let i=0;i<n;i++){
    const a=i*TAU/n+.31+.13*(hash(i+4,seed)-.5),rad=.73+.37*hash(i,seed);
    const du=rx*Math.cos(a)*rad,dv=rz*Math.sin(a)*rad;
    low.push([x+du*.73,y-h*(.22+.25*hash(i+7,seed)),z+dv*.72]);
    rim.push([x+du,y+h*(.30*hash(i+18,seed)-.10),z+dv]);
    high.push([x+du*.61-rx*.12,y+h*(.30+.30*hash(i+27,seed)),z+dv*.64]);
  }
  const top=[x-rx*.24,y+h*.61,z+rz*.11],under=[x,y-h*.61,z];
  for(let i=0;i<n;i++){
    const k=(i+1)%n;
    b.face([low[i],low[k],under],tones[0]);
    quad(b,low[i],low[k],rim[k],rim[i],tones[i%2]);
    quad(b,rim[i],rim[k],high[k],high[i],tones[1+(i%2)]);
    b.face([high[i],high[k],top],tones[2+(i%2)]);
  }
}
function branch(b,start,end,r0,r1,seed){
  // Tapered bark, with the two rings perpendicular to the fork itself.
  const dx=end[0]-start[0],dy=end[1]-start[1],dz=end[2]-start[2],len=Math.hypot(dx,dy,dz);
  const v=[dx/len,dy/len,dz/len],p=Math.hypot(v[1],v[0]),u=[v[1]/p,-v[0]/p,0],
    w=[-v[2]*u[1],v[2]*u[0],v[0]*u[1]-v[1]*u[0]],rows=[[],[]];
  for(let i=0;i<6;i++){
    const a=i*TAU/6+.44,r=(.90+.15*hash(i,seed));
    for(const [j,origin,scale] of [[0,start,r0],[1,end,r1]])
      rows[j].push(origin.map((e,k)=>e+scale*r*(u[k]*Math.cos(a)+w[k]*Math.sin(a))));
  }
  for(let i=0;i<6;i++){
    const k=(i+1)%6;quad(b,rows[0][i],rows[0][k],rows[1][k],rows[1][i],[0x625d50,0x6d6757,0x716957][i%3]);
  }
}
function windTree(b,x,y,z,h,spread,seed,kind){
  const tones=kind==='pine'?pine:oak,lean=spread*(.41+.20*hash(1,seed));
  const root=[x,y-.21,z],knee=[x-.19*lean,y+h*.31,z+.24],fork=[x-lean*.61,y+h*.56,z+.38];
  branch(b,root,knee,h*.047,h*.032,seed);branch(b,knee,fork,h*.036,h*.020,seed);
  const lobes=kind==='pine'?[[-.37,-.28,.74,.66],[-.98,.21,.96,.84],[-.55,.65,.86,.67],[.12,.09,.71,.55]]:
    [[-.78,-.35,.79,.84],[-.23,.10,.83,.85],[-.57,.50,.96,.80],[.19,.49,.72,.63]];
  for(const [i,[dx,dz,rise,sz]] of lobes.entries()){
    const ex=x+dx*spread,ez=z+dz*spread,ey=y+h*rise;
    const joint=[mix(fork[0],ex,.61),ey-h*.25,mix(fork[2],ez,.49)];
    branch(b,i===0?knee:fork,joint,h*.023,h*.014,seed+i);
    branch(b,joint,[ex,ey-.09*h,ez],h*.016,h*.007,seed+i);
    const width=spread*sz,depth=width*(.72+.20*hash(dx+3,seed)),thick=h*(kind==='pine'?.34:.45);
    crown(b,ex,ey,ez,width,depth,thick,seed+rise*17,tones);
    // Smaller sprays project past the main crown, leaving irregular gaps
    // between foliage and visible branches even below the windward side.
    for(let j=0;j<2;j++){
      const a=(i*1.48+j*2.51+hash(j+3,seed))*Math.PI,frac=.74+.14*hash(i+3*j,seed);
      crown(b,ex+width*frac*Math.cos(a),ey+thick*(hash(i+j+40,seed)*.52-.30),
        ez+depth*frac*Math.sin(a),width*.43,depth*.54,thick*.80,seed+i*17+j,tones);
    }
  }
}

const woods={
  // Metres relative to each site, tree height, and horizontal crown spread.
  harbour:[[-14,-47,7.6,4.3],[-7,-42,5.5,3.6],[4,-37,6.7,4.9],[11,-20,7.9,5.4],[4,-14,5.2,3.9],
    [-12,5,10.8,6.4],[-4,12,8.4,6.4],[8,19,6.8,4.3],[-8,35,7.7,5.6],[12,48,5.1,4.0]],
  hollow:[[-16,-40,6.8,5.4],[-8,-36,6.3,4.4],[-1,-30,7.1,5.3],[9,-13,4.4,4.0],
    [-12,14,10.1,6.0],[-5,19,8.4,6.1],[2,22,6.7,4.8],[15,49,4.8,4.3]],
  cape:[[13,-61,6.0,5.2],[19,-53,5.5,4.4],[6,-43,8.7,6.9],[-2,-39,9.1,6.2],
    [-16,-25,5.7,5.2],[-8,-2,10.2,7.2],[5,8,8.3,6.4],[13,18,6.1,5.7],
    [-20,32,8.9,6.3],[-13,38,7.2,5.1],[3,62,5.8,4.8]],
  point:[[-11,-35,6.8,5.3],[-1,-31,7.5,6.8],[8,-20,6.8,5.4],[-7,3,9.1,6.8],
    [-15,14,8.3,6.2],[6,29,6.2,5.1],[12,37,4.5,4.1]]
};
function wood(b,d,x,site){
  const rows=woods[site],seed=Math.round(d*.18);
  for(let i=0;i<rows.length;i++){
    const [u,z,h,r]=rows[i],base=inland(d+z,x+u)+roadY(d+z)-roadY(d);
    windTree(b,u,base,z,h,r,seed+i*13,i%4===1?'oak':'pine');
    if(i%3!==1){
      crown(b,u+r*.85,base+.26,z+1.7,r*.67,r*.64,1.43,seed+i,oak);
      crown(b,u+r*.44,base+.32,z+2.9,r*.48,r*.47,1.26,seed+i+5,oak);
    }
  }
}

// A bedded road cut rises into the inland slope. Its stony foot is lower
// and closer to the road than the heather cap, without a vertical base seam.
const cuts={
  approach:[65,17,7.9,[.23,.59,.73,.92,1,.65,.48,.36,.17]],
  slate:[110,34,15.7,[.11,.30,.74,.81,.68,.97,1,.65,.48,.61,.25,.09]],
  foot:[91,26,6.3,[.09,.26,.56,.63,.84,1,.81,.68,.44,.49,.26,.07]]
};
function outcrop(b,d,x,site){
  const [length,width,height,shape]=cuts[site],seed=Math.round(d/7);
  const base=(u,z)=>inland(d+z,x+u)+roadY(d+z)-roadY(d);
  const rows=[];
  for(let i=0;i<(shape.length-1)*2+1;i++){
    const k=i*.5,t=k/(shape.length-1),v=mix(shape[Math.floor(k)],shape[Math.ceil(k)],k%1)*(.93+.12*hash(i+40,seed));
    const z=(t-.5)*length,u=width*(.10+.16*Math.sin(6*t+.4)+.08*hash(i,seed));
    const bed=.40+.065*Math.sin(t*12+1)+.046*hash(i+22,seed);
    rows.push([[u+width*.32,-.30],[u+width*(.19+.04*hash(i+1,seed)),.16],[u+width*.09,bed],
      [u+width*.084,bed+.027],[u-width*.03,.74+.08*hash(i+18,seed)],[u-width*.23,1],[u-width*.54,.62],[u-width*.79,-.17]]
      .map(([lat,r],j)=>{const zz=z+(j>0&&j<7?(hash(j+2*i,seed)-.5)*1.05:0);
        return [lat,base(lat,zz)+height*v*r,zz];}));
  }
  for(let i=1;i<rows.length;i++){
    const tones=[slate[i%4],slate[(i+1)%4],i%6<3?0x858b7d:slate[(i+1)%4],
      slate[(i+2)%4],heath[i%3],heath[(i+1)%3],heath[i%3]];
    for(let j=0;j<7;j++)quad(b,rows[i-1][j],rows[i][j],rows[i][j+1],rows[i-1][j+1],tones[j]);
  }
  for(let i=0;i<9;i++){
    const z=(hash(i+1,seed)-.5)*length,u=width*(.37+.36*hash(i+8,seed)),r=1.65+2.7*hash(i+19,seed);
    boulder(b,u,base(u,z)-.17,z,r*(.8+.28*hash(i+35,seed)),r*1.35,r*.62,hash(i+13,seed)*TAU,seed+i);
  }
  if(site==='foot'){
    for(const [i,h] of [[4,4.7],[9,6.2],[15,4.9],[18,3.8]]){
      const [u,y,z]=rows[i][5];
      windTree(b,u,y-.12,z,h,h*.64,seed+i,'oak');
    }
  }
}

function stacks(b,d){
  const y=-2-roadY(d);
  // Two remnant pillars at the edge of a tilted shelf, with unequal height
  // and a clear slot of sky between them.
  function pillar(x,z,w,h,lean,seed){
    const rings=[[],[],[],[]];
    for(let i=0;i<8;i++){
      const a=i*TAU/8+.17,dx=w*Math.cos(a)*(.83+.21*hash(i,seed)),dz=w*.59*Math.sin(a);
      for(const [j,[s,r]] of [[0,1.14],[.20,1],[.81,.74],[1,.53]].entries()){
        rings[j].push([x+dx*r+lean*s,y+(j?h*(s+.035*Math.sin(a*2)):-1.2),z+dz*r]);
      }
    }
    for(let j=1;j<4;j++)for(let i=0;i<8;i++){
      const k=(i+1)%8;quad(b,rings[j-1][i],rings[j-1][k],rings[j][k],rings[j][i],j===1?wet[i%3]:slate[(i+j)%4]);
    }
    const p=[x+lean,y+h+1.0,z];
    for(let i=0;i<8;i++)b.face([rings[3][i],rings[3][(i+1)%8],p],slate[(i+2)%4]);
  }
  boulder(b,-9,y-.65,1,25,13,3.6,.22,d,wet);
  pillar(-16,2,6.8,12.8,-2.6,d+1);pillar(-1,3,5.2,18.1,1.8,d+5);
  boulder(b,8,y-.72,-8,5.3,3.4,3.9,.8,d+11,slate);
}

function reef(b,d,site){
  const outer=site==='outer-reef',y=-2-roadY(d);
  for(const [x,z,rx,rz,h] of outer?[[-18,7,16,6,4.4],[-4,2,18,9,10.7],[10,-1,12,5.6,7.4],[29,7,5.8,4.7,3.9]]:
    [[-7,-3,9,4,3.8],[0,1,11,5,5.2],[12,5,6,3,2.6]])
    boulder(b,x,y-.61,z,rx,rz,h,.22+x*.011,d+x,slate);
}

function navigation(b,d,site){
  const y=-2-roadY(d),port=site==='entry',mark=port?0xb96351:0x567c66,iron=0x6d7971;
  b.cylinder(0,y+.24,0,.85,1.02,.92,0x535f5d,12);
  b.cylinder(0,y+.98,0,1.02,.52,.64,mark,12);
  b.cylinder(0,y+1.67,0,.48,.41,.85,mark,12);
  for(const side of [-1,1])b.beam([side*.41,y+2.02,0],[side*.22,y+3.20,0],.095,iron);
  b.cylinder(0,y+3.19,0,.37,.37,.12,iron,10);b.light(0,y+3.40,0,.18,.26,.18,port?0xff9c7d:0xb7e4bb);
  b.cylinder(0,y+3.81,0,port?.23:.29,port?.23:.025,.39,mark,10);
}

function sailingBoat(b,d,site){
  const water=-2-roadY(d),big=site==='cutter',cs=Math.cos(big?-.57:.33),sn=Math.sin(big?-.57:.33),scale=big?1:.81;
  const p=(x,y,z)=>[scale*(x*cs-z*sn),water+scale*y,scale*(x*sn+z*cs)];
  const rows=[[ -4.42,.08,.87],[-3.37,.97,.79],[-1.70,1.42,.73],[1.73,1.47,.70],[3.63,1.10,.79],[4.45,.79,.92]]
    .map(([z,w,h])=>[p(-w*.56,-.27,z),p(-w,h,z),p(w,h,z),p(w*.56,-.27,z)]);
  for(let i=1;i<rows.length;i++)for(let j=0;j<4;j++){
    const k=(j+1)%4,c=[0x607670,0xb4b4a0,0x607670,0x575b51][j];
    quad(b,rows[i-1][j],rows[i-1][k],rows[i][k],rows[i][j],c);
  }
  b.face(rows[0],0x72847d);b.face(rows.at(-1),0x607670);
  const mast=p(0,10.3,-.66);
  b.beam(p(0,.72,-.60),mast,.082,0xb5b3a0);
  b.beam(p(0,1.50,-.60),p(.67,1.87,3.10),.071,0x9da89b);
  // A reefed main and jib have a curved belly and a gap around the mast.
  const head=p(.015,9.52,-.55),tack=p(.04,1.72,-.53),clew=p(.69,1.90,3.00),belly=p(.59,3.85,.55);
  for(const [a,c,k] of [[head,tack,0xd0cbb3],[tack,clew,0xb6b4a3],[clew,head,0xc4c0ae]])b.face([a,c,belly],k);
  b.face([p(-.08,8.27,-.82),p(-.14,1.26,-3.89),p(-.73,1.89,-1.29)],big?0xc4bca0:0xc59877);
  b.beam(mast,p(0,1,-4.21),.023,0x9daba1);b.beam(mast,p(0,.98,4.05),.023,0x9daba1);
}

export function drawCoastLot([kind,d,x,site],b){
  if(kind==='island')island(b,d,site);
  else if(kind==='windwood')wood(b,d,x,site);
  else if(kind==='outcrop')outcrop(b,d,x,site);
  else if(kind==='stacks')stacks(b,d);
  else if(kind==='reef')reef(b,d,site);
  else if(kind==='sail')sailingBoat(b,d,site);
  else if(kind==='buoy')navigation(b,d,site);
}

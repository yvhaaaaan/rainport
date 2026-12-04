// Surveyed sites on the two inland courses. Coordinates are metres along and across the road.
export const uplandSites={
  quarry:[
    ['crusher',118,30],['excavator',454,-23],['conveyor',755,24],['haul',1050,19],
    ['excavator',1372,29],['silos',1645,-27],['crusher',1984,33],['haul',2280,-19],
    ['conveyor',2540,27],['excavator',2885,-29],['silos',3113,31]
  ],
  alpine:[
    ['lodge',128,-27],['lift',391,23],['hut',665,-23],['gallery',938,0],
    ['lodge',1356,26],['lift',1694,24],['hut',1990,-20],['gallery',2365,0],
    ['lift',2690,25],['lodge',3090,-26],['hut',3440,20],['gallery',3714,0],['lodge',4143,27]
  ]
};
const steel=0x465254,shade=0x323d40,guard=0xe4ae52,zinc=0xa1aaa6,earth=0xb6794d;

function belt(b,a,end,h0,h1,w) {
  const [ax,az]=a,[ex,ez]=end,n=8,dx=ex-ax,dz=ez-az,len=Math.hypot(dx,dz);
  const nx=dz/len,nz=-dx/len,p=(f,s,h=0)=>[ax+dx*f+nx*s,h0+(h1-h0)*f+h,az+dz*f+nz*s];
  b.beam(p(0,0),p(1,0),w,shade,.43);
  for(const s of [-w/2,w/2]){
    for(const h of [0,1.30])b.beam(p(0,s,h),p(1,s,h),.15,earth);
    for(let i=0;i<n;i++)b.beam(p(i/n,s,0),p((i+1)/n,s,1.30),.10,zinc);
    for(const f of [.18,.58,.91]){
      const top=p(f,s);b.beam([top[0]+s*.36,0,top[2]],top,.24,steel);
    }
  }
}
function hopper(b,x,z,h=8){
  const tan=0xb7a185;
  for(const u of [-3.1,3.1])for(const v of [-3.2,3.2])b.box(x+u,h/2,z+v,.33,h,.33,steel);
  const lo=[[x-.85,h*.51,z-1],[x+.85,h*.51,z-1],[x+.85,h*.51,z+1],[x-.85,h*.51,z+1]];
  const hi=[[x-3.6,h,z-3.8],[x+3.6,h,z-3.8],[x+3.6,h,z+3.8],[x-3.6,h,z+3.8]];
  for(let i=0;i<4;i++){
    b.face([lo[i],lo[(i+1)%4],hi[(i+1)%4],hi[i]],0x877c65);
    b.beam(hi[i],hi[(i+1)%4],.21,guard);
  }
  b.box(x,h+.75,z,7.36,1.5,7.74,tan);
  b.box(x,h+1.52,z,7.45,.16,7.82,steel);
  for(const u of [-1.55,1.55])b.box(x+u,h+.71,z-3.9,.095,1.45,.08,steel);
  for(const u of [-3.1,3.1]){
    b.beam([x+u,.45,z-3.2],[x+u,h*.56,z+3.2],.17,steel);
    b.beam([x+u,.45,z+3.2],[x+u,h*.56,z-3.2],.17,steel);
  }
  b.box(x,h-.2,z-4.3,8.52,.24,1.37,steel);
  for(let i=0;i<6;i++)b.box(x-4.13+i*1.65,h+.36,z-4.91,.085,1.18,.085,guard);
  b.box(x,h+.95,z-4.91,8.37,.09,.09,guard);
}
function silo(b,x,z,h) {
  const skin=0xc3b9a4;
  for(const dx of [-1.6,1.6])for(const dz of [-1.6,1.6])b.box(x+dx,2.65,z+dz,.26,5.3,.26,steel);
  b.cylinder(x,4.45,z,.72,2.42,3.5,skin,22);
  b.cylinder(x,6.2+h/2,z,2.42,2.42,h,skin,22);
  b.cylinder(x,6.2+h+.45,z,2.54,.31,.9,zinc,22);
  for(let i=0;i<4;i++)b.cylinder(x,6.42+h*i/4,z,2.46,2.46,.10,steel,22);
  for(const u of [-.25,.25])b.box(x+u,5.0+h/2,z-2.50,.07,h+2.5,.08,steel);
  for(let y=4;y<h+6.4;y+=.82)b.box(x,y,z-2.53,.54,.07,.07,zinc);
}
function barrel(b,x,y,z,r,w,tyre=0x3a3631){
  const circle=(u,r)=>Array.from({length:14},(_,i)=>[u,y+r*Math.cos(i*Math.PI/7),z+r*Math.sin(i*Math.PI/7)]);
  const a=circle(x-w/2,r),d=circle(x+w/2,r);
  for(let i=0;i<14;i++)b.face([a[i],d[i],d[(i+1)%14],a[(i+1)%14]],tyre);
  for(const s of [-1,1]){b.face(s<0?a:d,tyre);b.face(circle(x+s*(w/2+.025),r*.54),0xb8995c);}
}
function excavator(b){
  for(const x of [-1.52,1.52]){
    b.box(x,.78,0,1.10,1.18,4.95,shade);
    for(const z of [-2.24,2.24])barrel(b,x,.76,z,.65,1.12);
    for(let z=-2.25;z<2.55;z+=.57)b.box(x,.22,z,1.20,.14,.18,steel);
  }
  b.cylinder(0,1.48,0,1.35,1.35,.52,steel);
  b.box(.13,2.32,.45,3.9,1.44,4.16,guard);
  b.box(.91,3.87,-.39,1.38,1.73,1.83,0x536b73);
  b.box(.91,4.77,-.39,1.60,.16,2.01,guard);
  for(const x of [.25,1.59])b.box(x,3.82,-1.26,.12,1.89,.12,guard);
  b.box(-.48,3.09,1.20,1.65,.30,1.18,shade);
  // The boom turns across the work pad; the hydraulic ram follows a separate pivot.
  const foot=[-.73,2.91,-.93],elbow=[-3.71,7.53,-4.24],tip=[-6.95,3.27,-5.36];
  b.beam(foot,elbow,.76,guard,.88);b.beam(elbow,tip,.59,guard,.61);
  b.beam([-.86,2.43,-1.76],[-2.77,6.3,-3.9],.23,steel);b.beam([-2.77,6.3,-3.9],elbow,.13,zinc);
  b.beam([-3.5,7.73,-4.04],[-6.26,4.68,-5.12],.17,zinc);
  b.beam(tip,[-7.5,1.35,-5.61],.70,steel,1.15);
  b.box(-7.85,1.15,-5.68,1.48,.32,1.48,steel);
  for(const z of [-6.23,-5.72,-5.18])b.beam([-8.35,1.16,z],[-8.72,1.01,z],.14,steel);
}
function haul(b){
  for(const x of [-1.94,1.94])for(const z of [-2.5,2.10])barrel(b,x,1.24,z,1.22,.79);
  b.box(0,1.51,.03,3.29,.79,6.85,steel);
  b.box(.48,3.01,-2.64,2.81,2.02,2.36,guard);
  b.box(.91,4.36,-2.71,1.57,1.14,1.93,0x53666a);
  b.box(.91,4.97,-2.71,1.86,.16,2.18,guard);
  b.box(0,2.75,.95,3.96,.48,5.81,0xac803b);
  for(const s of [-1,1]){
    const x=s*2.03;
    b.face([[x,2.84,-2.00],[x,4.39,-2.17],[x,4.39,3.95],[x,3.90,4.34],[x,2.84,2.53]],guard);
    b.beam([x,4.39,-2.17],[x,4.39,3.95],.18,0xc69849);
  }
  b.box(0,4.31,-2.07,4.23,.27,1.12,guard);
}
function cabin(b,x,y,z,color){
  b.box(x,y+.62,z,1.82,1.14,1.46,color);
  b.box(x,y+1.51,z,1.77,.78,1.39,0x426570);
  b.box(x,y+1.98,z,1.98,.20,1.56,color);
  b.beam([x,y+2.04,z],[x+.4,y+3.06,z],.10,steel);
}
function lift(b){
  function tower(x,z,h){
    b.box(x,1,z,3.0,2,3.1,0x9b9c97);
    b.beam([x-1.16,1.8,z],[x-.45,h,z],.31,zinc);b.beam([x+1.16,1.8,z],[x+.45,h,z],.31,zinc);
    for(let y=2.3;y<h-2.1;y+=2.4)b.beam([x-.83,y,z],[x+.83,y+2.3,z],.11,steel);
    b.box(x,h,z,1.84,.48,6.0,steel);
    for(const v of [-2.43,2.43])b.box(x,h+.3,z+v,1.38,.35,.49,zinc);
  }
  tower(0,0,12.7);tower(-51,17,20.3);
  for(const dz of [-2.35,2.35]){
    b.beam([15,11,-5+dz],[0,13.1,dz],.066,steel);
    b.beam([0,13.1,dz],[-24,14,8+dz],.068,steel);
    b.beam([-24,14,8+dz],[-51,20.7,17+dz],.068,steel);
    b.beam([-51,20.7,17+dz],[-73,21.4,23+dz],.068,steel);
  }
  cabin(b,-17,10.7,3.33,0xb44836);cabin(b,-38,14.42,15.0,0xcd6244);
}
function chalet(b,small){
  const w=small?5:10,l=small?5.3:13,h=small?3.3:6.2;
  b.box(0,.68,0,w+1.0,1.36,l+.62,0x8e9286);
  b.box(0,(h+1)/2,0,w,h-1,l,small?0x896c51:0xa28a6d);
  for(const z of [-l/2,l/2])b.face([[-w/2,h,z],[0,h+w*.33,z],[w/2,h,z]],0x84664f);
  for(const x of [-w/2-.8,w/2+.8]){
    b.face([[x,h-.30,-l/2-.85],[0,h+w*.36,-l/2-.85],[0,h+w*.36,l/2+.85],[x,h-.30,l/2+.85]],0xced4cd);
    b.box(x,h-.36,0,.15,.18,l+1.7,0x726e66);
  }
  for(const x of [-w*.28,w*.28]){
    b.box(x,h-.95,-l/2-.06,w*.21,1.13,.11,0x43606a);
    b.box(x,h-.95,-l/2-.14,.09,1.15,.07,0xd2bea2);
  }
  for(const s of [-1,1])for(let z=-l/2+1.5;z<l/2-.3;z+=3.33)b.box(s*(w/2+.045),h-1.16,z,.12,1.35,1.54,0x506c70);
  b.box(w*.19,h+w*.21+.62,l*.20,.75,1.9,.83,0x8d806e);
  if(!small){b.box(0,h-2.27,-l/2-.65,w+.42,.19,1.68,0x715942);
    for(let x=-w*.46;x<w*.49;x+=.89)b.box(x,h-1.83,-l/2-1.43,.09,.83,.09,0x795e46);
    b.box(0,h-1.39,-l/2-1.43,w+.24,.12,.13,0x785f47);
  }
}
function gallery(b){
  const slab=0x9a9f99;
  for(const z of [-17,-10,-3,4,11,18]){
    for(const s of [-1,1]){
      b.box(s*9.8,3.65,z,.97,7.3,1.23,slab);
      b.beam([s*9.8,5.19,z],[s*7.48,7.18,z],.45,slab,.62);
    }
    b.box(0,7.47,z,21.2,.71,1.30,0x888f8c);
  }
  b.box(0,8.04,.5,21.7,.59,37.2,0xbabbb0);
  b.box(-9.97,3.45,.5,.78,6.9,35.8,0x929a96);
  b.box(0,8.43,.5,21.9,.21,37.4,0xd2d5cb);
  for(const s of [-1,1])b.box(s*10.59,8.29,.5,.17,.70,37.50,0x98a59d);
}
function stockpile(b,x,z,r,h,tone){
  const n=13,top=[x-.19*r,h,z+.13*r],foot=[],shoulder=[];
  for(let i=0;i<n;i++){
    const a=i*2*Math.PI/n,j=1+.07*Math.sin(i*7.8);
    foot.push([x+r*j*Math.cos(a),-.09,z+r*.74*j*Math.sin(a)]);
    shoulder.push([x+r*(.43+.06*Math.cos(i*3.1))*Math.cos(a),h*(.6+.09*Math.sin(i*3.4)),z+r*.34*Math.sin(a)]);
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n;b.face([top,shoulder[i],shoulder[j]],tone);
    b.face([shoulder[i],foot[i],foot[j]],tone);b.face([shoulder[i],foot[j],shoulder[j]],tone);
  }
}
function workPad(b,x,z,w,l){
  b.box(x,-.70,z,w,1.42,l,0x9d8c73);
  for(const side of [-1,1])for(const off of [-.32,0,.32])
    b.box(x+side*(w*.5-.43),.34,z+off*l,.72,.67,l*.29,0xa59681);
}
export function drawUplandSite(id,b){
  switch(id){
    case 'excavator':workPad(b,0,.6,14,13);stockpile(b,-6,-4.7,3.15,2.2,0xb19475);return excavator(b);
    case 'haul':workPad(b,0,1,9.8,16);return haul(b);
    case 'lift':return lift(b);
    case 'lodge':return chalet(b,false);
    case 'hut':return chalet(b,true);
    case 'gallery':return gallery(b);
    case 'silos':workPad(b,0,2,15,22);silo(b,-3,0,9.8);silo(b,3.2,.58,11.4);belt(b,[1,11],[-9,22],8.1,2.5,1.65);return;
    case 'conveyor':workPad(b,0,2,17,25);stockpile(b,-8,-11,5.25,3.36,0x9b8c7d);
      hopper(b,2,5,10);belt(b,[2,4],[-12,-14],9.2,2.2,2.32);return;
    case 'crusher':
      workPad(b,0,1,24,29);stockpile(b,-12,-21,5.50,3.10,0xb39575);stockpile(b,8,20,6.1,3.4,0xa48369);
      b.box(1,2.83,-6.5,5.73,2.30,5.16,0x668082);b.box(1,4.03,-6.5,5.80,.22,5.22,0x9fa397);
      for(let i=0;i<7;i++)b.box(-.98+i*.41,3.04,-9.13,.16,.63,.07,steel);
      hopper(b,-2,-3,9.0);silo(b,5,4,6.3);silo(b,10,5,7.7);
      belt(b,[-1,-3],[-13,-23],8.1,2.03,2.18);belt(b,[2,6],[8,22],5.8,2.3,1.87);return;
  }
}

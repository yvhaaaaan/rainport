// Local metres. +Z is the racing direction; the clock, stem and market entrance
// face riders as they arrive from -Z. Fixed landmarks share the scenery batches.
const mix=(a,b,t)=>a+(b-a)*t;
const dock={steel:0x45606a,dark:0x2d424d,edge:0x819499,concrete:0x77796e,timber:0x685542};

function chamferedBox(b,x,z,w,l,cut,base,top,wall,roof){
  const ring=[[-w+cut,-l],[w-cut,-l],[w,-l+cut],[w,l-cut],[w-cut,l],[-w+cut,l],[-w,l-cut],[-w,-l+cut]];
  const at=(i,y)=>[x+ring[i][0],y,z+ring[i][1]];
  for(let i=0;i<8;i++){
    const j=(i+1)%8;b.face([at(i,base),at(j,base),at(j,top),at(i,top)],wall);
  }
  b.face(ring.map((_,i)=>at(i,top)),roof);
}

function clockDial(b,at){
  const rim=(r,d)=>Array.from({length:32},(_,i)=>{
    const a=i*Math.PI/16;return at(r*Math.sin(a),r*Math.cos(a),d);
  });
  b.face(rim(1.74,0),0x474d47);b.face(rim(1.62,.05),0xb9a574);b.face(rim(1.51,.08),0xe1d7b6);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,r=i%3===0?1.13:1.28;
    b.beam(at(r*Math.sin(a),r*Math.cos(a),.12),at(1.42*Math.sin(a),1.42*Math.cos(a),.12),i%3===0?.095:.055,0x343e39);
  }
  const hub=at(0,0,.16);
  b.beam(hub,at(-.68,.44,.16),.14,0x263431);b.beam(hub,at(.89,.71,.16),.092,0x263431);
  b.face(rim(.12,.20),0x71664c);
}

function customs(b){
  const plaster=0xa6a89b,stone=0xc0c0aa,teal=0x475f60,copper=0x65877d,glass=0x344e58;
  b.box(-.8,.11,0,21.4,.22,49.2,0x626964);
  // The original customs clock tower stands at the head of a postwar pit block.
  chamferedBox(b,.1,-15.3,4.9,6.6,.84,.22,4.35,0x797c71,stone);
  chamferedBox(b,.1,-15.3,4.72,6.43,.79,4.35,4.64,stone,stone);
  chamferedBox(b,.4,-16.4,3.20,3.77,.40,4.64,16.15,plaster,stone);
  for(const x of [-2.49,3.29]){
    b.box(x,10.05,-20.17,.29,10.78,.32,stone);
    b.box(x,10.05,-12.63,.29,10.78,.32,stone);
  }
  for(const x of [-.58,.4,1.38]){
    b.box(x,8.27,-20.19,.46,4.71,.12,teal);
    b.light(x,8.20,-20.255,.21,3.79,.05,0xd3b075);
  }
  for(const z of [-17.63,-16.4,-15.17])b.box(-2.83,8.27,z,.16,4.71,.41,teal);
  clockDial(b,(u,v,d)=>[.4+u,13.39+v,-20.19-d]);
  clockDial(b,(u,v,d)=>[-2.83-d,13.39+v,-16.4-u]);
  chamferedBox(b,.4,-16.4,3.55,4.12,.56,15.97,16.40,stone,copper);
  chamferedBox(b,.4,-16.4,2.78,3.26,.62,16.40,18.40,glass,copper);
  for(const x of [-1.48,-.22,1.08,2.28])b.box(x,17.38,-19.67,.15,1.84,.11,0xa1ab9c);
  for(const z of [-18.50,-17.09,-15.70,-14.32])b.box(-2.395,17.38,z,.12,1.84,.17,0xa1ab9c);
  b.light(.03,17.30,-19.72,.83,.62,.08,0xe8c88d);
  b.light(-2.43,17.34,-15.11,.07,.61,.89,0xbcd7d8);
  chamferedBox(b,.4,-16.4,3.44,3.87,.68,18.40,18.70,copper,copper);
  chamferedBox(b,.4,-16.4,1.78,2.20,.39,18.70,19.60,teal,copper);
  b.cylinder(.4,21.15,-16.4,.11,.068,3.1,0x99a29b,8);
  b.light(.4,22.77,-16.4,.19,.21,.19,0xe87257);
  // Recessed track-facing garage openings; the upper floor is a glazed pit
  // wall, not a row of lit rectangles painted on the garage doors.
  const z0=-8.6,bay=6.35,bays=5,center=z0+bays*bay/2;
  b.box(6.05,2.08,center,3.80,4.10,bays*bay,0x787f78);
  b.box(.63,4.30,center,11.30,.43,bays*bay+.7,stone);
  b.box(2.85,5.67,center,6.6,2.37,bays*bay-.32,glass);
  b.box(2.83,6.93,center,7.43,.31,bays*bay+.40,copper);
  b.box(-.57,4.83,center,.20,.52,bays*bay-.24,teal);
  b.box(-.62,6.34,center,.15,.11,bays*bay-.25,0x9fa99c);
  b.box(-5.22,4.24,center,1.25,.47,bays*bay+1.2,teal);
  for(let i=0;i<=bays;i++){
    const z=z0+i*bay;
    b.box(-3.83,2.15,z,.52,4.22,.48,stone);
    b.beam([-3.84,3.22,z],[-5.63,4.16,z],.13,0x536863);
    b.box(-.54,5.70,z+.12,.22,2.05,.15,0xa6ab99);
    if(i===bays)break;
    const mid=z+bay/2;
    b.box(3.95,1.85,mid,.12,3.28,bay-.49,0x3c484a);
    for(const y of [1.00,1.57,2.14,2.71])b.box(3.84,y,mid,.11,.065,bay-.75,0x6a7571);
    b.box(-.57,5.67,mid,.12,1.93,.08,0x93a495);
    b.light(-4.45,3.93,mid,.36,.13,3.18,i%2===0?0xf0cf9c:0xbfd9dc);
    b.light(-.62,5.77,mid+.91,.05,.71,1.62,i===2?0xe4c897:0x90b9bc);
    b.box(-6.83,.24,mid,.13,.035,4.65,0xd7c8a0);
    if(i===1||i===3){
      b.box(-2, .77,mid+.35,1.06,1.12,2.05,0x85544a);
      b.box(-2,1.38,mid+.35,1.15,.14,2.16,0xb3b7ab);
      for(const y of [.59,.88,1.15])b.box(-2.54,y,mid+.35,.05,.048,1.52,0xccc8b7);
    }
  }
  for(const [x,z] of [[-3.31,-4.89],[-1.23,18.04]]){
    for(let n=0;n<3;n++)b.cylinder(x,.42+n*.34,z,.59,.59,.31,0x2e3534,14);
    b.cylinder(x,1.275,z,.29,.29,.025,0x626b68,14);
  }
}

// Keel, turn of the bilge, chine and sheer for each half of the hull.
// The bow points towards approaching drivers and the open steelwork faces +X.
function drydock(b){
  const steel=dock.steel,orange=0xb37850,oxide=0x864e40,primer=0xa86046;
  b.box(0,.17,0,25.01,.34,55.9,0x616964);
  for(const side of [-1,1]){
    b.box(side*11.98,.76,0,1.05,1.32,55.85,0x929185);
    b.box(side*11.27,.48,0,.65,.50,55.7,0x777b73);
    b.box(side*10.36,.44,0,.14,.20,54.75,0x454f50);
  }
  const stations=[[-23.5,.16,6.1,10.95],[-21.0,1.52,3.72,10.5],[-18.2,2.74,2.24,9.92],
    [-14.5,3.97,1.62,9.21],[-9,4.76,1.45,8.65],[-3,4.92,1.45,8.43],
    [4,4.91,1.45,8.37],[10,4.68,1.49,8.41],[15.8,4.30,1.75,8.45],[20.7,3.50,2.13,8.51]];
  function frame(z,side){
    let i=0;while(i<stations.length-2&&stations[i+1][0]<z)i++;
    const a=stations[i],v=stations[i+1],t=(z-a[0])/(v[0]-a[0]);
    const w=mix(a[1],v[1],t),y=mix(a[2],v[2],t),h=mix(a[3],v[3],t);
    return [[0,y,z],[side*w*.42,y+.11*(h-y),z],[side*w*.78,y+.30*(h-y),z],
      [side*w*.97,y+.62*(h-y),z],[side*w,h,z]];
  }
  const cuts=[-23.5,-21,-18.2,-15.4,-12.6,-9.8,-7,-4.2,-1.4,1.4,4.2,7,9.8,12.6,15.4,18.2,20.7];
  for(const s of [-1,1]){
    const ribs=cuts.map(z=>frame(z,s));
    for(let i=0;i<ribs.length;i++){
      const r=ribs[i];
      for(let k=0;k<4;k++)b.beam(r[k],r[k+1],.19,i%3===0?orange:oxide,.26);
      if(!i)continue;
      const p=ribs[i-1];
      for(let k=0;k<4;k++){
        if(s>0&&k>=2&&i>3&&i<14)continue;
        // Rolled plates are lofted as triangles, keeping each individual face planar.
        const shade=k<2?0x553e38:i%4===0?0x915643:k===3?primer:oxide;
        b.face([p[k],r[k],r[k+1]],shade);b.face([p[k],r[k+1],p[k+1]],shade);
      }
      for(const k of [1,2,4])b.beam(p[k],r[k],k===4?.14:.10,k===4?0xc48b60:0x8c5b49);
    }
  }
  for(const z of [-16,-10,-4,2,8,14,19]){
    const y=frame(z,1)[0][1];
    b.box(0,(y+.32)/2,z,1.85,y-.32,1.15,dock.timber);
    b.beam([2.7,.45,z],[3.46,frame(z,1)[2][1]-.10,z],.26,0xa08664);
  }
  const stern=frame(20.7,1),sternLeft=frame(20.7,-1);
  for(let k=0;k<4;k++)b.face([sternLeft[k],stern[k],stern[k+1],sternLeft[k+1]].filter((p,i)=>k!==0||i!==0),oxide);
  // Paired rail bogies and splayed portal legs support a fixed double-girder crane.
  for(const s of [-1,1])for(const dz of [-1,1]){
    const px=s*10.35,pz=3+dz*4.26;
    b.box(px,.86,pz,1.13,.77,2.72,dock.dark);b.box(px,1.37,pz,1.27,.35,2.24,0xaa8b51);
    b.beam([px,1.40,pz],[s*7.90,18.3,3+dz*1.62],.65,steel,.84);
    b.beam([px,3.38,pz],[s*7.92,15.67,3-dz*1.47],.26,dock.edge);
  }
  for(const dz of [-1.58,1.58]){
    const z=3+dz;
    b.beam([-12.55,18.14,z],[13.10,18.14,z],.48,steel,.74);
    b.beam([-12.55,20.60,z],[13.10,20.60,z],.30,0x698590,.44);
    for(let i=0;i<10;i++){
      const x=-12.52+i*2.55,n=x+2.55;
      b.beam([x,i%2?20.50:18.30,z],[n,i%2?18.30:20.50,z],.19,0x718993);
    }
  }
  for(const x of [-12.35,-8,-3.65,.65,4.95,9.25,12.91])b.beam([x,20.59,1.38],[x,20.59,4.62],.19,steel);
  b.box(4.0,20.90,3,4.90,.47,4.02,0xbf934f);b.box(4.0,21.70,3,3.23,1.22,2.17,0xb38040);
  b.box(10.62,16.90,2.40,2.46,2.28,2.48,0xae844b);
  b.box(10.62,17.34,1.14,2.08,.80,.07,0x394c51);b.light(11.89,17.32,2.29,.05,.60,1.57,0xe7cc9b);
  b.light(11.95,15.65,2.28,.22,.13,.38,0xffce8d);
  for(const x of [2.82,5.18])b.beam([x,18.06,3],[x,13.01,3],.074,0x434b49);
  b.box(4,12.89,3,3.51,.35,.65,0xcda150);
  const suspended=[[1.15,11.21,3],[1.65,10.43,3],[2.75,9.83,3],[4.22,9.57,3],[5.79,9.88,3],[6.62,10.79,3]];
  for(let i=1;i<suspended.length;i++)b.beam(suspended[i-1],suspended[i],.21,primer,.36);
  b.beam([2.43,12.76,3],suspended[0],.066,0x6b6857);b.beam([5.54,12.76,3],suspended.at(-1),.066,0x6b6857);
  for(const z of [-12,-3,9,17]){
    b.box(6.22,3.79,z,1.73,.21,3.00,0x8b7961);
    for(const dz of [-1.28,1.28])b.beam([6.87,.4,z+dz],[6.87,4.80,z+dz],.092,dock.steel);
    b.beam([6.87,4.74,z-1.28],[6.87,4.74,z+1.28],.075,0xc3a55d);
    b.light(7.02,4.05,z,.14,.16,.57,0xd5e6dd);
  }
}

function masonryArch(b,at,rise,radius,spring,top){
  const outline=(t,w,h,d)=>at(w*Math.cos(t),spring+h*Math.sin(t),d);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/12,n=(i+1)*Math.PI/12;
    const innerA=outline(a,radius,rise,0),innerB=outline(n,radius,rise,0);
    const outerA=outline(a,radius+.23,rise+.26,0),outerB=outline(n,radius+.23,rise+.26,0);
    b.face([innerA,innerB,outerB,outerA],i===5||i===6?0xcfbc92:0xb2a383);
    b.face([innerA,innerB,outline(n,radius,rise,-.47),outline(a,radius,rise,-.47)],0x7d715e);
    const ua=(radius+.23)*Math.cos(a),ub=(radius+.23)*Math.cos(n);
    b.face([outerA,outerB,at(ub,top,0),at(ua,top,0)],0x8d7162);
  }
}

function market(b){
  const brick=0x917465,roof=0x637573,timber=0x795f47,apron=0xb4a687;
  const left=-4.60,right=9.05,first=-18,bay=8.6,end=first+4*bay;
  b.box(-.35,.12,0,21.6,.24,43.6,0x77776a);
  b.box(1.68,.34,-.62,16.15,.42,36.6,apron);
  b.box(right-.35,3.03,(end+first)/2,.69,5.05,end-first,brick);
  b.box((right+left)/2,3.00,end-.18,right-left,4.96,.39,brick);
  // Four northlight bays. The diagonal roof planes expose a row of tall lit
  // clerestories towards arriving traffic, with a sawtooth profile broadside.
  for(let j=0;j<4;j++){
    const z=first+bay*j,mid=z+bay/2;
    const high=8.85+(j===0?.37:0),low=5.83;
    b.face([[left-.54,high,z-.17],[right+.57,high,z-.17],[right+.57,low,z+bay+.04],[left-.54,low,z+bay+.04]],roof);
    b.face([[left,5.42,z],[left,high-.06,z],[left,low,z+bay],[left,5.42,z+bay]],0x8c8170);
    b.face([[right,5.42,z+bay],[right,low,z+bay],[right,high-.06,z],[right,5.42,z]],0x776e60);
    b.box((left+right)/2,(5.65+high)/2,z,right-left,high-5.65,.25,0x556965);
    for(let k=0;k<6;k++){
      const x=left+1.16+k*2.24;
      b.box(x,7.15,z-.15,1.94,1.81,.07,0x637e77);
      if((j+k)%3!==0)b.light(x,7.18,z-.20,1.80,.86,.06,(j+k)%2?0xb6b09a:0xc8ac80);
      b.box(x,7.18,z-.245,1.95,.075,.06,timber);
    }
    b.beam([left-.53,high,z-.18],[right+.56,high,z-.18],.18,0x98a29a);
    b.beam([left-.53,high,z-.18],[left-.53,low,z+bay],.17,0x7f8c83);
    b.beam([left-.55,low-.08,z+bay],[right+.56,low-.08,z+bay],.16,0x505e58);
    for(const x of [-2.45,.35,3.15,5.95,8.13])
      b.beam([x,high+.04,z-.11],[x,low+.04,z+bay],.062,0x83918b);
    // The market hall is open at street level. Return each brick arch into
    // the interior so the cut-throughs read from the approaching corner.
    masonryArch(b,(u,y,d)=>[left-d,y,mid+u],1.35,3.45,2.58,5.46);
    b.box(left,1.52,z+.25,.78,2.91,1.49,brick);
    b.box(left,2.60,z+.25,.93,.21,1.53,0xb6a789);
    b.box(left-.02,5.55,mid,1.01,.25,bay,apron);
    b.box(2.02,1.02,mid-.56,1.13,.90,4.49,0x867d67);
    b.box(2.02,1.50,mid-.56,1.30,.12,4.80,0xbbaf91);
    // Deep enamel pendant shades; the small luminous face is visible below
    // the rolled rim without making the whole roof glow.
    for(const dz of [-1.85,1.40]){
      const pz=mid+dz;
      b.beam([-3.31,5.53,pz],[-3.31,3.94,pz],.052,0x424a45);
      b.cylinder(-3.31,3.84,pz,.34,.105,.28,0x485d53,12);
      b.light(-3.31,3.68,pz,.46,.07,.43,0xffcc83);
    }
  }
  b.box(left,1.51,end-.15,.79,2.90,1.55,brick);
  const fx=2.16;
  masonryArch(b,(u,y,d)=>[fx+u,y,first-d],1.44,3.04,2.35,5.45);
  b.box(-3.04,2.88,first+.13,3.13,5.03,.57,brick);
  b.box(7.32,2.88,first+.13,3.47,5.03,.57,brick);
  b.box(fx,5.56,first-.10,13.71,.24,.71,apron);
  for(const x of [-3.01,7.42]){
    b.box(x,2.64,first-.23,1.74,2.45,.12,0x4c5b54);
    b.light(x,2.70,first-.31,1.34,1.93,.06,0xcaa570);
    b.box(x,2.68,first-.37,.10,2.18,.07,timber);
    b.box(x,2.73,first-.36,1.46,.10,.07,timber);
  }
  // A metal fish, suspended over the auction entrance. Its forked tail and
  // dorsal fin give a recognisable silhouette even when the grille is in shade.
  const fish=(u,y,d)=>[fx+u,4.66+y,first-.72-d];
  for(const u of [-1.15,1.16])b.beam(fish(u,.18,0),fish(u,.91,0),.058,0x46544b);
  b.face([fish(-1.20,0,0),fish(-.70,.28,0),fish(.31,.36,0),fish(1.0,.21,0),
    fish(1.38,-.025,0),fish(.65,-.23,0),fish(-.30,-.27,0)],0xebc680);
  b.face([fish(-1.09,.022,0),fish(-1.81,.37,0),fish(-1.61,.016,0)],0xc89355);
  b.face([fish(-1.09,.022,0),fish(-1.61,.016,0),fish(-1.79,-.32,0)],0xc89355);
  b.face([fish(-.41,.22,0),fish(-.47,.53,0),fish(.18,.29,0)],0xe1aa61);
  b.box(fx+.78,4.73,first-.76,.105,.10,.038,0x414c42);
  // Two runs of street stalls: alternating canvas panels cover actual open
  // counters and auction crates. Their nearest edge is eleven metres inboard.
  for(const [start,length,warm] of [[-16.85,12.25,true],[-2.55,15.4,false]]){
    const outer=-10.85,inner=-4.75,swatch=warm?0xb16b4f:0x6a8580;
    for(let i=0;i<8;i++){
      const z=start+length*i/8,n=start+length*(i+1)/8;
      const c=i%3===1?0xb3ae91:swatch;
      b.face([[inner,4.72,z],[inner,4.72,n],[outer,3.20,n],[outer,3.20,z]],c);
      b.face([[outer,3.20,z],[outer,3.20,n],[outer,2.96,n],[outer,2.96,z]],c);
    }
    for(const z of [start,start+length/2,start+length]){
      b.beam([outer+.20,.28,z],[outer+.20,3.24,z],.11,timber);
      b.beam([outer+.20,2.42,z],[inner,4.61,z],.09,0x5c685d);
    }
    b.beam([outer,3.2,start],[outer,3.2,start+length],.10,timber);
    for(let j=0;j<3;j++){
      const z=start+length*(j+.5)/3;
      b.box(-8.84,.82,z,1.55,1.04,2.83,0x6f6652);
      b.box(-8.84,1.38,z,1.73,.12,3.01,0xc0b29a);
      b.box(-8.88,1.51,z+.49,1.14,.17,1.12,0x79918b);
      b.light(-8.48,2.70,z,.44,.09,.37,0xffc878);
      const px=j%2===0?-9.62:-6.73;
      b.box(px,.53,z-1.31,.83,.51,.88,0x957755);
      b.box(px,.80,z-1.31,.88,.072,.92,0xb08b60);
    }
  }
}

export function addHarborLandmark(id,b){
  switch(id){
    case 'customs': return customs(b);
    case 'drydock': return drydock(b);
    case 'market': return market(b);
  }
}

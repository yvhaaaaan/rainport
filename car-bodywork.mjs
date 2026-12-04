// Rainport gravel hatch. Each horizontal belt describes the bumper, swage,
// glass or roof at that height. Curves around and between the belts form one
// shell. The glazing, shut lines, lamps and vents follow that same surface.
export function rallyChassis(T,palette) {
  const positions=[],normals=[],colors=[],coefficients=[];
  const rearLens=palette.length,smokedLens=rearLens+1,reflector=rearLens+2,caliper=rearLens+3;
  palette=[...palette,[0x681b27,.38,.19],[0x32424e,.60,.18],[0xacbec4,.86,.22],[0xc7753c,.36,.47]];
  const swatches=palette.map(([hex])=>new T.Color(hex));
  const v3=(x,y,z)=>new T.Vector3(x,y,z);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>(t=clamp(t,0,1),t*t*(3-2*t));
  function cardinal(a,b,c,d,t){
    return b+(.5*(c-a)+((a-2.5*b+2*c-.5*d)+(-.5*a+1.5*b-1.5*c+.5*d)*t)*t)*t;
  }
  function axis(a,b,c,d,t){return v3(cardinal(a.x,b.x,c.x,d.x,t),cardinal(a.y,b.y,c.y,d.y,t),cardinal(a.z,b.z,c.z,d.z,t));}

  // Rear tip, nose tip, rear/front/mid half widths and rear/mid/front heights.
  // The sill is cut up around both wheels. The upper belts taper inwards over
  // the occupants and move forwards along the tailgate, backwards up the hood.
  const belts=[
    [-1.91,1.93,.94,.93,.88,.250,.221,.251],
    [-2.024,2.038,.978,.973,.909,.305,.267,.302],
    [-2.035,2.052,.985,.978,.920,.405,.370,.399],
    [-2.013,2.029,.985,.975,.925,.523,.514,.515],
    [-1.986,2.009,.977,.971,.923,.639,.640,.609],
    [-1.968,1.978,.965,.955,.920,.722,.735,.673],
    [-1.922,1.924,.950,.939,.908,.799,.816,.721],
    [-1.891,1.770,.930,.916,.895,.828,.861,.743],
    [-1.842,1.259,.907,.893,.877,.890,.890,.825],
    [-1.797,.910,.877,.862,.857,.932,.911,.878],
    [-1.734,.804,.853,.843,.839,1.015,.972,.929],
    [-1.530,.510,.790,.771,.789,1.220,1.172,1.160],
    [-1.370,.302,.739,.721,.739,1.340,1.310,1.302],
    [-1.255,.157,.694,.685,.705,1.388,1.385,1.368],
    [-1.141,.048,.643,.628,.651,1.418,1.426,1.394],
    [-1.019,-.048,.530,.526,.537,1.439,1.454,1.413],
    [-.885,-.155,.335,.334,.347,1.454,1.470,1.426],
    [-.705,-.311,.115,.115,.121,1.469,1.477,1.450],
    [-.525,-.490,.012,.012,.012,1.478,1.479,1.475]
  ];
  const rings=belts.map(([back,nose,r,f,m,yr,ym,yf])=>{
    const length=nose-back;
    const make=(x,t,dy=0)=>v3(x,t<.5?mix(yr,ym,smooth(t*2))+dy:mix(ym,yf,smooth((t-.5)*2))+dy,back+length*t);
    return [make(0,0),make(.45*r,.004),make(.76*r,.019),make(.925*r,.049),
      make(.983*r,.091),make(r,.195),make(m,.362),make(m,.538),make(f,.715),
      make(f,.825),make(.983*f,.892),make(.921*f,.945),make(.748*f,.981),
      make(.432*f,.996),make(0,1)];
  });
  const END=14,TOP=rings.length-1;
  function ringPoint(level,u){
    const row=rings[clamp(level,0,TOP)],i=Math.min(END-1,Math.floor(u));
    const reflected=(idx)=>idx<0?v3(-row[1].x,row[1].y,row[1].z):
      idx>END?v3(-row[END-1].x,row[END-1].y,row[END-1].z):row[idx];
    return axis(reflected(i-1),row[i],row[i+1],reflected(i+2),u-i);
  }
  const axles=[-1.215,1.238],axleY=.354,mouth=.422;
  function raw(u,h){
    // Positive u goes from rear centre around the right flank then to the nose.
    // The reflected interval supplies continuous tangents across both centres.
    let side=1;
    if(u<0){u=-u;side=-1;}else if(u>END){u=END*2-u;side=-1;}
    u=clamp(u,0,END);h=clamp(h,0,TOP);
    const j=Math.min(TOP-1,Math.floor(h));
    const p=axis(ringPoint(j-1,u),ringPoint(j,u),ringPoint(j+1,u),ringPoint(j+2,u),h-j);
    const dz=Math.min(...axles.map(z=>Math.abs(z-p.z)));
    if(h<9 && p.x>.68 && dz<.65){
      // Sculpt the entire flank into the wheel arch, including its crown,
      // instead of attaching a semicircle to a vertical door skin.
      const shoulder=(1-smooth((dz-.32)/.30))*(1-smooth((h-6.1)/2.7));
      p.x+=.043*shoulder;
      const clear=dz<mouth?axleY+Math.sqrt(mouth*mouth-dz*dz):
        mix(axleY,.235,smooth((dz-mouth)/.043));
      // Graduating by the original height keeps each successive belt above
      // its neighbour, even where clearance is highest at the axle centre.
      p.y+=Math.max(0,clear-.235)*clamp((.937-p.y)/(.937-.235),0,1);
    }
    if(h<5.5&&u>11.05)
      p.z-=.115*smooth((u-11.05)/.83)*smooth((h-1.15)/1.06)*(1-smooth((h-4.05)/1.23));
    if(h>6.35&&h<9.19&&u>10.4){
      const hood=smooth((h-6.35)/.84)*(1-smooth((h-8.54)/.65))*smooth((u-10.4)/1.04);
      p.y+=hood*.026*(1-smooth((p.x-.35)/.18));
    }
    if(u<3.55&&h>5.38&&h<8.21)
      p.z+=.048*(1-smooth((u-1.45)/2.10))*smooth((h-5.38)/.97)*(1-smooth((h-7.45)/.76));
    if(u<1.18&&h>1.50&&h<4.80){
      const pocket=(1-smooth((u-.59)/.59))*smooth((h-1.50)/.60)*(1-smooth((h-4.26)/.54));
      p.z=mix(p.z,-1.988+.007*(p.x/.4)**2,pocket);
    }
    p.x*=side;return p;
  }
  function sample(u,h,lift=0){
    const p=raw(u,h),du=raw(u+.009,h).sub(raw(u-.009,h));
    const dh=raw(u,Math.min(TOP,h+.013)).sub(raw(u,Math.max(0,h-.013)));
    const n=dh.cross(du).normalize();
    return {p:p.addScaledVector(n,lift),n};
  }
  function triangle(a,b,c,mat){
    const face=b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p));
    if(face.lengthSq()<1e-14)return;
    const ordered=face.dot(a.n.clone().add(b.n).add(c.n))<0?[a,c,b]:[a,b,c];
    const col=swatches[mat],[,metal,rough]=palette[mat],channel=mat===0?0:mat===10?2/3:mat===11?1:1/3;
    for(const v of ordered){
      positions.push(v.p.x,v.p.y,v.p.z);normals.push(v.n.x,v.n.y,v.n.z);
      colors.push(col.r,col.g,col.b);coefficients.push(rough,metal,channel);
    }
  }
  function grid(nx,ny,point,mat){
    let last;
    for(let j=0;j<=ny;j++){
      const row=[];
      for(let i=0;i<=nx;i++)row.push(point(i/nx,j/ny));
      if(last)for(let i=0;i<nx;i++){
        triangle(last[i],row[i],row[i+1],mat);triangle(last[i],row[i+1],last[i+1],mat);
      }
      last=row;
    }
  }
  // Small additions also carry smooth normals unless they represent a real
  // stamped edge. These derivatives follow the panel instead of faceting it.
  function shaped(nx,ny,fn,mat,out){
    grid(nx,ny,(s,t)=>{
      const p=fn(s,t),ds=fn(Math.min(1,s+.004),t).sub(fn(Math.max(0,s-.004),t));
      const dt=fn(s,Math.min(1,t+.004)).sub(fn(s,Math.max(0,t-.004)));
      const n=dt.cross(ds).normalize();
      if(n.dot(out)<0)n.negate();
      return {p,n};
    },mat);
  }
  // Rounded quadrilaterals in (circumference,height) coordinates. Main
  // windows have a moulded gasket with a separate inset reflecting pane.
  function panelUV(corners,s,t,inset=0,radius=.06){
    const [bl,br,tr,tl]=corners;
    t=mix(inset,1-inset,t);
    const dist=Math.min(t-inset,1-inset-t);
    const cut=dist<radius?radius-Math.sqrt(Math.max(0,radius*radius-(radius-dist)**2)):0;
    s=mix(inset+cut,1-inset-cut,s);
    return [mix(mix(bl[0],br[0],s),mix(tl[0],tr[0],s),t),mix(mix(bl[1],br[1],s),mix(tl[1],tr[1],s),t)];
  }
  function panel(corners,mat,lift=.006,inset=0,radius=.06,nx=16,ny=8){
    grid(nx,ny,(s,t)=>sample(...panelUV(corners,s,t,inset,radius),lift),mat);
  }
  const edgeUV=[[0,0],[1,0],[1,.015],[1,.035],[1,.065],[1,.5],[1,.935],[1,.965],[1,.985],[1,1],
    [0,1],[0,.985],[0,.965],[0,.935],[0,.5],[0,.065],[0,.035],[0,.015]];
  const paneShapes=[
    [[-2.76,9.35],[2.76,9.35],[2.49,12.84],[-2.49,12.84]],
    [[10.45,9.39],[17.55,9.39],[17.28,12.88],[10.72,12.88]],
    [[3.92,9.83],[6.77,9.26],[6.83,12.80],[4.70,12.03]],
    [[6.88,9.24],[9.97,9.27],[9.65,12.02],[6.96,12.80]]
  ];
  function glazing(corners){
    // Build only the perimeter gasket. The area behind the glazing is open.
    for(let i=0;i<edgeUV.length;i++){
      const a=edgeUV[i],b=edgeUV[(i+1)%edgeUV.length];
      grid(Math.max(1,Math.ceil(12*Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])))),2,
        (s,t)=>sample(...panelUV(corners,mix(a[0],b[0],s),mix(a[1],b[1],s),t*.025,.065),.005+.006*t),14);
    }
    panel(corners,3,.009,.024,.065,24,14);
  }
  // Clip the shell in its own parameter space, so the body and window trim
  // meet exactly around the A/B/C pillars. Glass remains a separate surface.
  const holes=paneShapes.map(shape=>{
    const outline=edgeUV.map(([s,t])=>panelUV(shape,s,t,.012,.065));
    const bounds=outline.reduce((b,[u,h])=>[Math.min(b[0],u),Math.max(b[1],u),Math.min(b[2],h),Math.max(b[3],h)],
      [Infinity,-Infinity,Infinity,-Infinity]);
    return {outline,bounds};
  });
  function cutPolygon(poly,outline){
    const kept=[];
    for(let i=0;i<outline.length&&poly.length;i++){
      const a=outline[i],b=outline[(i+1)%outline.length],inner=[],outer=[];
      const dist=q=>(b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0]);
      for(let j=0;j<poly.length;j++){
        const p=poly[j],q=poly[(j+1)%poly.length],dp=dist(p),dq=dist(q);
        (dp>=0?inner:outer).push(p);
        if((dp>=0)!==(dq>=0)){
          const t=dp/(dp-dq),cross=[mix(p[0],q[0],t),mix(p[1],q[1],t)];
          inner.push(cross);outer.push(cross);
        }
      }
      if(outer.length>2)kept.push(outer);
      poly=inner;
    }
    return kept;
  }
  const nu=84,nv=45,roof=[];
  for(const side of [-1,1]){
    // Reuse the differentiated normals of the ordinary grid vertices.
    const vertices=new Map();
    const at=([u,h])=>{
      const key=u+','+h;
      if(!vertices.has(key))vertices.set(key,sample(u*side,h));
      return vertices.get(key);
    };
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
      const u0=END*i/nu,u1=END*(i+1)/nu,h0=TOP*j/nv,h1=TOP*(j+1)/nv;
      let polygons=[[[u0,h0],[u1,h0],[u1,h1],[u0,h1]]];
      for(const {bounds:[l,r,d,t],outline} of holes)
        if(u0<r&&u1>l&&h0<t&&h1>d)polygons=polygons.flatMap(p=>cutPolygon(p,outline));
      for(const polygon of polygons){
        const vs=polygon.map(at);
        for(let k=1;k<vs.length-1;k++){
          triangle(vs[0],vs[k],vs[k+1],0);
          if(h0>=13)roof.push([vs[0].p,vs[k].p,vs[k+1].p]);
        }
      }
    }
  }
  function band(path,mat,lift=.011){
    for(let i=0;i<path.length-1;i++){
      const [a,b]=[path[i],path[i+1]];
      grid(Math.max(2,Math.ceil(Math.abs(b[0]-a[0])*5)),2,(s,t)=>{
        const u=mix(a[0],b[0],s),h=mix(a[1],b[1],s),w=mix(a[2],b[2],s);
        return sample(u,h+(t*2-1)*w,lift);
      },mat);
    }
  }
  function seam(path,mat=1,radius=.0031,lift=.004){
    for(let j=0;j<path.length-1;j++){
      const a=path[j],b=path[j+1];
      const frames=Array.from({length:7},(_,i)=>{
        const s=i/6,u=mix(a[0],b[0],s),h=mix(a[1],b[1],s);
        return sample(u,h,lift);
      });
      for(let k=0;k<6;k++){
        const A=frames[k],B=frames[k+1];
        const axis=B.p.clone().sub(A.p).normalize();
        const strip=(v,sign)=>({p:v.p.clone().addScaledVector(axis.clone().cross(v.n).normalize(),sign*radius),n:v.n});
        const al=strip(A,-1),ar=strip(A,1),bl=strip(B,-1),br=strip(B,1);
        triangle(al,bl,br,mat);triangle(al,br,ar,mat);
      }
    }
  }
  glazing(paneShapes[0]);glazing(paneShapes[1]);
  for(const h of [10.0,10.33,10.66,10.99,11.32,11.65,11.98])
    band([[-2.45,h,.009],[0,h-.055,.009],[2.45,h,.009]],1,.012);
  seam([[-1.66,9.74],[-.72,9.66],[.22,9.55]],14,.015,.017);
  seam([[-.13,9.47],[.20,9.55],[.28,9.68]],2,.016,.021);
  for(const side of [-1,1]){
    const uv=pts=>pts.map(([u,h])=>[u*side,h]);
    const stripe=(pts,mat,lift)=>band(pts.map(([u,h,w])=>[u*side,h,w]),mat,lift);
    glazing(uv(paneShapes[2]));glazing(uv(paneShapes[3]));
    // Door gaps and continuous lower rocker swage, swept up ahead of the wheel.
    seam(uv([[6.82,9.37],[6.78,7.3],[6.71,4.4],[6.58,2.0],[6.43,1.61],
      [5.88,1.62],[5.64,2.08],[5.32,4.36],[4.85,6.34],[4.38,7.72],[3.93,9.76]]));
    seam(uv([[9.88,9.26],[9.15,7.16],[8.65,6.0],[8.37,3.98],[8.11,1.98],
      [7.87,1.53],[6.43,1.61]]));
    stripe([[5.70,2.20,.035],[6.20,1.55,.12],[7.82,1.51,.17],[8.52,2.39,.035]],2);
    stripe([[4.59,7.39,.015],[5.13,7.42,.13],[5.56,6.77,.46],[6.15,3.66,.69],
      [6.73,2.66,.45],[7.38,2.02,.21],[7.85,1.78,.015]],8);
    // Recessed handles and a small opaque rear-quarter panel wrapped into the pillar.
    stripe([[5.70,7.82,.035],[5.86,7.88,.112],[6.02,7.92,.056]],14);
    stripe([[6.98,7.78,.028],[7.13,7.84,.099],[7.29,7.89,.038]],14);
    // Windscreen wipers and the stamped hood power creases.
    seam(uv([[13.92,9.61],[13.26,9.62],[12.35,9.78],[11.58,9.91]]),14,.010,.015);
    seam(uv([[10.31,9.34],[10.56,8.24],[10.89,7.50],[11.08,6.92],[11.19,6.66]]),1,.008);
    // Four independent, flush extraction slots. The bodywork between them
    // remains painted, so grazing reflections never read as a raised solid panel.
    for(let i=0;i<4;i++){
      const h=7.48+i*.198;
      panel(uv([[12.07+i*.047,h-.021],[12.85,h-.037],[12.80,h+.035],[12.14+i*.047,h+.046]]),
        7,.0018,0,.08,9,2);
    }
    // C-shaped lens modules wrap around the corner into the rear quarter;
    // opaque gaps divide the brake, direction and reverse lamps.
    stripe([[.95,5.20,.035],[1.38,5.18,.36],[2.01,5.15,.85],[2.72,5.25,1.10],
      [3.24,5.32,1.07],[3.79,5.64,.72],[4.26,5.99,.035]],14,.013);
    stripe([[1.03,5.21,.016],[1.44,5.18,.28],[2.07,5.16,.72],[2.74,5.23,.91],
      [3.24,5.33,.88],[3.76,5.63,.56],[4.16,6.00,.023]],rearLens,.026);
    stripe([[1.13,5.20,.029],[1.63,5.48,.11],[2.46,5.77,.15],[3.10,5.96,.17],[4.12,6.02,.037]],11,.034);
    stripe([[1.89,4.91,.030],[2.46,4.67,.072],[3.02,4.61,.115],[3.43,4.93,.135],[3.85,5.74,.042]],11,.036);
    for(let i=0;i<4;i++)stripe([[2.18+i*.19,5.07+i*.018,.038],[2.27+i*.19,5.28+i*.04,.045]],reflector,.038);
    stripe([[9.99,6.27,.074],[10.43,5.58,.60],[10.95,5.25,.98],[11.59,5.22,1.03],
      [12.23,5.27,.80],[12.85,5.54,.10]],14,.015);
    stripe([[10.09,6.18,.065],[10.55,5.52,.49],[11.01,5.25,.80],[11.56,5.21,.87],
      [12.24,5.27,.64],[12.75,5.53,.079]],smokedLens,.030);
    stripe([[10.10,6.31,.049],[10.78,5.99,.12],[11.51,5.96,.154],[12.06,5.87,.13],[12.68,5.61,.046]],10,.043);
  }
  // Tailgate number pocket and bumper. The valance is shaped into the lower
  // surface and turns upwards at both corners. Exhausts have true hollow mouths.
  band([[-1.0,4.89,.018],[-.35,4.95,.036],[.35,4.95,.036],[1.0,4.89,.018]],2,.009);
  band([[-.114,5.04,.051],[0,5.10,.086],[.114,5.04,.051]],4,.015);
  for(const side of [-1,1]){
    seam([[side*2.87,9.24],[side*3.03,8.43],[side*2.95,7.14],[side*2.62,6.0],
      [side*2.54,4.65],[side*2.25,3.7],[side*1.95,3.48],[0,3.46]],2,.006);
    band([[0,1.37,.64],[side*1.2,1.38,.65],[side*2.22,1.50,.58],
      [side*3.15,1.89,.66],[side*3.85,2.18,.48],[side*4.22,2.45,.025]],7,.009);
    band([[side*2.09,2.70,.019],[side*2.72,2.77,.085],[side*3.19,3.04,.059],[side*3.34,3.20,.018]],11,.013);
  }
  panel([[11.55,1.59],[16.45,1.59],[16.95,4.79],[11.05,4.79]],7,.007,0,.11,32,12);
  // Raised perforated radiator mesh follows the recess. Each honeycomb wall
  // has a metallic leading bevel and a dark depth, visible from either flank.
  function web(a,b,width,mat){
    const A=sample(...a,.024),B=sample(...b,.024);
    const across=B.p.clone().sub(A.p).normalize().cross(A.n).normalize();
    const v=(pt,side)=>({p:pt.p.clone().addScaledVector(across,side*width)
      .addScaledVector(pt.n,side===0?.002:0),n:pt.n.clone().addScaledVector(across,side*.4).normalize()});
    for(const [x,y,m] of [[-1,0,mat],[0,1,2]]){
      const ax=v(A,x),ay=v(A,y),bx=v(B,x),by=v(B,y);
      triangle(ax,bx,by,m);triangle(ax,by,ay,m);
    }
  }
  const cell=.169,rise=.248;
  for(let j=0;j<6;j++)for(let i=0;i<27;i++){
    const u=11.72+cell*(i+(j%2)*.5),h=1.98+j*1.50*rise;
    if(u>16.26||Math.abs(u-END)>2.13+.13*j/5)continue;
    const hex=[[u,h+rise],[u+cell*.5,h+rise*.5],[u+cell*.5,h-rise*.5],
      [u,h-rise],[u-cell*.5,h-rise*.5],[u-cell*.5,h+rise*.5]];
    for(const edge of [0,1,2])web(hex[edge],hex[edge+1],.003,5);
    if(i===0||j===0)for(const edge of [3,4,5])web(hex[edge],hex[(edge+1)%6],.003,5);
  }
  for(const side of [-1,1]){
    band([[side*10.24,2.72,.02],[side*10.63,2.89,.58],[side*11.03,2.98,.88],[side*11.29,3.02,.12]],14,.013);
    for(const h of [2.57,2.90,3.23])
      band([[side*10.58,h+.13,.023],[side*10.79,h+.071,.047],[side*11.05,h,.036]],5,.023);
    band([[side*2.18,1.11,.036],[side*2.77,1.19,.066],[side*3.45,1.60,.067],[side*3.82,1.86,.020]],5,.016);
  }
  // Longitudinal diffuser blades and a chassis tray. The shorter inner blades
  // run forward under the bumper, not across it like imitation exhaust tips.
  for(const x of [-.39,-.145,.145,.39]){
    const back=-2.027-.018*(1-Math.abs(x)/.4);
    for(const face of [-1,1]){
      shaped(8,3,(s,t)=>v3(x+face*.0105,.258-.073*t*(1-.75*s)+.035*s,
        back+.30*s+.017*t),2,v3(face,0,0));
    }
    shaped(1,3,(s,t)=>v3(x+(s-.5)*.021,.258-.073*t,back+.017*t),5,v3(0,0,-1));
  }
  shaped(16,5,(s,t)=>v3((s-.5)*1.26,.249+.012*t+.010*Math.abs(s-.5),
    -1.968+.316*t+.052*Math.abs(s-.5)),7,v3(0,-1,0));

  function ellipsoid(center,r,mat){
    grid(18,10,(s,t)=>{
      const a=s*Math.PI*2,b=(t-.5)*Math.PI,n=v3(Math.cos(a)*Math.cos(b),Math.sin(b),Math.sin(a)*Math.cos(b));
      return {p:v3(center.x+n.x*r[0],center.y+n.y*r[1],center.z+n.z*r[2]),
        n:v3(n.x/r[0],n.y/r[1],n.z/r[2]).normalize()};
    },mat);
  }
  function projector(side,u,h,radius){
    // The complete projector conforms to the swept cover of the lamp. A flat
    // cylinder on this compound corner would stick through its outer edge.
    const w=radius*(u>11.6?3.15:3.7),height=radius*8.0;
    const profile=[[1.04,.034,14],[1.02,.038,reflector],[.71,.041,5],
      [.64,.037,14],[.41,.038,10],[.01,.042,10]];
    for(let i=1;i<profile.length;i++){
      const [r0,z0]=profile[i-1],[r1,z1,mat]=profile[i];
      grid(20,1,(s,t)=>{
        const a=s*Math.PI*2,r=mix(r0,r1,t);
        return sample(side*(u+Math.cos(a)*r*w),h+Math.sin(a)*r*height,mix(z0,z1,t));
      },mat);
    }
  }
  for(const side of [-1,1]){
    projector(side,11.37,5.04,.047);projector(side,11.88,5.02,.040);
    // Mirror arm follows a short upward rake; the housing has a silver face.
    const mirror=sample(side*9.18,10.00).p;
    ellipsoid(mirror.clone().add(v3(side*.043,.020,-.024)),[.09,.028,.042],2);
    const housing=mirror.clone().add(v3(side*.119,.054,-.040));
    ellipsoid(housing,[.107,.057,.113],0);
    ellipsoid(housing.clone().add(v3(0,-.002,-.083)),[.084,.041,.038],5);
    // The fender lip is built on the actual cut edge; its rolled top shades
    // smoothly into the body and its inside turns back over the tyre tread.
    for(const axle of axles){
      function boundary(z){
        let lo=3.7,hi=10.5;
        for(let i=0;i<18;i++){const mid=(lo+hi)/2;if(raw(mid,0).z<z)lo=mid;else hi=mid;}
        return raw(side*(lo+hi)/2,0);
      }
      const arch=[];
      for(let i=0;i<=48;i++){
        const a=(i/48)*Math.PI,z=axle+Math.cos(a)*mouth,p=boundary(z);
        const dr=v3(0,Math.sin(a),Math.cos(a));
        arch.push([p.clone().add(v3(-side*.025,0,0)).addScaledVector(dr,-.010),
          p.clone().add(v3(side*.007,0,0)),p.clone().add(v3(side*.015,0,0)).addScaledVector(dr,.018),
          p.clone().add(v3(side*.006,0,0)).addScaledVector(dr,.043),p.clone().add(v3(-side*.012,0,0)).addScaledVector(dr,.067)]);
      }
      for(let band=0;band<4;band++)for(let i=0;i<48;i++){
        const vertex=(idx,k)=>{
          const dr=v3(0,Math.sin(idx*Math.PI/48),Math.cos(idx*Math.PI/48));
          const n=v3(side*[.12,.75,1,.94,.65][k],0,0).addScaledVector(dr,[-.99,-.64,.06,.36,.76][k]).normalize();
          return {p:arch[idx][k],n};
        };
        const a=vertex(i,band),b=vertex(i+1,band),c=vertex(i+1,band+1),d=vertex(i,band+1),mat=band<2?7:0;
        triangle(a,b,c,mat);triangle(a,c,d,mat);
      }
      const mud=v3(side*.902,.262,axle-.428);
      shaped(4,6,(s,t)=>mud.clone().add(v3(side*(s-.5)*.22,-t*.148,-t*.048+.008*Math.sin(s*Math.PI))),7,v3(0,0,-1));
      // Fixed four-piston caliper on the trailing side of the disc. The rim
      // and rotor can spin freely around it without carrying the caliper along.
      const shoe=(s,t,x)=>{
        const a=mix(-.52,.60,s),arc=Math.sin(Math.PI*s),r=mix(.169-.008*arc,.198+.025*arc,t);
        return v3(side*x,axleY+r*Math.sin(a),axle-r*Math.cos(a));
      };
      shaped(14,4,(s,t)=>shoe(s,t,.962+.007*Math.sin(t*Math.PI)),caliper,v3(side,0,0));
      for(const t of [0,1])shaped(14,3,(s,w)=>shoe(s,t,mix(.923,.962,w)),caliper,v3(0,0,t?-1:1));
      for(const s of [0,1])shaped(4,3,(t,w)=>shoe(s,t,mix(.923,.962,w)),2,v3(0,s?1:-1,0));
      for(const s of [.25,.69])
        ellipsoid(shoe(s,.49,.971),[.0038,.009,.009],4);
    }
    const ex=v3(side*.573,.326,-2.018);
    for(const [outer,inner,z1,z2,mat] of [[1,1.06,.068,0,5],[1.06,.81,0,-.005,12],[.81,.75,-.005,.066,14]]){
      shaped(26,2,(s,t)=>{
        const a=s*Math.PI*2,r=mix(outer,inner,t);
        return ex.clone().add(v3(Math.cos(a)*r*.085,Math.sin(a)*r*.045,mix(z1,z2,t)));
      },mat,v3(0,0,-1));
    }
  }
  // Fit the entire inlet perimeter to the roof rather than mounting it on a
  // horizontal plane. Its hollow mouth intersects the actual crowned roof.
  function roofY(x,z){
    for(const [a,b,c] of roof){
      const dx=b.x-a.x,dz=b.z-a.z,ex=c.x-a.x,ez=c.z-a.z,det=dx*ez-dz*ex;
      if(Math.abs(det)<1e-9)continue;
      const s=((x-a.x)*ez-(z-a.z)*ex)/det,t=(dx*(z-a.z)-dz*(x-a.x))/det;
      if(s>=-.00001&&t>=-.00001&&s+t<=1.00001)return a.y+s*(b.y-a.y)+t*(c.y-a.y);
    }
    return 1.45;
  }
  shaped(24,16,(s,t)=>{
    const x=(s*2-1)*.231,z=mix(-.755,-.304,t),bulge=Math.pow(Math.sin(s*Math.PI),.65);
    return v3(x,roofY(x,z)-.004+bulge*.055*smooth(t),z);
  },0,v3(0,1,0));
  shaped(22,3,(s,t)=>{
    const x=(s*2-1)*.224,b=Math.pow(Math.sin(s*Math.PI),.65),z=-.305-.018*(1-t);
    return v3(x,roofY(x,z)-.006+b*.055*t,z);
  },7,v3(0,0,1));
  const g=new T.BufferGeometry();g.name='RallyChassis';
  for(const [name,data] of [['position',positions],['normal',normals],['color',colors],['gtSurface',coefficients]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,3));
  g.computeBoundingSphere();return g;
}

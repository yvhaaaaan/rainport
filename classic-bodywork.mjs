// Front-engined, two-door touring coupe. Coordinates are metres in chassis
// space. The rear deck, lenses and exhausts use these same installation points.
const rearFace=x=>-2.142+.108*(Math.abs(x)/.817)**3;
const noseFace=x=>2.172-.115*(Math.abs(x)/.794)**3;
export const classicFixture={
  front:1.295,rear:-1.245,track:.751,axle:.327,radius:.327,
  wing:[0,.805,-1.81],wingScale:[.79,.45,.76],
  engine:[0,.343,1.19],engineScale:[.92,.90,.91],
  plate:[0,.529,-2.158],lamp:[.54,.657,rearFace(.54)-.024],
  exhaust:[.475,.216,rearFace(.475)-.057],
  lights:[.33,.45,.61,.727].map(x=>[x,.655,rearFace(x)-.026]),
  cabinScale:[.93,1.04,.95],cabinOffset:[0,.012,-.10]
};

const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
const span=(a,b,n)=>Array.from({length:n+1},(_,i)=>lerp(a,b,i/n));
const loop=(n,fn)=>span(0,2*Math.PI,n).map(fn);
// Longitudinal tooling stations: half width, shoulder height and deck crown.
const stations=[
  [-2.142,.817,.735,.755],[-2.015,.843,.759,.780],[-1.82,.850,.781,.809],
  [-1.52,.850,.793,.818],[-1.23,.856,.797,.821],[-.90,.847,.790,.818],
  [-.47,.834,.779,.810],[.05,.822,.764,.795],[.61,.831,.755,.790],
  [.94,.847,.751,.785],[1.28,.852,.744,.768],[1.60,.850,.730,.741],
  [1.89,.833,.706,.718],[2.075,.812,.684,.694],[2.172,.794,.672,.681]
];
function station(z,k){
  let j=0;while(j<stations.length-2&&stations[j+1][0]<z)j++;
  const a=stations[j],b=stations[j+1],prev=stations[Math.max(0,j-1)],next=stations[Math.min(stations.length-1,j+2)];
  const width=b[0]-a[0],t=(z-a[0])/width,ma=(b[k]-prev[k])/(b[0]-prev[0]),mb=(next[k]-a[k])/(next[0]-a[0]);
  return lerp(a[k],b[k],smooth(t))+width*t*(1-t)*(ma*(1-t)-mb*t);
}
function bodyZ(x,z){
  return z+(rearFace(x)+2.142)*smooth((-1.72-z)/.422)+(noseFace(x)-2.172)*smooth((z-1.75)/.422);
}
function deck(x,z){
  const w=station(z,1),t=Math.abs(x)/w;
  const crown=lerp(station(z,3),station(z,2),t*t*(.4+.6*t*t));
  const hood=smooth((z-.80)/.27)*smooth((2.13-z)/.28);
  return [x,crown+hood*.019*(1-smooth((Math.abs(x)-.29)/.12)),bodyZ(x,z)];
}

export function classicChassis(T,surfaces){
  const pts=[],colors=[],props=[],indices=[];
  const finish=(hex,metal,rough,code=1/3)=>[new T.Color(hex),rough,metal,code];
  const catalog=surfaces.map(([c,m,r],i)=>finish(c,m,r,i===0?0:i===10?2/3:i===11?1:1/3));
  const [paint,glass,light,red]=[catalog[0],catalog[3],catalog[10],catalog[11]];
  const chrome=finish(0xb1b6b3,.87,.26),nickel=finish(0x727977,.76,.35),rubber=finish(0x202324,.04,.70),
    recess=finish(0x161c1c,.15,.57),bronze=finish(0x96836c,.74,.40),
    reflector=finish(0xb4bcb7,.81,.21),optic=finish(0x76878a,.53,.17),flute=finish(0xd4d9cf,.53,.20),
    shadedReflector=finish(0x46545a,.78,.23),bulbShield=finish(0x515451,.70,.32),
    lensRed=finish(0x7e2526,.22,.24),lensAmber=finish(0xb16c2d,.24,.24),reverse=finish(0xc4c7b1,.45,.23),
    caliper=finish(0x5a5852,.57,.54);
  function vertex(p,m){
    const i=pts.length/3,[c,r,metal,code]=m;
    pts.push(...p);colors.push(c.r,c.g,c.b);props.push(r,metal,code);return i;
  }
  function grid(rows,m){
    const ix=rows.map(row=>row.map(p=>vertex(p,m)));
    for(let i=1;i<ix.length;i++)for(let j=1;j<ix[i].length;j++){
      const a=ix[i-1][j-1],b=ix[i-1][j],c=ix[i][j],d=ix[i][j-1];
      indices.push(a,b,c,a,c,d);
    }
  }
  function cap(ring,m){
    const points=ring.slice(0,-1),origin=[0,0,0];
    for(const p of points)for(let i=0;i<3;i++)origin[i]+=p[i]/points.length;
    const center=vertex(origin,m),edge=points.map(p=>vertex(p,m));
    for(let i=0;i<edge.length;i++)indices.push(center,edge[i],edge[(i+1)%edge.length]);
  }
  function bead(path,r,m,n=6){
    // Orient each circular section perpendicular to the local path.
    const rings=path.map((p,i)=>{
      const d=new T.Vector3(...path[Math.min(i+1,path.length-1)]).sub(new T.Vector3(...path[Math.max(0,i-1)])).normalize();
      const reference=Math.abs(d.y)>.85?new T.Vector3(1,0,0):new T.Vector3(0,1,0);
      const a=new T.Vector3().crossVectors(d,reference).normalize(),b=new T.Vector3().crossVectors(d,a);
      return loop(n,t=>[p[0]+r*(a.x*Math.cos(t)+b.x*Math.sin(t)),p[1]+r*(a.y*Math.cos(t)+b.y*Math.sin(t)),p[2]+r*(a.z*Math.cos(t)+b.z*Math.sin(t))]);
    });
    grid(rings,m);
  }
  const back=-2.142,nose=2.172,axles=[classicFixture.rear,classicFixture.front],wheelY=.327,arch=.369;
  const low=z=>.180+.042*smooth((Math.abs(z)-1.79)/.35);
  function flank(z,v,side=1){
    const w=station(z,1),h=station(z,2),dz=Math.min(...axles.map(a=>Math.abs(z-a)));
    let edge=low(z);
    if(dz<arch)edge=wheelY+Math.sqrt(arch*arch-dz*dz);
    else if(dz<arch+.042)edge=lerp(wheelY,edge,smooth((dz-arch)/.042));
    const bulge=.067*Math.exp(-((dz/.535)**4));
    const offsets=[-.034,-.012,.005,.011,.014,.008,-.009,-.014,-.007,.008,.013,0];
    const levels=[0,.045,.10,.24,.41,.57,.60,.625,.68,.80,.935,1];
    let k=0;while(k<levels.length-2&&levels[k+1]<v)k++;
    const t=(v-levels[k])/(levels[k+1]-levels[k]);
    const x=w+lerp(offsets[k],offsets[k+1],t)+bulge*(1-v)**1.5;
    return [side*x,lerp(edge,h,v),bodyZ(x,z)];
  }
  const levels=[0,.045,.10,.24,.41,.57,.60,.625,.68,.80,.935,1];
  const cuts=[...span(back,nose,80),...stations.map(row=>row[0]),-1.37,.79];
  for(const axle of axles){
    cuts.push(axle-arch-.042,axle+arch+.042);
    for(let i=0;i<=32;i++)cuts.push(axle+arch*Math.cos(i*Math.PI/32));
  }
  const zs=[...new Set(cuts)].sort((a,b)=>a-b);
  for(const s of [-1,1]){
    grid(zs.map(z=>levels.map(v=>flank(z,v,s))),paint);
    for(const axle of axles){
      const arc=span(0,Math.PI,40).map(t=>axle+arch*Math.cos(t));
      const lip=arc.map(z=>{const p=flank(z,0,s);return [[p[0]-s*.002,p[1]+.004,p[2]],[p[0]-s*.007,p[1]-.004,p[2]],[p[0]-s*.079,p[1]-.003,p[2]]]});
      grid(lip,rubber);
      // A shadowed inner arch prevents a view across to the opposite tire.
      grid(arc.map(z=>{const p=flank(z,0,s);return [[s*.65,p[1]+.042,p[2]],[s*.65,.21,p[2]]]}),recess);
      const z=flank(axle,0,s)[2]+(axle>0?-.151:.151),x=s*.801;
      const cal=loop(12,t=>[x,wheelY+.067*Math.cos(t),z+.039*Math.sin(t)]);
      cap(cal,caliper);grid([cal,cal.map(([xx,y,zz])=>[xx-s*.033,y,zz])],caliper);
    }
    // A pressed lower sill follows the actual straight section between arches.
    const sill=span(-.82,.86,16).map(z=>{const p=flank(z,.065,s);return [[p[0],p[1]+.010,p[2]],[p[0]+s*.013,p[1]+.001,p[2]],[p[0]+s*.011,p[1]-.026,p[2]],[p[0]-s*.038,p[1]-.038,p[2]]]});
    grid(sill,rubber);
    // The waist moulding is level when seen broadside; it stops at the wheel
    // openings instead of climbing the wheel arches with the lower sill.
    let moulding=[];
    for(const z of span(back+.04,nose-.04,148)){
      const lower=flank(z,0,s)[1],upper=station(z,2),y=.577+.038*smooth((1.73-z)/3.41);
      if(y<lower+.009){
        if(moulding.length>1)bead(moulding,.005,nickel);moulding=[];continue;
      }
      const p=flank(z,(y-lower)/(upper-lower),s);p[0]+=s*.005;moulding.push(p);
    }
    if(moulding.length>1)bead(moulding,.005,nickel);
  }
  // The front and rear decks stop at the glasshouse; there is no painted
  // sheet under the windows. The outer decks continue as the door shoulders.
  for(const [start,end] of [[back,-1.37],[.79,nose]]){
    const zz=zs.filter(z=>z>=start&&z<=end);
    grid(zz.map(z=>span(-1,1,24).map(q=>deck(q*station(z,1),z))),paint);
  }
  function windowSide(s,u,v){
    const zb=lerp(-1.37,.79,u),zt=lerp(-.842,.195,u),t=(u-.51)*2;
    const xb=.763-.025*t*t,xt=.628-.031*t*t;
    const yb=deck(xb,zb)[1],yt=1.303-.033*t*t;
    return [s*(lerp(xb,xt,v)+.009*Math.sin(Math.PI*v)),lerp(yb,yt,v),lerp(zb,zt,v)];
  }
  for(const s of [-1,1]){
    const mid=zs.filter(z=>z>=-1.37&&z<=.79);
    grid(mid.map(z=>{const u=(z+1.37)/2.16,x=Math.abs(windowSide(s,u,0)[0]);return span(0,1,6).map(t=>deck(s*lerp(x,station(z,1),t),z))}),paint);
    const uBands=[0,.105,.118,.131,.392,.407,.424,.438,.948,.960,.973,1];
    const vBands=[0,.039,.052,.069,.920,.939,.954,1];
    for(let i=1;i<uBands.length;i++)for(let j=1;j<vBands.length;j++){
      const trim=i===2||i===10||j===2||j===6;
      const pillar=i===6||i===7;
      const m=i===1||i===11||j===1||j===7?paint:trim?chrome:
        pillar?nickel:i===3||i===5||i===9||j===3||j===5?rubber:glass;
      const uSteps=Math.ceil((uBands[i]-uBands[i-1])*18),vSteps=Math.ceil((vBands[j]-vBands[j-1])*7);
      grid(span(uBands[i-1],uBands[i],uSteps).map(u=>span(vBands[j-1],vBands[j],vSteps).map(v=>windowSide(s,u,v))),m);
    }
    // Rubber door aperture, chrome pull and recessed key barrel belong to
    // the long front door; the rear quarter has fixed glass and no handle.
    const door=[[-.49,.96],[-.49,.77],[-.52,.28],[-.47,.147],[-.34,.121],[.59,.121],[.73,.158],[.77,.38],[.73,.83],[.70,.964]];
    bead(door.map(([z,v])=>{const p=flank(z,v,s);p[0]+=s*.004;return p}),.0042,recess,5);
    const handle=span(-.393,-.187,8).map(z=>{const p=flank(z,.790,s);const k=(z+.393)/.206;return [p[0]+s*(.006+.024*Math.sin(Math.PI*k)),p[1]+.007*Math.sin(Math.PI*k),z]});
    bead(handle,.012,chrome,8);
    const lock=flank(-.354,.745,s);cap(loop(12,a=>[lock[0]+s*.008,lock[1]+.013*Math.cos(a),lock[2]+.013*Math.sin(a)]),nickel);
  }
  function endPane(front,q,v){
    const corner=windowSide(1,front?1:0,v),bow=1-q*q;
    return [q*corner[0],corner[1]+.022*bow,corner[2]+(front?1:-1)*lerp(.078,.052,v)*bow];
  }
  for(const front of [false,true]){
    const qs=[-1,-.966,-.95,-.934,-.458,0,.458,.934,.95,.966,1],vs=[0,.032,.049,.065,.934,.951,.968,1];
    for(let i=1;i<qs.length;i++)for(let j=1;j<vs.length;j++){
      const a=Math.abs((qs[i]+qs[i-1])/2),b=(vs[j]+vs[j-1])/2;
      const m=a>.966||b<.032||b>.968?paint:a>.950||b<.049||b>.951?chrome:a>.934||b<.065||b>.934?rubber:glass;
      const qSteps=Math.ceil((qs[i]-qs[i-1])*9),vSteps=Math.ceil((vs[j]-vs[j-1])*7);
      grid(span(qs[i-1],qs[i],qSteps).map(q=>span(vs[j-1],vs[j],vSteps).map(v=>endPane(front,q,v))),m);
    }
  }
  grid(span(0,1,24).map(u=>span(-1,1,24).map(q=>{
    const p=windowSide(1,u,1),c=1-q*q;
    return [p[0]*q,p[1]+c*(.022+.013*Math.sin(Math.PI*u)),p[2]+c*lerp(-.052,.052,u)];
  })),paint);
  for(const s of [-1,1]){
    const gutter=span(0,1,26).map(u=>{const p=windowSide(s,u,1);return [p[0]+s*.006,p[1]+.002,p[2]]});
    bead(gutter,.009,chrome);
    // Slim stalk and a period bullet mirror with a separate silvered face.
    const foot=windowSide(s,.872,.012);
    bead([foot,[s*.864,.855,.575],[s*.902,.887,.553]],.013,nickel,8);
    const bowl=(z,r)=>loop(20,a=>[s*(.914+r*Math.cos(a)),.896+r*.71*Math.sin(a),z]);
    grid([bowl(.649,.012),bowl(.632,.048),bowl(.589,.076),bowl(.542,.083),bowl(.531,.078)],chrome);
    cap(bowl(.530,.071),optic);
  }
  for(const q of [-.44,.35]){
    const at=(x,v,lift)=>{const p=endPane(true,x,v);p[1]+=lift;p[2]+=.004;return p};
    bead([at(q,.074,.004),at(q-.05,.183,.005),at(q+.115,.24,.004)],.006,recess);
    bead([at(q-.15,.232,.004),at(q+.20,.239,.004),at(q+.37,.229,.004)],.011,rubber);
  }

  // The vertical front and tail fascias wrap with the ends of the pressed
  // shell. Lenses sit in a recessed face below the hood/trunk hem.
  const frontP=(x,y,d=0)=>[x,y,noseFace(x)+d],rearP=(x,y,d=0)=>[x,y,rearFace(x)-d];
  for(const front of [false,true]){
    const z=front?nose:back,sgn=front?1:-1,P=front?frontP:rearP,w=station(z,1);
    const xx=span(-1,1,48).map(q=>q*w);
    const deckEnd=x=>deck(x,z)[1];
    function endSection(x){
      const h=deckEnd(x),offset=front?.029:.018;
      return [[.197,-.077],[.238,-.048],[.30,-.025],[.405,-.008],[.452,-.009],
        [.462,-offset],[h-.040,-offset],[h-.017,.001],[h-.007,.001],[h,0]];
    }
    grid(xx.map(x=>endSection(x).map(([y,d])=>P(x,y,d))),paint);
    const bump=front?.385:.367;
    grid(xx.map(x=>[P(x,bump-.051,.002),P(x,bump-.043,.046),P(x,bump-.023,.070),P(x,bump+.019,.074),P(x,bump+.040,.051),P(x,bump+.044,.010)]),chrome);
    grid(xx.map(x=>[P(x,bump-.017,.068),P(x,bump-.015,.077),P(x,bump+.003,.079),P(x,bump+.009,.074)]),rubber);
    for(const s of [-1,1]){
      const corner=w*s;
      const minimum=flank(z,0,s)[1],maximum=station(z,2);
      const levels=endSection(corner);
      // Roll the frontal panel into each wing. Its lower apron is narrower
      // than the fender, so their terminal vertices must be joined explicitly.
      grid(levels.map(([y,d])=>{
        const p=flank(z,Math.max(0,Math.min(1,(y-minimum)/(maximum-minimum))),s);
        return [P(corner,y,d),[p[0],y,p[2]]];
      }),paint);
      const sections=[[w,.074],[w+.020,.061],[w+.037,.032],[w+.047,-.015],[w+.050,-.073],[w+.046,-.124]];
      const bumperRows=sections.map(([width,depth],i)=>{
        const t=i/(sections.length-1),outer=s*width,shift=bodyZ(w,z)+sgn*depth;
        return [[outer-s*.014*t,bump-.043+.012*t,shift-sgn*.024*(1-t)],
          [outer,bump-.022+.006*t,shift],[outer,bump+.018,shift],
          [outer-s*(.015*t),bump+.040-.005*t,shift-sgn*.021*(1-t)]];
      });
      grid(bumperRows,chrome);grid([bumperRows.at(-1),bumperRows.at(-1).map(([x,y,zz])=>[x-s*.044,y,zz+sgn*.012])],rubber);
      grid(sections.map(([width,depth],i)=>{const q=i/(sections.length-1),x=s*(width+.003*q),zz=bodyZ(w,z)+sgn*(depth+.004*(1-q));return [[x,bump-.015,zz],[x,bump+.005,zz]]}),rubber);
      grid(span(.462,.518,3).map(a=>[
        P(a*s,bump-.066,.033),P(a*s,bump-.052,.082),P(a*s,bump+.036,.086),P(a*s,bump+.059,.067),P(a*s,bump+.059,.011)]),rubber);
    }
  }
  grid(span(-.786,.786,46).map(x=>[frontP(x,.466,-.011),frontP(x,.668,-.012)]),recess);
  // Seven slim floating radiator blades behind a single full-width nose.
  for(let i=0;i<7;i++){
    const y=.483+i*.026;
    grid(span(-.363,.363,20).map(x=>[frontP(x,y,-.007),frontP(x,y+.006,.009),frontP(x,y+.012,.010)]),nickel);
  }
  for(const s of [-1,1]){
    for(const [x,r] of [[.467,.083],[.674,.094]]){
      const lamp=(rad,d)=>loop(32,t=>frontP(s*x+rad*Math.cos(t),.568+rad*Math.sin(t),d));
      grid([lamp(r+.011,-.014),lamp(r+.009,.012),lamp(r,.028),lamp(r-.006,.031)],chrome);
      grid([lamp(r-.006,.031),lamp(r-.010,.030),lamp(r-.013,.023)],rubber);
      // A parabolic sealed-beam reflector behind slightly domed fluted glass.
      // Each angled sector catches the studio lighting differently at race distance.
      const bowl=(a,rho)=>frontP(s*x+rho*r*Math.cos(a),.568+rho*r*Math.sin(a),-.003+.042*rho*rho);
      for(let i=0;i<24;i++){
        const a=i*Math.PI/12,b=(i+1)*Math.PI/12,h=Math.sin((a+b)/2);
        const surface=h>.50?shadedReflector:h<-.50?flute:reflector;
        grid([.12,.37,.59,.79,.85].map(rho=>[bowl(a,rho),bowl((a+b)/2,rho),bowl(b,rho)]),surface);
      }
      grid([lamp(r*.20,.005),lamp(r*.21,.012),lamp(r*.145,.020)],nickel);
      cap(lamp(r*.145,.020),bulbShield);
      for(const t of [-.67,-.45,-.23,.20,.43,.65]){
        const dx=t*(r-.015),dy=Math.sqrt((r-.016)**2-dx*dx);
        bead(span(-.96,.96,5).map(u=>frontP(s*x+dx,.568+dy*u,.029+.011*(1-t*t)*(1-u*u))),.0019,optic,5);
      }
      const arc=span(Math.PI*.85,Math.PI*1.31,8);
      grid(arc.map(t=>[bowl(t,.77),bowl(t,.79)]),light);
    }
    const turn=span(.572,.718,8).map(x=>[frontP(s*x,.420,.009),frontP(s*x,.450,.009)]);
    grid(turn,lensAmber);
    for(const [lo,hi,mat] of [[.287,.369,reverse],[.376,.599,lensRed],[.606,.697,lensRed],[.704,.761,lensAmber]]){
      const step=span(lo,hi,8);
      grid(step.map(x=>[rearP(s*x,.595,.012),rearP(s*x,.606,.022),rearP(s*x,.704,.023),rearP(s*x,.714,.015)]),mat);
      for(let j=1;j<=4;j++)grid(step.map(x=>[rearP(s*x,.602+j*.021,.025),rearP(s*x,.606+j*.021,.024)]),mat===lensRed?red:mat);
    }
    const lensFrame=span(.277,.774,24);
    for(const y of [.585,.722])bead(lensFrame.map(x=>rearP(s*x,y,.019)),.008,nickel);
    for(const x of [.281,.771])bead([rearP(s*x,.587,.019),rearP(s*x,.720,.019)],.008,nickel);
    // The trunk lid has a visible return flange above the rear light panel.
    const trunkSeam=span(-2.07,-1.46,20).map(z=>{const p=deck(s*.663,z);p[1]+=.004;return p});
    bead(trunkSeam,.0035,recess,5);
    const hoodEdge=span(.897,2.088,26).map(z=>{const p=deck(s*(.578-.060*(z-.9)),z);p[1]+=.003;return p});
    bead(hoodEdge,.0038,recess,5);
    for(let i=0;i<7;i++){
      const z=.931+i*.026;
      const cowl=span(.12,.463,8).map(x=>{const p=deck(s*x,z);p[1]+=.004;return p});
      bead(cowl,.0045,recess,5);
    }
    const [ex,ey,ez]=classicFixture.exhaust;
    const pipe=(r,d)=>loop(24,a=>[s*ex+r*Math.cos(a),ey+.85*r*Math.sin(a),ez+d]);
    grid([pipe(.044,.135),pipe(.046,.011),pipe(.045,0),pipe(.036,-.002)],bronze);
    grid([pipe(.036,-.002),pipe(.032,.061)],recess);cap(pipe(.032,.061),recess);
  }
  // Hide the ground visible through empty engine/wheel bays at grazing angles.
  grid([[-.70,0,.70].map(x=>[x,.177,-1.95]),[-.70,0,.70].map(x=>[x,.162,1.96])],recess);
  const g=new T.BufferGeometry();g.name='ClassicChassis';
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('gtSurface',new T.Float32BufferAttribute(props,3));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
}

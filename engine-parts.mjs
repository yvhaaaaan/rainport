import {makePartBuilder} from './part-tooling.mjs';

// Local units are metres. The timing cover and crank pulley face -Z, the flywheel +Z.
const iron=[0x52575a,.64,.62],alloy=[0xa7aaa5,.38,.72],cast=[0x848b87,.52,.67];
const stainless=[0xbbc2be,.26,.82],bright=[0xd3d6cd,.20,.85],bronze=[0xa98050,.42,.69];
const rubber=[0x272b29,.76,.06],bore=[0x262a29,.86,.12],belt=[0x343733,.74,.07];
const steel=[0x525a5b,.35,.79],header=[0x967761,.44,.72],paper=[0xbc9a6a,.80,.02];
const enamel=[0x50655b,.37,.54],graphite=[0x485356,.49,.56],red=[0x944a3e,.40,.58];
const cylinders=[-.156,-.052,.052,.156],turn=Math.PI*2;
const identity=([x,y,z])=>[x,y,z];

// Share vertices around a turned or pressed surface. Polished castings need a continuous
// highlight around each lip, while the separately capped rims retain their sharp edges.
function skin(b,rings,m){
  const n=rings[0].length,g=new b.T.BufferGeometry(),verts=[],indices=[];
  for(const ring of rings)for(const p of ring)verts.push(...p);
  for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
    const a=(j-1)*n+i,d=j*n+i,an=(j-1)*n+(i+1)%n,dn=j*n+(i+1)%n;
    indices.push(a,d,dn,a,dn,an);
  }
  g.setAttribute('position',new b.T.Float32BufferAttribute(verts,3));g.setIndex(indices);
  g.computeVertexNormals();b.add(g,m);g.dispose();
}
function tube(b,points,r,m,sides=8,segments=(points.length-1)*2){
  const path=new b.T.CatmullRomCurve3(points.map(p=>new b.T.Vector3(...p)));
  const g=new b.T.TubeGeometry(path,segments,r,sides,false);
  b.add(g,m);g.dispose();
}
// A loft in local XY, suitable for sump pressings, castings, and rocker covers with
// real radiused shoulders. Each profile is [height, width, length, corner radius].
function pressing(b,profiles,m,point=identity,cx=0,cz=0){
  function corners([y,w,l,r]){
    const ring=[];
    for(let k=0;k<4;k++){
      const ax=k===0||k===3?1:-1,az=k<2?1:-1;
      for(let i=0;i<=3;i++){
        const a=(k+i/3)*Math.PI/2;
        ring.push(point([cx+ax*(w/2-r)+r*Math.cos(a),y,cz+az*(l/2-r)+r*Math.sin(a)]));
      }
    }
    return ring;
  }
  const rings=profiles.map(corners);b.face(rings[0],m);skin(b,rings,m);b.face([...rings.at(-1)].reverse(),m);
}
function axialRing(b,point,rows,m,sides=16,closeBottom=false){
  // [along axis, radius in first plane dimension, radius in second plane dimension].
  const ring=([height,rx,rz=rx])=>Array.from({length:sides},(_,i)=>{
    const a=turn*i/sides;return point([rx*Math.cos(a),height,rz*Math.sin(a)]);
  });
  const rings=rows.map(ring);if(closeBottom)b.face(rings[0],m);
  skin(b,rings,m);return rings.at(-1);
}
function bank(s){
  const c=.829,k=.559;
  return ([u,h,z])=>[s*(.139+u*c+h*k),.24-u*k+h*c,z+s*.006];
}
function bolt(b,p,q,r=.006,m=stainless){
  const axis=new b.T.Vector3().fromArray(q).sub(new b.T.Vector3().fromArray(p)).normalize();
  const u=new b.T.Vector3().crossVectors(axis,Math.abs(axis.y)<.8?new b.T.Vector3(0,1,0):new b.T.Vector3(0,0,1)).normalize();
  const v=new b.T.Vector3().crossVectors(axis,u),top=[],bottom=[];
  for(let i=0;i<6;i++){
    const a=i*turn/6,x=r*Math.cos(a),y=r*Math.sin(a),d=u.clone().multiplyScalar(x).addScaledVector(v,y);
    top.push([q[0]+d.x,q[1]+d.y,q[2]+d.z]);bottom.push([p[0]+d.x,p[1]+d.y,p[2]+d.z]);
  }
  b.face(top,m);for(let i=0;i<6;i++){const j=(i+1)%6;b.face([bottom[i],bottom[j],top[j],top[i]],m);}
}
function crankAccessories(b,racing){
  // Water pump, harmonic damper and alternator occupy the timing end, proud of the casting.
  pressing(b,[[.073,.218,.052,.018],[.098,.251,.065,.018],[.218,.215,.054,.014],[.246,.137,.044,.013]],cast,identity,0,-.221);
  const pulleys=[[0,.130,.049],[-.106,.204,.032],[.115,.216,.029],[.018,.221,.036]];
  for(const [x,y,r] of pulleys){
    b.rod([x,y,-.248],[x,y,-.274],r,iron,16);
    b.rod([x,y,-.272],[x,y,-.282],r*.98,steel,16);
    b.rod([x,y,-.282],[x,y,-.286],r*.51,cast,12);
    bolt(b,[x,y,-.287],[x,y,-.291],r*.20);
  }
  const loop=[[-.038,.095],[-.128,.180],[-.136,.210],[-.126,.228],[-.096,.236],
    [.010,.254],[.119,.246],[.141,.230],[.142,.213],[.030,.093],[.008,.082],[-.016,.082],[-.038,.095]];
  for(let i=1;i<loop.length;i++){
    const [x,y]=loop[i-1],[u,v]=loop[i];
    b.face([[x,y,-.281],[u,v,-.281],[u,v,-.266],[x,y,-.266]],belt);
    b.face([[x,y,-.281],[u,v,-.281],[u*.967,.176+(v-.176)*.939,-.281],[x*.967,.176+(y-.176)*.939,-.281]],rubber);
  }
  for(const s of [-1,1]){
    b.rod([s*.040,.158,-.258],[s*.075,.192,-.252],.0045,alloy,7);
    for(const [x,y] of [[.091,.093],[.089,.161],[.073,.233]])
      bolt(b,[s*x,y,-.249],[s*x,y,-.256],.0065);
  }
  // A vented alternator body with front fan and insulated positive terminal.
  b.rod([.116,.217,-.236],[.116,.217,-.169],.038,cast,14);
  for(let i=0;i<8;i++){
    const a=turn*i/8,x=.116+.038*Math.cos(a),y=.217+.038*Math.sin(a);
    b.rod([x,y,-.226],[x,y,-.188],.0033,iron,5);
  }
  b.box([.140,.244,-.166],[.035,.018,.023],racing?red:rubber);
}
function longBlock(b,model,variant){
  const finish=model===1?[enamel,alloy,graphite][variant]:[red,graphite,alloy][variant];
  pressing(b,[[.005,.16,.32,.025],[.017,.187,.363,.029],[.064,.209,.407,.028],[.081,.248,.428,.031]],iron);
  pressing(b,[[.079,.25,.433,.028],[.090,.252,.434,.027],[.152,.242,.421,.024],[.184,.263,.410,.018]],model===1?graphite:cast);
  for(const s of [-1,1]){
    const P=bank(s);
    pressing(b,[[-.115,.106,.366,.014],[-.041,.143,.422,.018],[-.025,.146,.423,.015]],
      model===1?graphite:iron,P);
    pressing(b,[[-.024,.152,.430,.016],[.019,.158,.431,.016],[.034,.158,.425,.015]],cast,P);
    pressing(b,[[.034,.161,.422,.020],[.041,.161,.422,.020]],rubber,P);
    pressing(b,[[.040,.156,.423,.017],[.065,.153,.416,.024],[.080,.126,.401,.025]],finish,P);
    // Narrow raised ribs are part of the upper casting, with machined land on each crest.
    for(const u of [-.040,-.020,0,.020,.040])
      b.rod(P([u,.079,-.157]),P([u,.079,.148]),.0037,variant===2?bright:cast,6);
    for(const z of [-.168,-.057,.058,.169])for(const u of [-.065,.065])
      bolt(b,P([u,.052,z]),P([u,.063,z]),.0056);
    for(const z of [-.151,-.047,.057,.161]){
      b.rod(P([.074,.012,z]),P([.090,.019,z]),.012,steel,9);
      b.rod(P([.087,.017,z]),P([.101,.021,z]),.0076,ivoryCeramic,7);
    }
    // Engine mounts and block-to-sump flange fasteners.
    for(const z of [-.136,.119]){
      b.box([s*.135,.104,z],[.085,.026,.065],cast,[0,0,s*.12]);
      bolt(b,[s*.154,.113,z],[s*.154,.126,z],.008);
    }
  }
  const oil=bank(1);
  b.rod(oil([.012,.079,.158]),oil([.012,.095,.158]),.019,rubber,12);
  b.rod(oil([.012,.095,.158]),oil([.012,.100,.158]),.019,steel,12);
  b.rod([0,.124,.210],[0,.124,.235],.102,cast,20,.111);
  b.rod([0,.124,.235],[0,.124,.258],.111,steel,24);
  b.rod([0,.124,.258],[0,.124,.265],.066,cast,16);
  for(let i=0;i<8;i++){const a=turn*i/8,x=.045*Math.cos(a),y=.124+.045*Math.sin(a);bolt(b,[x,y,.263],[x,y,.269]);}
  crankAccessories(b,model===2);
}
const ivoryCeramic=[0xcfcebb,.39,.06];

function exhaust(b,turbo=false,race=false){
  for(const s of [-1,1]){
    const P=bank(s),collectorZ=turbo?.04:.172;
    for(let i=0;i<4;i++){
      const z=cylinders[i]+s*.006,dest=collectorZ+(i-1.5)*.013;
      const sweep=race?(.012*Math.cos(i*2.0)):0;
      tube(b,[P([.076,-.009,cylinders[i]]),[s*.230,.210,z+sweep],[s*(.247+.010*(i%2)),.165,z+.029],
        [s*(.239+.009*((i+1)%2)),turbo?.151:.117,dest-.040],[s*.216,turbo?.157:.115,dest]],race?.012:.013,race?header:bronze,8);
    }
    const a=[s*.216,turbo?.157:.115,collectorZ-.028],d=[s*.216,turbo?.157:.115,collectorZ+.045];
    b.rod(a,d,.026,header,12,.030);
    if(!turbo){
      b.tube([d,[s*.226,.108,.234],[s*.230,.106,.261]],.022,header,9);
      b.rod([s*.230,.106,.251],[s*.230,.106,.262],.030,cast,10);
      b.rod([s*.230,.106,.262],[s*.230,.106,.263],.019,bore,10);
    }
  }
}
function valley(b){
  pressing(b,[[.193,.082,.361,.014],[.240,.096,.379,.015],[.268,.112,.365,.015]],cast);
}
function ignition(b,model){
  b.rod([0,.210,.177],[0,.272,.194],.027,rubber,12);
  for(const s of [-1,1])for(let i=0;i<4;i++){
    const z=cylinders[i],P=bank(s);
    tube(b,[[s*(.009+i*.003),.255,.185],[s*(.042+i*.004),.267,z*.48+.098],
      P([-.053,.062,z+.017]),P([-.009,.088,z+.020]),P([.069,.069,z+.013]),P([.102,.024,z])],
      .0036,model===1?rubber:graphite,5,8);
  }
}
function ovalFilter(b){
  valley(b);
  for(const z of [-.093,.094]){
    pressing(b,[[.262,.103,.101,.012],[.286,.109,.103,.012],[.310,.091,.092,.012]],bronze,identity,0,z);
    for(const s of [-1,1])b.box([s*.060,.290,z],[.030,.043,.065],cast);
    b.rod([.060,.292,z],[.081,.292,z],.009,bronze,8);
  }
  b.tube([[.081,.292,-.093],[.083,.292,-.015],[.083,.292,.070],[.081,.292,.094]],.0045,bronze,7);
  const top=(a)=>[a[0],a[1],a[2]];
  axialRing(b,top,[[.307,.117,.192],[.315,.124,.204],[.321,.122,.201]],stainless,40,true);
  const pleats=136;
  for(let i=0;i<pleats;i++){
    const a=turn*i/pleats,next=turn*(i+1)/pleats,offset=i%2?.005:0,other=i%2?0:.005;
    const x=(.119-offset)*Math.cos(a),z=(.198-offset)*Math.sin(a),u=(.119-other)*Math.cos(next),v=(.198-other)*Math.sin(next);
    b.face([[x,.320,z],[x,.360,z],[u,.360,v],[u,.320,v]],i%2?paper:[0x987e5d,.81,.03]);
  }
  const ring=axialRing(b,top,[[.359,.123,.203],[.366,.124,.204],[.372,.116,.193],[.380,.092,.156]],bright,40);
  b.face(ring,alloy);
  for(const z of [-.094,.094]){b.rod([0,.380,z],[0,.389,z],.0074,steel,10);b.box([0,.389,z],[.029,.006,.009],bright);}
}
function crossRam(b){
  valley(b);
  for(const s of [-1,1]){
    for(const [i,z] of cylinders.entries()){
      const shift=z+s*.012;
      tube(b,[[s*.110,.251,z], [s*.076,.313,z+s*.017],[-s*.004,.366,shift],
        [-s*.050,.354,shift+(i%2?.005:-.006)],[-s*.088,.332,shift]],.018,alloy,10);
    }
    pressing(b,[[.317,.056,.371,.016],[.329,.069,.394,.020],[.373,.069,.393,.019],[.386,.055,.373,.019]],graphite,identity,s*.090,0);
    b.rod([s*.09,.349,-.198],[s*.09,.349,-.232],.028,alloy,14);
    b.rod([s*.09,.349,-.235],[s*.09,.349,-.236],.022,bore,14);
    b.box([s*.09,.386,-.006],[.019,.003,.208],cast);
    for(const z of [-.149,.146])bolt(b,[s*.09,.386,z],[s*.09,.390,z],.0045);
  }
  b.rod([-.138,.344,-.206],[.138,.344,-.206],.0038,bronze,7);
}
function throttleBank(b,long){
  valley(b);
  for(const s of [-1,1]){
    for(const [i,z] of cylinders.entries()){
      // The two banks splay gently. A hollow lip, coloured inner wall and recessed
      // throttle disc remain visible from above in both the engine bay and the parts viewer.
      const angle=long?.24:.17,co=Math.cos(angle),si=Math.sin(angle);
      const cx=s*(long?.070:.077),cz=z+s*.009;
      const P=([u,h,v])=>[cx+u*co+s*h*si,.236+h*co-s*u*si,cz+v];
      const len=long?(i%2?.171:.160):.100,r=long?.0355:.0368;
      b.rod(P([0,0,0]),P([0,.062,0]),.0235,cast,12);
      b.rod(P([0,.052,0]),P([0,.069,0]),.026,rubber,12);
      axialRing(b,P,[[.068,.021],[len-.028,.025],[len-.012,r*.89],[len-.003,r],[len,r],[len+.001,r-.003]],long?bright:cast,16);
      axialRing(b,P,[[len+.001,r-.003],[len-.011,r*.77],[len-.035,.020]],steel,16);
      b.rod(P([0,.066,0]),P([0,.067,0]),.020,bore,14);
      if(long){
        b.rod(P([-.017,.074,0]),P([.017,.074,0]),.0025,bronze,6);
        b.rod(P([0,.084,-.023]),P([0,.084,.023]),.0033,bronze,6);
      }else{
        const hood=([u,h,v])=>P([u,len+h,v]);
        for(let i=0;i<5;i++){const a=Math.PI*i/5,wire=[];
          for(let j=0;j<=6;j++){const q=j*Math.PI/6;wire.push(hood([r*.92*Math.cos(q)*Math.cos(a),.014*Math.sin(q),r*.92*Math.cos(q)*Math.sin(a)]));}
          // A flattened stainless strand reads as a wire at catalogue and racing sizes.
          for(let j=1;j<wire.length;j++){
            const [x,y,z]=wire[j-1],[u,v,w]=wire[j],dx=.0014*Math.sin(a),dz=-.0014*Math.cos(a);
            b.face([[x-dx,y,z-dz],[u-dx,v,w-dz],[u+dx,v,w+dz],[x+dx,y,z+dz]],stainless);
          }
        }
      }
    }
    b.rod([s*.050,.296,-.190],[s*.050,.296,.192],long?.009:.0068,long?bronze:steel,10);
    for(const z of cylinders)b.rod([s*.052,.294,z],[s*.077,.28,z],.005,graphite,7);
  }
}

function supercharger(b){
  valley(b);
  pressing(b,[[.254,.150,.330,.023],[.263,.159,.340,.022],[.271,.156,.334,.023]],cast);
  // A Roots case has two parallel rotor lobes and long tie bolts. The neck at the
  // timing end carries the upper belt pulley independently of the manifold.
  for(const s of [-1,1]){
    b.rod([s*.036,.301,-.146],[s*.036,.301,.149],.051,alloy,18);
    for(const y of [.283,.302,.323])
      b.rod([s*.083,y,-.137],[s*.083,y,.139],.0058,stainless,7);
    b.rod([s*.062,.337,-.141],[s*.062,.337,.141],.004,bright,7);
  }
  for(const z of [-.145,.143]){
    pressing(b,[[.256,.135,.019,.006],[.281,.172,.022,.006],[.322,.168,.021,.006],[.344,.108,.020,.006]],cast,identity,0,z);
    for(const s of [-1,1])for(const y of [.279,.317])
      bolt(b,[s*.062,y,z],[s*.062,y,z+Math.sign(z)*.016],.007);
  }
  b.rod([0,.304,-.151],[0,.304,-.227],.0295,cast,14,.024);
  b.rod([0,.304,-.221],[0,.304,-.265],.034,steel,18);
  b.rod([0,.304,-.265],[0,.304,-.271],.0325,alloy,18);
  b.rod([0,.130,-.283],[0,.130,-.302],.049,steel,18);
  // Outside runs of the wide drive belt, with the recessed pulley still visible from the end.
  for(const s of [-1,1]){
    const x1=s*.048,x2=s*.033;
    b.face([[x1,.133,-.301],[x2,.307,-.269],[x2,.307,-.242],[x1,.133,-.277]],belt);
  }
  for(let i=0;i<6;i++){
    const a=turn*i/6;
    b.rod([.021*Math.cos(a),.304+.021*Math.sin(a),-.270],[.021*Math.cos(a),.304+.021*Math.sin(a),-.273],.0048,bore,7);
  }
  bolt(b,[0,.304,-.270],[0,.304,-.278],.0083);
  pressing(b,[[.340,.098,.146,.021],[.357,.122,.188,.020],[.374,.139,.192,.020],[.381,.126,.180,.017]],graphite,identity,0,-.008);
  for(const s of [-1,1]){
    const mouth=([u,h,v])=>[s*.035+u,.375+v,-.073-h];
    axialRing(b,mouth,[[0,.028,.025],[.034,.029,.027],[.069,.031,.029],[.078,.034,.031],[.079,.030,.027]],bright,18);
    axialRing(b,mouth,[[.078,.030,.027],[.021,.026,.022]],steel,18);
    b.rod([s*.035,.375,-.087],[s*.035,.375,-.089],.024,bore,16);
  }
}
function turboPair(b){
  valley(b);
  pressing(b,[[.264,.086,.329,.016],[.286,.116,.367,.021],[.339,.117,.361,.025],[.367,.085,.337,.022]],graphite);
  for(const z of [-.133,-.068,-.003,.062,.127])b.box([0,.365,z],[.068,.006,.009],cast);
  for(const s of [-1,1]){
    const cx=s*.241,cy=.250,cz=-.109;
    function casing(depth,radius,color){
      // Offset and expand the spiral section as it approaches the tangential outlet.
      const sections=[];
      for(let i=0;i<=18;i++){
        const f=i/18,a=turn*f+.1,rr=radius*(.79+.25*f),cs=Math.cos(a),sn=Math.sin(a),r=.009+.008*f;
        sections.push(Array.from({length:8},(_,j)=>{
          const t=turn*j/8;
          return [cx+s*cs*(rr+r*Math.cos(t)),cy+sn*(rr+r*Math.cos(t)),cz+depth+r*Math.sin(t)];
        }));
      }
      skin(b,sections,color);
    }
    casing(.049,.038,header);casing(0,.041,alloy);
    b.rod([cx,cy,cz+.003],[cx,cy,cz+.049],.022,iron,12);
    b.rod([cx,cy,cz+.020],[cx,cy,cz+.030],.028,bronze,14);
    const nose=([u,h,v])=>[cx+s*u,cy+v,cz-h];
    axialRing(b,nose,[[0,.038],[.013,.033],[.032,.029],[.043,.032],[.045,.034],[.046,.027]],stainless,18);
    axialRing(b,nose,[[.046,.027],[.020,.024]],iron,18);
    b.rod(nose([0,.012,0]),nose([0,.014,0]),.025,bore,16);
    for(let i=0;i<9;i++){
      const a=turn*i/9;
      b.face([nose([.007*Math.cos(a),.026,.007*Math.sin(a)]),
        nose([.023*Math.cos(a+.59),.016,.023*Math.sin(a+.59)]),
        nose([.023*Math.cos(a+.88),.018,.023*Math.sin(a+.88)])],bright);
    }
    b.rod(nose([0,.018,0]),nose([0,.031,0]),.0073,cast,10,.003);
    b.tube([[s*.216,.158,.066],[s*.250,.183,.031],[s*.265,.232,-.031],[s*.274,.251,cz+.047]],.016,header,9);
    b.tube([[s*.278,.259,cz],[s*.275,.290,-.129],[s*.214,.303,-.162],[s*.139,.311,-.199],[s*.040,.320,-.146]],.019,alloy,10);
    const a=[s*.204,.304,-.168],d=[s*.173,.309,-.184];
    b.rod(a,d,.0215,rubber,12);
    b.rod(a,[s*.198,.305,-.171],.0225,bright,12);
    b.rod([s*.179,.308,-.181],d,.0225,bright,12);
    for(const z of cylinders)b.tube([[s*.043,.307,z],[s*.084,.290,z+.011],[s*.109,.251,z]],.014,cast,8);
  }
}

export function engineGeometry(T,model,variant){
  const b=Object.assign(makePartBuilder(T),{T});
  longBlock(b,model,variant);exhaust(b,model===2&&variant===1,model===2);ignition(b,model);
  if(model===1){
    if(variant===0)ovalFilter(b);
    else if(variant===1)crossRam(b);
    else throttleBank(b,false);
  }else{
    if(variant===0)supercharger(b);
    else if(variant===1)turboPair(b);
    else throttleBank(b,true);
  }
  return b.finish((model===1?'HarborV8':'SprintV8')+'-'+variant);
}

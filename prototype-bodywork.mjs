// Open endurance prototype. Coordinates are metres from the floor, +Z forward.
// The race renderer owns the wheels, engine, serial plate and removable wing.
export const prototypeFixture={
  front:1.435,rear:-1.485,track:.873,axle:.340,radius:.340,
  wing:[0,.564,-1.972],wingScale:[.95,.86,.91],engine:[0,.237,-1.18],
  plate:[0,.447,-2.201],lamp:[.862,.510,-2.134],exhaust:[.337,.383,-2.199],
  lights:[[.944,.518,-2.094],[.875,.516,-2.132],[.791,.508,-2.150],[.736,.489,-2.154]]
};

export function prototypeChassis(T,surfaces){
  const paint=0,alloy=4,steel=5,rubber=7,ivory=8,amber=9,headlight=10,brake=11;
  const carbon=surfaces.length,satin=carbon+1,seat=carbon+2,helmet=carbon+3,
    visor=carbon+4,tailLens=carbon+5,smoke=carbon+6,suit=carbon+7,heat=carbon+8;
  const materials=[...surfaces,[0x20272a,.19,.54],[0x374146,.42,.43],[0x303236,.01,.91],
    [0xf1e4cb,.26,.25],[0x263c52,.72,.13],[0x791b2a,.40,.20],[0x293740,.61,.20],
    [0x364c54,.04,.85],[0x615c51,.74,.38]];
  const swatches=materials.map(([rgb])=>new T.Color(rgb));
  const position=[],normal=[],color=[],coefficient=[],index=[];
  const V=(x,y,z)=>new T.Vector3(x,y,z),UP=V(0,1,0),DOWN=V(0,-1,0),NOSE=V(0,0,1),TAIL=V(0,0,-1);
  const mix=(a,b,t)=>a+(b-a)*t;
  const clamp=t=>Math.min(1,Math.max(0,t));
  const sm=t=>(t=clamp(t),t*t*(3-2*t));
  const signed=(x,p)=>Math.sign(x)*Math.abs(x)**p;

  // Regular patches share indexed vertices. Normals follow the two surface
  // tangents through every intermediate station, including the wheel arches.
  function patch(nx,ny,point,material,hint){
    const start=position.length/3,row=nx+1,pts=[];
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)pts.push(point(i/nx,j/ny));
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const k=j*row+i,p=pts[k];
      const du=pts[j*row+Math.min(nx,i+1)].clone().sub(pts[j*row+Math.max(0,i-1)]);
      const dv=pts[Math.min(ny,j+1)*row+i].clone().sub(pts[Math.max(0,j-1)*row+i]);
      const n=du.cross(dv),out=typeof hint==='function'?hint(i/nx,j/ny,p):hint;
      if(n.lengthSq()<1e-16)n.copy(out);else if(n.dot(out)<0)n.negate();
      n.normalize();
      const c=swatches[material],[,metal,rough]=materials[material];
      position.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);color.push(c.r,c.g,c.b);
      coefficient.push(rough,metal,material===paint?0:material===headlight?2/3:material===brake?1:1/3);
    }
    function tri(a,b,c){
      const face=pts[b].clone().sub(pts[a]).cross(pts[c].clone().sub(pts[a]));
      if(face.lengthSq()<1e-17)return;
      const n=(start+a)*3;
      if(face.x*normal[n]+face.y*normal[n+1]+face.z*normal[n+2]<0)[b,c]=[c,b];
      index.push(start+a,start+b,start+c);
    }
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const a=j*row+i;tri(a,a+row,a+row+1);tri(a,a+row+1,a+1);
    }
  }
  function quad(a,b,c,d,mat,hint){
    patch(1,1,(s,t)=>a.clone().lerp(b,s).lerp(d.clone().lerp(c,s),t),mat,hint);
  }
  function ellipsoid(origin,r,mat){
    const dir=(s,t)=>{const a=2*Math.PI*s,b=(t-.5)*Math.PI;return V(Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a));};
    const large=Math.max(...r)>.10;
    patch(large?26:17,large?14:9,(s,t)=>{const n=dir(s,t);return origin.clone().add(V(n.x*r[0],n.y*r[1],n.z*r[2]));},mat,dir);
  }
  function rod(a,b,r,mat){
    const axis=b.clone().sub(a).normalize(),u=axis.clone().cross(Math.abs(axis.y)<.93?UP:NOSE).normalize(),v=axis.clone().cross(u);
    const radial=s=>u.clone().multiplyScalar(Math.cos(s*2*Math.PI)).addScaledVector(v,Math.sin(s*2*Math.PI));
    patch(10,1,(s,t)=>a.clone().lerp(b,t).addScaledVector(radial(s),r),mat,radial);
  }
  function flatBlade(outline,thickness,mat){
    // An extruded aerodynamic strake; the outline is a convex polygon in YZ.
    const x=outline[0].x,middle=outline.reduce((p,v)=>p.add(v),V(0,0,0)).multiplyScalar(1/outline.length);
    for(const s of [-1,1]){
      const offset=p=>p.clone().add(V(s*thickness/2,0,0));
      for(let i=0;i<outline.length;i++){
        const a=outline[i],b=outline[(i+1)%outline.length];
        quad(offset(middle),offset(a),offset(b),offset(middle),mat,V(s,0,0));
        if(s===1){
          const across=p=>p.clone().setX(x-thickness/2);
          quad(across(a),across(b),offset(b),offset(a),mat,a.clone().add(b).multiplyScalar(.5).sub(middle));
        }
      }
    }
  }

  // Interpolate non-uniformly spaced longitudinal tooling stations. End
  // tangents match adjoining panels without a corner on the painted crown.
  function profile(stations,z){
    let i=1;
    while(i<stations.length-1&&z>stations[i][0])i++;
    const a=stations[i-1],b=stations[i],before=stations[Math.max(0,i-2)],after=stations[Math.min(stations.length-1,i+1)];
    const dz=b[0]-a[0],t=clamp((z-a[0])/dz),t2=t*t,t3=t2*t;
    return a.slice(1).map((v,k)=>{
      const col=k+1,m0=(b[col]-before[col])/(b[0]-before[0])*dz,m1=(after[col]-a[col])/(after[0]-a[0])*dz;
      return (2*t3-3*t2+1)*v+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b[col]+(t3-t2)*m1;
    });
  }
  // [z, lateral centre, half width, crown height, shoulder height, underside].
  const frontPod=[
    [.69,.748,.093,.261,.228,.161],[.92,.804,.154,.427,.371,.176],
    [1.13,.847,.182,.663,.586,.179],[1.40,.856,.196,.777,.735,.172],
    [1.60,.856,.192,.746,.673,.162],[1.85,.855,.181,.614,.535,.145],
    [2.055,.859,.159,.498,.419,.150],[2.221,.865,.123,.381,.312,.163],
    [2.278,.864,.085,.311,.263,.180]
  ];
  const rearPod=[
    [-2.175,.833,.163,.530,.426,.220],[-1.998,.853,.177,.616,.481,.200],
    [-1.79,.868,.184,.698,.587,.190],[-1.51,.863,.194,.777,.735,.172],
    [-1.28,.852,.196,.739,.648,.169],[-1.015,.844,.186,.631,.501,.158],
    [-.82,.820,.138,.527,.434,.159],[-.65,.783,.091,.427,.369,.151]
  ];
  const keel=[
    [.355,0,.495,.647,.515,.128],[.64,0,.481,.638,.499,.118],[.91,0,.414,.555,.380,.116],
    [1.255,0,.324,.432,.269,.112],[1.615,0,.281,.334,.200,.107],
    [1.94,0,.266,.271,.173,.108],[2.21,0,.227,.227,.145,.112],
    [2.289,0,.170,.199,.144,.119]
  ];
  const tailDeck=[
    [-2.18,0,.773,.545,.471,.416],[-1.99,0,.775,.589,.518,.395],
    [-1.71,0,.762,.641,.533,.364],[-1.39,0,.732,.701,.560,.334],
    [-1.06,0,.678,.728,.579,.293],[-.83,0,.663,.694,.594,.265],
    [-.617,0,.599,.665,.573,.267],[-.469,0,.529,.645,.539,.268]
  ];
  const sidePod=[
    [-1.11,.731,.192,.504,.415,.142],[-.96,.746,.208,.493,.409,.132],
    [-.64,.766,.207,.455,.343,.124],[-.25,.772,.193,.434,.324,.119],
    [.12,.776,.181,.463,.371,.133],[.47,.770,.181,.518,.415,.156],
    [.710,.766,.170,.535,.432,.164],[.748,.763,.154,.516,.429,.175]
  ];
  function fairing(stations,side,axle=null,capFront=true,capRear=true){
    const zmin=stations[0][0],zmax=stations.at(-1)[0];
    const section=z=>{
      const [cx,w,crown,edge,bottom]=profile(stations,z);
      let arch=bottom;
      if(axle!==null){
        const d=Math.abs(z-axle),r=.383;
        arch=d<r?.340+Math.sqrt(r*r-d*d):mix(.340,bottom,sm((d-r)/.065));
      }
      return {cx,w,crown:Math.max(crown,arch+.035),edge:Math.max(edge,arch+.012),base:arch};
    };
    function top(c,z){
      const q=section(z),a=c*Math.PI/2;
      const forward=(stations===frontPod||stations===keel)?.041*sm((z-zmax+.14)/.14)*Math.cos(a):0;
      return V(side*(q.cx+q.w*Math.sin(a)),q.edge+(q.crown-q.edge)*Math.max(0,Math.cos(a))**.88,z+forward);
    }
    function flank(c,z,t){
      const q=section(z);
      const undercut=stations===sidePod&&c===1?.077*Math.sin(Math.PI*t)*sm((z+1.07)/.35)*(1-sm((z-.33)/.40)):0;
      const x=q.cx+c*(q.w-.028*t*t-undercut);
      return V(side*x,mix(q.edge,q.base,t),z);
    }
    patch(16,38,(s,t)=>top(s*2-1,mix(zmin,zmax,t)),paint,UP);
    for(const c of [-1,1])
      patch(38,5,(s,t)=>flank(c,mix(zmin,zmax,s),t),paint,V(side*c,0,0));
    for(const [z,draw,out] of [[zmin,capRear,TAIL],[zmax,capFront,NOSE]])if(draw){
      const q=section(z);
      patch(18,4,(s,t)=>{
        const v=top(s*2-1,z);v.y=mix(q.base,v.y,t);
        if(z===zmax)v.z+=.012*Math.sin(t*Math.PI)*Math.sin(s*Math.PI);
        return v;
      },z===zmin?carbon:paint,out);
    }
    return {top,flank};
  }
  const nose=fairing(keel,1),deck=fairing(tailDeck,1);
  // Low central beak; the two channels between the nose and headlamp pods
  // stay open to the front axle. Only the splitter spans their lower edges.
  const floor=[[-2.215,.925,.172],[-1.91,.886,.133],[-1.75,.658,.109],
    [-1.26,.660,.111],[-1.05,.978,.110],[-.38,1.018,.105],[.56,1.016,.103],
    [.975,.700,.101],[1.65,.676,.103],[1.89,1.017,.108],[2.14,1.028,.111],[2.33,.978,.116]];
  const tray=(s,t)=>{
    const z=mix(floor[0][0],floor.at(-1)[0],t),[w,h]=profile(floor,z),x=(s*2-1)*w;
    const forward=sm((z-2.12)/.21);
    return V(x,h+.011*(x/w)**2,z-forward*.065*(x/w)**2);
  };
  patch(20,80,tray,carbon,UP);
  for(const side of [-1,1])
    patch(75,2,(s,t)=>{const p=tray(side>0?1:0,s);p.y-=t*.029;return p;},satin,V(side,0,0));
  patch(32,2,(s,t)=>{const p=tray(s,1);p.y-=t*.027;return p;},satin,NOSE);
  // Painted spear and a hairline running into the cockpit bulkhead.
  for(const side of [-1,1])for(const [offset,width,mat] of [[.49,.090,ivory],[.61,.020,amber]]){
    patch(4,36,(s,t)=>{
      const z=mix(.66,2.245,t),fade=.2+.8*Math.sin(t*Math.PI),p=nose.top(side*(offset+(s-.5)*width*fade),z);
      p.y+=.0018;return p;
    },mat,UP);
  }

  for(const side of [-1,1]){
    const front=fairing(frontPod,side,prototypeFixture.front);
    const rear=fairing(rearPod,side,prototypeFixture.rear);
    const pontoon=fairing(sidePod,side,null,false);
    // The cockpit shoulder continues into the radiator pontoon rather than
    // ending in an isolated circular tub. A concave rocker guides the air
    // under the painted upper belt and then towards the rear wheels.
    patch(35,8,(s,t)=>{
      const a=mix(.65,2.54,s),inside=surround(side*a/(Math.PI*2),[.566,.622,.613,.035,-.010,-.002]);
      const outside=pontoon.top(-.26,inside.z-.035*Math.sin(a));
      const p=inside.lerp(outside,t);p.y+=.023*Math.sin(t*Math.PI)-.001;return p;
    },paint,UP);
    function sideFlash(s,t,thin){
      const z=mix(-.966,.693,s),centre=.21+.49*sm((z+.90)/.64)-.22*sm((z+.14)/.78);
      const width=(thin?.026:.162)*Math.sin(Math.PI*s)**.78;
      const p=pontoon.flank(1,z,centre+(thin?-.123:0)+(t-.5)*width);
      p.x+=side*.0028;return p;
    }
    patch(34,4,(s,t)=>sideFlash(s,t,false),ivory,V(side,0,0));
    patch(34,2,(s,t)=>sideFlash(s,t,true),amber,V(side,0,0));
    // The side radiator has a rounded mouth, a dark tunnel and a radiator
    // matrix farther aft. The shell above it never caps the opening.
    const mouth=(a,scale,z)=>{
      const ca=Math.cos(a),sa=Math.sin(a);
      return V(side*(.763+.155*scale*signed(ca,.72)),.340+.165*scale*signed(sa,.72),z-.017*Math.abs(ca));
    };
    patch(40,5,(s,t)=>mouth(s*Math.PI*2,mix(1.03,.86,t),mix(.733,.762,t)),paint,NOSE);
    patch(40,5,(s,t)=>mouth(s*Math.PI*2,mix(.86,.76,t),mix(.762,.550,t)),carbon,NOSE);
    patch(40,4,(s,t)=>mouth(s*Math.PI*2,.76*t,.550),rubber,NOSE);
    for(let j=0;j<6;j++){
      const h=.253+j*.035;
      quad(V(side*.665,h,.569),V(side*.862,h,.563),V(side*.862,h+.008,.567),V(side*.665,h+.008,.573),steel,NOSE);
    }
    // Separate teardrop headlamp covers and two projector eyes on the
    // leading shoulder. The covers follow the actual wheel-pod curvature.
    const podPoint=(c,z,lift)=>{const p=front.top(c,z);p.y+=lift;return p;};
    function lens(s,t,lift){
      const z=mix(1.723,2.182,t),a=(-.54+.10*t),b=(.67-.15*t),taper=.54+.46*Math.sin(Math.PI*t)**.5;
      return podPoint(mix(a,b,.5+(s-.5)*taper),z,lift);
    }
    patch(14,26,(s,t)=>lens(s,t,.006),smoke,UP);
    patch(2,22,(s,t)=>lens(.76+s*.058,.07+t*.85,.010),headlight,UP);
    for(const [c,z] of [[-.15,2.03],[.31,2.028]]){
      for(const [lo,hi,lift,mat] of [[.75,1,.011,alloy],[.49,.75,.012,carbon],[0,.49,.014,headlight]])
        patch(24,2,(s,t)=>{const a=s*Math.PI*2,r=mix(lo,hi,t);
          return podPoint(c+Math.cos(a)*.171*r,z+Math.sin(a)*.050*r,lift);},mat,UP);
    }
    for(let j=0;j<5;j++)patch(9,2,(s,t)=>{
      const z=1.13+j*.054+(t-.5)*.017;
      return podPoint(mix(-.39,.54,s),z-.022*s,.003);
    },carbon,UP);
    // A coloured thread along the outside of the detached front wing cover.
    patch(2,34,(s,t)=>podPoint(.69+s*.038,mix(.96,1.79,t),.002),ivory,UP);
    // Cambered dive plane above the splitter, tied to the inner wheel pod.
    patch(12,8,(s,t)=>V(side*mix(.35,.765,s),.138+.028*Math.sin(Math.PI*t)+.062*(1-t)*s,
      mix(1.68,1.94,t)-.09*s),carbon,UP);
    // Slender rigid mirror stalk, body-colour pod and silver rear glass.
    const arm=V(side*.398,.586,.408),joint=V(side*.564,.612,.446),mirror=V(side*.726,.684,.491);
    rod(arm,joint,.017,satin);rod(joint,mirror,.014,satin);ellipsoid(mirror,[.079,.046,.087],paint);
    ellipsoid(mirror.clone().add(V(0,0,-.058)),[.060,.032,.027],steel);
    // Outer rear light cluster: a dark ruby lens with two separate LED
    // conductors. Its back face is curved in both elevation and plan.
    const taillamp=(s,t,offset)=>{
      const x=mix(.717,.995,s);
      return V(side*x,.474+.031*Math.sin(Math.PI*s)+(t-.5)*.077,
        -2.180+.085*s*s-offset-.013*Math.sin(Math.PI*t));
    };
    patch(20,6,(s,t)=>taillamp(s,t,.003),tailLens,TAIL);
    for(const y of [.27,.70])patch(20,2,(s,t)=>taillamp(.045+s*.91,y+t*.105,.011),brake,TAIL);
    // Louvres over the aft wheels and the detachable engine-cover fasteners.
    for(let j=0;j<4;j++)patch(8,2,(s,t)=>{
      const p=rear.top(mix(-.56,.38,s),-1.52+j*.059+t*.017);p.y+=.002;return p;
    },carbon,UP);
    // The fixed caliper remains behind the wheel face as the rim spins.
    for(const axle of [prototypeFixture.front,prototypeFixture.rear]){
      const p=V(side*.971,.367,axle-.185);
      ellipsoid(p,[.020,.077,.037],heat);
      patch(32,3,(s,t)=>{
        const a=mix(-.05,Math.PI+.05,s),r=.376+.007*Math.sin(t*Math.PI);
        return V(side*mix(.712,1.010,t),.34+r*Math.sin(a),axle+r*Math.cos(a));
      },carbon,s=>V(0,-Math.sin(Math.PI*s),-Math.cos(Math.PI*s)));
    }
    // Carbon spindle fairing on the inner face of each front wheel. The
    // teardrop is fixed to the upright and directs air away from the disc;
    // the central channel is still open all the way back to the suspension.
    const axle=prototypeFixture.front;
    patch(42,12,(s,t)=>{
      const a=2*Math.PI*s,r=t;
      const y=.340+r*.294*Math.sin(a),z=axle+r*(.280+.085*(1-Math.cos(a))*.5)*Math.cos(a);
      return V(side*(.722-.054*(1-r*r)-.012*Math.sin(Math.PI*r)),y,z);
    },carbon,V(-side,0,0));
    patch(42,3,(s,t)=>{
      const a=2*Math.PI*s,r=mix(1,.94,t),y=.340+r*.294*Math.sin(a);
      return V(side*mix(.722,.751,t),y,axle+r*(.280+.085*(1-Math.cos(a))*.5)*Math.cos(a));
    },satin,(s,t)=>V(-side*.25,Math.sin(2*Math.PI*s),Math.cos(2*Math.PI*s)));
    const hub=V(side*.680,.349,axle-.017);
    rod(V(side*.332,.238,1.12),hub,.020,carbon);rod(V(side*.325,.222,1.66),hub,.019,carbon);
    rod(V(side*.335,.315,1.18),V(side*.681,.395,axle),.014,satin);
  }

  // A genuine open monocoque. Concentric rim, coaming and inside-wall
  // profiles enclose a hollow cockpit. No lacquered roof spans the driver.
  function surround(s,r,dx=0){
    const a=s*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
    return V(dx+r[0]*signed(sa,.83),r[2]+r[3]*ca+r[4]*sa*sa,
      r[1]*signed(ca,.87)+r[5]);
  }
  const tub=[
    [[.477,.512,.191,-.010,0,-.004],carbon],
    [[.580,.652,.307,.005,.014,-.008],paint],
    [[.599,.655,.536,.036,.012,-.006],paint],
    [[.573,.627,.615,.035,-.010,-.002],paint],
    [[.532,.581,.642,.032,-.011,.010],paint],
    [[.497,.540,.636,.027,-.019,.005],rubber],
    [[.474,.508,.607,.027,-.023,.000],carbon],
    [[.409,.416,.304,.003,-.010,-.010],carbon]
  ];
  for(let i=1;i<tub.length;i++){
    const outer=i<5;
    patch(92,5,(s,t)=>surround(s,tub[i-1][0]).lerp(surround(s,tub[i][0]),t),tub[i][1],
      s=>{const a=s*2*Math.PI;return V(Math.sin(a)*(outer?1:-1),i>3&&i<7?1:.10,Math.cos(a)*(outer?1:-1));});
  }
  patch(64,8,(s,t)=>{const p=surround(s,tub.at(-1)[0]);p.x*=t;p.z*=t;return p;},seat,UP);
  // An access panel covers the unused half of the two-place monocoque. Its
  // edge stays below the padded lip and clear of the driver's shoulder.
  patch(12,28,(s,t)=>{
    const z=mix(-.386,.408,t),w=.449*Math.sqrt(Math.max(0,1-(z/.49)**2));
    return V(mix(-w,-.041,s),.529+.020*Math.sin(t*Math.PI)+.018*Math.sin(s*Math.PI),z);
  },carbon,UP);
  // Low wraparound screen runs forward of the hands and ends before the
  // seat. Only this polycarbonate blade uses the windscreen material.
  const screen=(s,t)=>{
    const a=mix(-1.12,1.12,s),width=Math.sin(a),nose=Math.cos(a);
    return V(width*(.515-t*.026),.631+.033*nose+.084*t*(.23+.77*nose*nose),
      .568*nose+.006-t*.059);
  };
  patch(52,5,screen,3,(s,t,p)=>V(p.x,.35,p.z));
  patch(52,1,(s,t)=>screen(s,t*.073),satin,(s,t,p)=>V(p.x,.3,p.z));
  const driver=.205;
  // Sculpted seat shell and high HANS shoulder restraints with a lower
  // central headrest so that the helmet also reads from the chasing camera.
  for(const side of [-1,1]){
    patch(10,15,(s,t)=>{
      const y=mix(.326,.825,t),w=.145+.046*Math.sin(Math.PI*t);
      return V(driver+side*mix(w*.69,w,s),y,-.296-.075*t+.136*s*s);
    },seat,V(side,0,1));
  }
  ellipsoid(V(driver,.693,-.317),[.177,.163,.072],seat);
  ellipsoid(V(driver,.592,-.182),[.169,.149,.112],suit);
  ellipsoid(V(driver,.695,-.160),[.082,.071,.079],seat);
  // A full-face shell has a narrow neck opening, an extended chin guard,
  // flatter temple panels and a round crown. The visor hugs that same
  // profile rather than floating in front of a spherical head.
  const head=V(driver,.835,-.143);
  const shellRings=[[-.142,.062,.064,.002],[-.125,.084,.092,.011],
    [-.106,.101,.113,.022],[-.075,.111,.127,.023],[-.042,.119,.132,.010],
    [-.002,.123,.136,-.001],[.047,.122,.132,-.002],[.084,.113,.119,-.006],
    [.116,.091,.095,-.009],[.136,.060,.066,-.007],[.149,.005,.006,-.004]];
  function helmetPoint(a,y,lift=0){
    const [w,d,offset]=profile(shellRings,y);
    return V(head.x+(w+lift)*Math.sin(a),head.y+y,head.z+offset+(d+lift)*Math.cos(a));
  }
  patch(44,28,(s,t)=>helmetPoint(s*2*Math.PI,mix(-.142,.149,t)),helmet,(s,t,p)=>p.clone().sub(head));
  function visorPoint(s,t,extra,wide=1){
    const a=mix(-1.41,1.41,s)*wide,k=Math.cos(a);
    return helmetPoint(a,mix(-.045+.032*k,.042+.035*k,t),extra);
  }
  patch(38,9,(s,t)=>visorPoint(s,t,.0024),carbon,(s,t,p)=>p.clone().sub(head));
  patch(36,8,(s,t)=>visorPoint(s,.13+t*.74,.0042,.95),visor,(s,t,p)=>p.clone().sub(head));
  patch(38,2,(s,t)=>helmetPoint(mix(-Math.PI,Math.PI,s),-.128+t*.009,.002),carbon,(s,t,p)=>p.clone().sub(head));
  patch(14,3,(s,t)=>helmetPoint(mix(-.44,.44,s),-.083+.007*Math.abs(s-.5)+t*.010,.0025),rubber,NOSE);
  for(const side of [-1,1]){
    for(const [y,w,mat] of [[0,.015,amber],[-.021,.009,suit]])patch(26,3,(s,t)=>{
      const a=side*mix(.68,Math.PI,s),height=.088-.099*sm((s-.18)/.77)+y;
      return helmetPoint(a,height+w*(t-.5),.0018);
    },mat,(s,t,p)=>p.clone().sub(head));
    ellipsoid(helmetPoint(side*1.425,.007,.002),[.007,.014,.014],satin);
    ellipsoid(helmetPoint(side*1.425,.007,.008),[.004,.006,.006],alloy);
    const shoulder=V(driver+side*.110,.605,-.153),elbow=V(driver+side*.147,.493,.016),hand=V(driver+side*.107,.572,.145);
    rod(shoulder,elbow,.039,suit);rod(elbow,hand,.032,suit);ellipsoid(hand,[.040,.039,.043],rubber);
    rod(V(driver+side*.083,.687,-.178),V(driver+side*.058,.498,-.077),.013,heat);
  }
  const wheel=s=>{const a=2*Math.PI*s;return V(driver+.117*Math.cos(a),.570+.081*Math.sin(a),.148+.027*Math.sin(a));};
  for(let i=0;i<20;i++)rod(wheel(i/20),wheel((i+1)/20),.011,rubber);
  quad(V(driver-.073,.554,.14),V(driver+.073,.554,.14),V(driver+.059,.597,.15),V(driver-.059,.597,.15),carbon,TAIL);

  // Two rearward-tapering head fairings and individual rollover hoops.
  // Their forward faces are open around the helmet; the longer rear deck
  // descends between them to a louvred mid-engine cover.
  for(const side of [-1,1]){
    const x=side>0?driver:-.266,peak=side>0?.867:.805;
    patch(22,38,(s,t)=>{
      const z=mix(-.448,-1.77,t),w=mix(.159,.054,t),a=mix(-Math.PI/2,Math.PI/2,s);
      const base=.619+.032*Math.sin(t*Math.PI)-.050*t;
      return V(x+w*Math.sin(a),base+(peak-base)*(1-sm(t))*.99*Math.cos(a),z);
    },paint,UP);
    // Flush dark bulkhead under the front lip of each fairing.
    patch(22,5,(s,t)=>{
      const a=mix(-Math.PI/2,Math.PI/2,s);
      return V(x+.159*Math.sin(a),mix(.618,.619+(peak-.619)*Math.cos(a),t),-.447);
    },carbon,NOSE);
    const hoop=a=>V(x+.135*Math.cos(a),peak-.014+(side>0?.187:.158)*Math.sin(a),-.494-.041*Math.sin(a));
    for(let i=0;i<22;i++)rod(hoop(i*Math.PI/22),hoop((i+1)*Math.PI/22),.019,satin);
    for(const k of [0,Math.PI])rod(hoop(k),V(x+.13*Math.cos(k),peak-.095,-.492),.019,satin);
    for(let j=0;j<9;j++)patch(10,2,(s,t)=>{
      const z=-1.82+j*.077+t*.022,c=side*(.61+s*.19),p=deck.top(c,z);p.y+=.003;return p;
    },carbon,UP);
  }
  // Deep rear tunnels: an expanding roof, curved outer fences and five
  // full-height strakes. The rear openings remain hollow at the bumper.
  patch(32,22,(s,t)=>{
    const z=mix(-1.42,-2.218,t),x=(s*2-1)*mix(.604,.965,t);
    return V(x,.129+.204*sm(t)+.022*Math.abs(s*2-1),z);
  },carbon,DOWN);
  patch(28,4,(s,t)=>{
    const x=mix(-.905,.905,s);return V(x,.114+.014*x*x+t*.014,mix(-2.24,-2.025,t)+.027*x*x);
  },satin,UP);
  quad(V(-.787,.124,-1.749),V(.787,.124,-1.749),V(.787,.313,-1.749),V(-.787,.313,-1.749),rubber,TAIL);
  for(const x of [-.941,-.642,-.275,0,.275,.642,.941]){
    const outer=Math.abs(x)>.9,offset=outer?.012:.007;
    flatBlade([V(x,.104,-1.61),V(x,.128,-2.14),V(x,.112,-2.237),
      V(x,outer?.416:.327,-2.201),V(x,.212,-1.83)],offset,carbon);
  }
  for(const side of [-1,1]){
    const hub=V(side*.337,.383,-2.198);
    for(const [r0,r1,z0,z1,mat] of [[.074,.087,.094,.004,heat],[.087,.068,.004,-.003,alloy],[.068,.060,-.003,.095,carbon]])
      patch(30,4,(s,t)=>{
        const a=2*Math.PI*s,r=mix(r0,r1,t);
        return hub.clone().add(V(Math.cos(a)*r,Math.sin(a)*r*.71,mix(z0,z1,t)));
      },mat,(s,t)=>V(Math.cos(2*Math.PI*s),Math.sin(2*Math.PI*s),-.55));
  }
  // The number plate attaches to the centre support between the exhausts.
  quad(V(-.244,.331,-2.184),V(.244,.331,-2.184),V(.236,.556,-2.190),V(-.236,.556,-2.190),carbon,TAIL);
  const geometry=new T.BufferGeometry();geometry.name='PrototypeChassis';
  for(const [key,values] of [['position',position],['normal',normal],['color',color],['gtSurface',coefficient]])
    geometry.setAttribute(key,new T.Float32BufferAttribute(values,3));
  geometry.setIndex(index);geometry.computeBoundingSphere();return geometry;
}

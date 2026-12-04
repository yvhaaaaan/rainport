// Local metres. +Z follows the course, +X is the seaward shoulder. Geometry
// is submitted through the scene builder so it shares the track's batching.
const TAU=2*Math.PI;
const mix=(a,b,t)=>a+(b-a)*t;
const at=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));

// Some hull, roof and rock stations twist relative to one another. Splitting
// them into triangles keeps every face planar in both renderers.
function quad(b,a,c,d,e,color){
  b.face([a,c,d],color);b.face([a,d,e],color);
}
function skin(b,first,next,colors){
  for(let i=0;i<first.length;i++){
    const j=(i+1)%first.length;
    quad(b,first[i],first[j],next[j],next[i],Array.isArray(colors)?colors[i%colors.length]:colors);
  }
}
function ellipse(x,y,z,rx,rz,n,phase=0){
  return Array.from({length:n},(_,i)=>[x+rx*Math.cos(phase+TAU*i/n),y,z+rz*Math.sin(phase+TAU*i/n)]);
}
function beveled(x,y,z,w,l,chamfer){
  const dx=w/2,dz=l/2,c=Math.min(chamfer,dx*.7,dz*.7);
  return [[-dx+c,-dz],[dx-c,-dz],[dx,-dz+c],[dx,dz-c],[dx-c,dz],[-dx+c,dz],[-dx,dz-c],[-dx,-dz+c]]
    .map(([a,d])=>[x+a,y,z+d]);
}

function bridge(b){
  const concrete=0xbabdb1,lightConcrete=0xc5c7ba,edge=0xa7aea6,metal=0x5e7477,
    trim=0x789493,cable=0xd1d3c5,anchor=0x4c625f;
  const towers=[{z:-37,h:34.8,lean:1.5,out:-1,back:62,main:41},
    {z:52,h:40.4,lean:-2.1,out:1,back:67,main:45}];
  for(const side of [-1,1]){
    // Only the two outside edge girders run along this span. The original
    // racing surface and its camber remain continuous between them.
    b.box(side*7.954,-.155,10.5,2.28,.22,224,0x657372);
    b.box(side*9.48,-.42,10.5,1.38,1.13,224,0x59767a);
    b.box(side*9.56,.175,10.5,1.18,.12,224,0x8caaa5);
    b.box(side*10.16,-.89,10.5,.23,.23,224,0x41585d);
    b.box(side*10.14,.94,10.5,.075,.095,224,metal);
    for(let z=-98;z<=119;z+=7){
      b.box(side*10.14,.58,z,.080,.75,.095,metal);
      if((z+98)%21===0)b.light(side*9.13,.39,z,.095,.075,.26,0xe9c087);
    }
  }
  for(const {z,h,lean,out,back,main} of towers){
    const legX=t=>mix(12.72,3.52,t)-.36*Math.sin(t*Math.PI);
    const legZ=t=>z+lean*t;
    for(const side of [-1,1]){
      b.box(side*12.76,-.74,z,4.32,2.84,5.36,0x748584);
      const foot=beveled(side*12.72,.62,z,3.53,4.70,.42);
      const toe=beveled(side*12.39,2.06,legZ(.04),3.09,4.15,.40);
      skin(b,foot,toe,edge);b.face(toe,concrete);
      const rows=[[.04,3.02,4.12],[.40,2.58,3.45],[.70,2.17,3.04],[.92,1.66,2.59],[1,1.49,2.28]]
        .map(([t,w,l])=>beveled(side*legX(t),.62+h*t,legZ(t),w,l,.31));
      for(let i=1;i<rows.length;i++)skin(b,rows[i-1],rows[i],[lightConcrete,concrete,edge,concrete,concrete,edge,edge,lightConcrete]);
      b.face(rows.at(-1),lightConcrete);
      // A recessed service slot and cap give the shafts a visible scale.
      b.beam([side*legX(.18),.62+h*.18,legZ(.18)-1.94],
        [side*legX(.86),.62+h*.86,legZ(.86)-1.46],.15,0x7e8e89,.095);
      b.box(side*legX(1),h+.78,legZ(1),1.63,.32,2.39,metal);
      b.light(side*legX(1),h+1.12,legZ(1),.30,.34,.30,0xff705c);
      for(const [direction,spread,n] of [[out,back,9],[-out,main,7]]){
        for(let i=0;i<n;i++){
          const f=i/(n-1),level=.55+f*.406,near=[side*(legX(level)+.17),.62+h*level,legZ(level)+direction*1.22];
          const far=[side*9.91,.91,z+direction*mix(11.2,spread,f)];
          b.beam(near,far,.133,cable,.127);
          b.beam(far,at(far,near,.055),.27,anchor,.235);
          b.box(far[0],.61,far[2],.56,.69,1.12,trim);
        }
      }
    }
    // Chamfered portal ties cross the course at 18.8/21.7m and at the
    // tower crown. No deck objects occupy the overhead vehicle clearance.
    for(const t of [.55,.931]){
      const y=.62+h*t,z0=legZ(t),half=legX(t),depth=t>.9?1.39:1.08;
      const left=beveled(0,y-.49,z0,half*2+.16,depth,.25),right=beveled(0,y+.49,z0,half*2+.12,depth,.25);
      skin(b,left,right,concrete);b.face(left,edge);b.face(right,lightConcrete);
    }
  }
}

function lifeboat(b,x,y,z){
  const hull=[[-3.42,.09,.25],[-2.89,.73,.62],[-1.72,1.01,.77],[1.85,1.01,.77],[3.04,.73,.62],[3.43,.20,.29]];
  const rows=hull.map(([s,w,h])=>[[x-w*.50,y-.55,z+s],[x-w,y-.13,z+s],[x-w*.94,y+.19,z+s],
    [x-w*.66,y+h,z+s],[x+w*.66,y+h,z+s],[x+w*.94,y+.19,z+s],[x+w,y-.13,z+s],[x+w*.50,y-.55,z+s]]);
  for(let i=1;i<rows.length;i++)skin(b,rows[i-1],rows[i],[0xb24e27,0xee7934,0xed8037,0xf1904a,0xe97b35,0xd6662e,0xa7452c,0x963e27]);
  b.face(rows[0],0xd76e32);b.face(rows.at(-1),0xdd7032);
  for(const side of [-1,1])for(const d of [-1.30,-.29,.73,1.65]){
    const outer=x+side*.954;
    quad(b,[outer,y+.21,z+d-.32],[outer,y+.21,z+d+.32],
      [x+side*.799,y+.55,z+d+.26],[x+side*.799,y+.55,z+d-.28],0x39484b);
  }
}

function ferry(b){
  const x=0,ivory=0xd8d8c7,white=0xe1e0cf,band=0x427b7e,steel=0x7f928f,
    rail=0xbbc6bd,glass=0x48636b,hullBlue=0x365863,boot=0x9c5349;
  // Station-built hull with a raked, flared bow and a squared working
  // transom. The red boot-top straddles the actual local waterline (-1.3).
  const stations=[[-37.8,.14,4.62],[-35.1,2.88,4.46],[-31.6,4.83,4.09],
    [-25.4,6.38,3.68],[-17.2,7.03,3.45],[-3.4,7.24,3.37],[14.5,7.23,3.35],
    [27.1,7.06,3.34],[33.0,6.73,3.36],[35.2,6.31,3.39]];
  const stem=[];
  for(const side of [-1,1]){
    const rows=stations.map(([z,w,top])=>{
      const rake=Math.max(0,(-z-22)/15.8);
      return [[.55,-2.78,2.62],[.84,-1.63,1.52],[.91,-1.08,1.12],
        [.968,.08,.65],[.996,top-.61,.16],[1,top-.40,.09],[1,top,0]]
        .map(([f,y,d])=>[x+side*w*f,y,z+rake*d]);
    });
    stem.push(rows[0]);
    for(let k=1;k<rows.length;k++)for(let j=1;j<rows[k].length;j++)
      quad(b,rows[k-1][j-1],rows[k][j-1],rows[k][j],rows[k-1][j],[boot,boot,hullBlue,hullBlue,0xaeb8a8,band][j-1]);
    for(let i=1;i<stations.length;i++){
      const [za,wa,ya]=stations[i-1],[zz,ww,yy]=stations[i];
      quad(b,[x,ya,za],[x+side*wa,ya,za],[x+side*ww,yy,zz],[x,yy,zz],0x89968f);
    }
    for(let j=0;j<16;j++){
      const z=-17.2+j*2.85,w=z< -3.4?mix(7.03,7.24,(z+17.2)/13.8):z<14.5?7.24:mix(7.23,7.03,(z-14.5)/14.0);
      const xx=x+side*(w+.006),y=2.21;
      const port=Array.from({length:8},(_,k)=>[xx,y+.257*Math.sin(k*TAU/8),z+.257*Math.cos(k*TAU/8)]);
      b.face(port,j%5===1?0x8e9d95:0x344c56);
    }
    // Quarter bulwark, anchor pockets and the short foredeck handrail.
    for(let i=1;i<=3;i++){
      const [za,wa,ya]=stations[i-1],[zz,ww,yy]=stations[i];
      b.beam([x+side*wa,ya+.68,za],[x+side*ww,yy+.68,zz],.092,rail);
      b.beam([x+side*ww,yy,zz],[x+side*ww,yy+.68,zz],.085,rail);
    }
    b.beam([x+side*5.13,2.15,-31.0],[x+side*5.35,2.32,-30.10],.42,0x334a52);
  }
  for(let i=1;i<stem[0].length;i++)
    quad(b,stem[0][i-1],stem[1][i-1],stem[1][i],stem[0][i],[boot,boot,hullBlue,hullBlue,0xaeb8a8,band][i-1]);
  b.beam([x,4.05,-32.48],[x,7.74,-32.16],.14,rail);
  b.box(x,7.25,-32.22,1.83,.086,.11,rail);
  b.light(x,7.83,-32.15,.13,.15,.13,0xffe2b1);
  for(const side of [-1,1]){
    b.cylinder(x+side*2.60,4.15,-30.84,.32,.36,.39,steel,10);
    b.box(x+side*2.60,4.40,-30.85,.83,.15,.43,steel);
  }
  b.face([[x-6.31,3.39,35.2],[x+6.31,3.39,35.2],[x+5.64,-1.50,35.2],[x-5.64,-1.50,35.2]],hullBlue);
  b.box(x,1.13,35.25,6.40,3.42,.14,0x4e676c);
  for(let i=0;i<7;i++)b.box(x-2.82+i*.94,1.13,35.35,.093,3.03,.096,steel);
  for(const side of [-1,1])b.box(x+side*3.32,1.13,35.35,.19,3.55,.16,0xb9c1af);
  // Each deckhouse has clipped front corners. The progressively inset
  // footprints leave real promenade galleries and open stern terraces.
  const decks=[[-25.8,29.4,5.92,3.33,6.10],[-24.5,26.4,5.72,6.10,8.42],[-21.4,20.1,5.18,8.42,10.57]];
  for(let n=0;n<decks.length;n++){
    const [front,aft,w,low,high]=decks[n],mid=(front+aft)/2;
    const bottom=beveled(x,low,mid,w*2,aft-front,2.10),top=beveled(x,high,mid,w*2,aft-front,2.10);
    skin(b,bottom,top,ivory);b.face(top,0xacb4a7);
    const lip=beveled(x,high+.115,mid,w*2+.82,aft-front+.67,2.18);
    skin(b,beveled(x,high-.095,mid,w*2+.82,aft-front+.67,2.18),lip,white);b.face(lip,0x9ba9a2);
    for(const [i,j] of [[7,0],[0,1],[1,2]]){
      const a=bottom[i],c=bottom[j],count=Math.max(1,Math.floor(Math.hypot(c[0]-a[0],c[2]-a[2])/1.50));
      const dx=i===7?-.036:i===1?.036:0;
      for(let k=0;k<count;k++){
        const p=at(a,c,(k+.18)/count),q=at(a,c,(k+.82)/count);
        quad(b,[p[0]+dx,low+1.04,p[2]-.036],[q[0]+dx,low+1.04,q[2]-.036],
          [q[0]+dx,low+1.81,q[2]-.036],[p[0]+dx,low+1.81,p[2]-.036],glass);
      }
    }
    for(const side of [-1,1]){
      const count=Math.floor((aft-front-6.25)/2.46),start=front+3.31;
      for(let i=0;i<count;i++){
        const z=start+i*2.46,lit=(i+3*n)%9===2,xx=x+side*(w+.021);
        b.box(xx,low+1.38,z,.046,.83,n===2?1.77:1.52,lit?0xc9bf98:glass);
        if(lit)b.light(xx+side*.028,low+1.54,z,.04,.19,1.13,0xdccba0);
      }
      // Open deck rails frame the stairs and the aft viewing deck.
      const end=aft-2.12,from=end-10.4,rX=x+side*(w+.31);
      for(const h of [.47,.88])b.box(rX,high+h,(from+end)/2,.057,.061,end-from,rail);
      for(let i=0;i<=5;i++)b.box(rX,high+.44,from+i*(end-from)/5,.061,.86,.060,rail);
    }
  }
  // Forward-facing wheelhouse glazing wraps both wings. The outward rake
  // is in the geometry, so it reads from the incoming driver's rear-quarter view.
  const lower=beveled(x,10.62,-13.55,11.22,11.44,2.17),upper=beveled(x,12.47,-13.88,11.82,12.04,2.30);
  skin(b,lower,upper,0x59717a);
  for(let i=0;i<lower.length;i++){
    const j=(i+1)%lower.length,dx=lower[i][0]-lower[j][0],dz=lower[i][2]-lower[j][2],panes=Math.ceil(Math.hypot(dx,dz)/1.74);
    for(let k=0;k<panes;k++)b.beam(at(lower[i],lower[j],k/panes),at(upper[i],upper[j],k/panes),.125,0xc9d0c2);
  }
  b.face(upper,white);
  const roof=beveled(x,12.76,-13.86,12.51,12.65,2.44);
  skin(b,beveled(x,12.43,-13.86,12.51,12.65,2.44),roof,white);b.face(roof,0xadbaaf);
  b.box(x,10.76,-19.42,7.00,.22,.20,white);
  // A single raked funnel, with a painted belt below the soot-black lip.
  const funnel=[[10.48,8.48,2.18,3.62],[11.32,8.65,2.14,3.48],[14.18,9.49,1.80,2.89],
    [14.65,9.65,1.76,2.81],[15.68,9.93,1.64,2.63]].map(([y,z,w,l])=>ellipse(x,y,z,w,l,16,Math.PI/16));
  for(let i=1;i<funnel.length;i++)skin(b,funnel[i-1],funnel[i],[ivory,0xc3704e,ivory,0x424f52][i-1]);
  b.face(funnel.at(-1),0x343e42);
  for(const z of [9.13,10.66])b.cylinder(x,15.91,z,.59,.65,.57,0x394347,12);
  for(const side of [-1,1]){
    for(const z of [-5.65,3.35]){
      const loc=x+side*6.17;
      lifeboat(b,loc,7.11,z);
      for(const dz of [-2.12,2.12]){
        b.beam([x+side*4.86,8.51,z+dz],[x+side*5.71,9.23,z+dz],.18,steel);
        b.beam([x+side*5.71,9.23,z+dz],[loc,8.97,z+dz],.15,steel);
        b.beam([loc,8.97,z+dz],[loc,7.82,z+dz],.055,0x697a79);
      }
    }
    b.light(x+side*6.10,12.69,-15.26,.17,.19,.35,side<0?0xe18779:0x85c2a9);
  }
  b.beam([x,12.70,-10.82],[x,17.67,-9.18],.23,rail);
  b.beam([x,12.72,-8.13],[x,16.08,-9.67],.16,rail);
  b.box(x,15.62,-9.89,4.72,.11,.20,rail);
  b.cylinder(x,17.81,-9.16,.30,.22,.37,steel,10);
  b.box(x,18.11,-9.16,3.22,.21,.40,white,.13);
  b.beam([x+.54,12.82,-12.8],[x+.54,17.9,-12.32],.060,rail);
  for(const [z,d] of [[-27,-8.8],[24,8.2]]){
    b.cylinder(-11.96,.23,z+d,.34,.38,.72,0x626f6c,10);
    b.beam([x-6.27,3.41,z],[-11.96,.55,z+d],.12,0x968e76);
  }
}

function rock(b,x,y,z,rx,rz,h,phase,colors){
  // Unequal vertices and an off-centre ridge give a natural fracture pattern
  // while the base always reaches below the water surface.
  const n=7,base=[],shoulder=[],top=[];
  for(let i=0;i<n;i++){
    const a=TAU*i/n+phase,r=1+.11*Math.sin(i*4.13+phase*5),u=rx*r*Math.cos(a),v=rz*r*Math.sin(a);
    const y0=.71+.13*Math.sin(3.1*i+phase);
    base.push([x+u*.91,y-h*.32,z+v*.91]);
    shoulder.push([x+u,y+y0*h,z+v]);
    top.push([x+u*.70-rx*.08,y+h*(.85+.09*Math.sin(a*2+.6)),z+v*.65+rz*.065]);
  }
  skin(b,base,shoulder,colors);skin(b,shoulder,top,[colors[1],colors[2],colors[0]]);
  const ridge=[x-rx*.19,y+h,z+rz*.10];
  for(let i=0;i<n;i++)b.face([top[i],top[(i+1)%n],ridge],colors[(i+1)%colors.length]);
}

function keeperHouse(b){
  const x=-6.15,z=4.72,w=4.68,l=6.82,base=1.12,eave=4.13,peak=5.66,
    wall=0xcfc6a9,sill=0xe0d7b9,roof=0x596861,trim=0x747d6e;
  b.box(x,1.01,z,w+.33,.83,l+.32,0x7d8880);
  b.box(x,(base+eave)/2,z,w,eave-base,l,wall);
  b.box(x,1.44,z,w+.08,.39,l+.08,0xa3987e);
  for(const side of [-1,1]){
    const zz=z+side*l/2;
    b.face([[x-w/2,eave,zz],[x+w/2,eave,zz],[x,peak,zz]],wall);
    quad(b,[x,eave+(peak-eave)+.08,z-l/2-.23],[x+side*(w/2+.25),eave-.08,z-l/2-.23],
      [x+side*(w/2+.25),eave-.08,z+l/2+.23],[x,peak+.08,z+l/2+.23],roof);
    b.box(x+side*(w/2+.22),eave-.08,z,.14,.15,l+.51,trim);
  }
  b.box(x,peak+.10,z,.19,.15,l+.52,0x7d8578);
  b.box(x+.94,5.36,z+1.55,.60,2.02,.68,0x9d715e);
  b.box(x+.94,6.40,z+1.55,.78,.21,.85,trim);
  b.box(x+1.02,2.43,z-l/2-.045,.92,2.21,.11,0x536557);
  b.box(x-.99,2.92,z-l/2-.065,1.07,1.17,.105,sill);
  b.light(x-.99,2.92,z-l/2-.13,.80,.94,.058,0xd5ba88);
  b.box(x-.99,2.92,z-l/2-.17,.065,.95,.04,trim);
  for(const d of [-1.54,1.49]){
    b.box(x-w/2-.055,2.94,z+d,.11,1.26,1.20,sill);
    b.box(x-w/2-.12,2.94,z+d,.06,1.01,.94,0x546b69);
    b.box(x-w/2-.16,2.94,z+d,.05,.075,.96,trim);
  }
  b.box(x+1.00,3.69,z-l/2-.51,1.72,.14,.96,roof);
  for(const side of [-1,1])b.box(x+1.0+side*.74,2.46,z-l/2-.86,.082,2.45,.082,trim);
}

function lighthouse(b){
  const stone=[0x737e79,0x879087,0x697670,0x90978a],ivory=0xe0ddc9,
    oxide=0xc16b57,iron=0x506b68,dark=0x415552;
  // Broad low headland underneath the tower, with isolated wave-worn
  // boulders breaking up the waterline on both approaches.
  rock(b,-1.9,-1.82,1.6,8.9,10.1,3.42,.36,stone);
  rock(b,-6.05,-1.63,5.6,5.75,7.3,2.73,1.17,stone);
  for(const [x,z,rx,rz,h,a] of [[-5.6,-8.2,3.2,3.7,2.45,.14],[.6,-9.9,3.7,3.62,2.01,.89],
    [6.2,-5.1,4.6,3.4,2.36,.54],[8.6,.3,3.6,4.3,2.18,1.27],[6.3,8.0,3.4,3.5,2.54,.65],
    [-9.6,9.0,2.83,2.70,2.06,1.31],[-2.4,11.3,2.6,2.6,1.88,.22]]){
    rock(b,x,-1.74,z,rx,rz,h,a,stone);
  }
  // The stone mole bends out into the water. Large pitching stones line
  // its seaward shoulder, and the top is a narrow pedestrian causeway.
  const mole=[[-12.2,-30.4],[-8.62,-20.2],[-4.45,-8.32],[.52,4.83],[6.21,16.81],[13.73,29.07]];
  const left=[],right=[];
  for(let i=0;i<mole.length;i++){
    const [x,z]=mole[i],[ax,az]=mole[Math.max(0,i-1)],[bx,bz]=mole[Math.min(mole.length-1,i+1)];
    const d=Math.hypot(bx-ax,bz-az),nx=(bz-az)/d,nz=-(bx-ax)/d;
    left.push([x-nx*1.16,1.13,z-nz*1.16]);right.push([x+nx*1.16,1.13,z+nz*1.16]);
  }
  for(let i=1;i<mole.length;i++){
    quad(b,left[i-1],left[i],right[i],right[i-1],0xa4a99a);
    for(const [edge,side] of [[left,-1],[right,1]]){
      const lower=p=>[p[0]+side*.78,-1.74,p[2]];
      quad(b,edge[i-1],edge[i],lower(edge[i]),lower(edge[i-1]),0x777f76);
    }
    const [a,c]=[mole[i-1],mole[i]];
    for(let j=0;j<3;j++){
      const t=(j+.17)/3;
      rock(b,mix(a[0],c[0],t)+1.73,-1.86,mix(a[1],c[1],t),1.54+(i%2)*.31,2.03,2.62,.19*i+.44*j,stone);
    }
  }
  keeperHouse(b);
  b.cylinder(0,1.49,0,3.41,3.38,.91,0x8d9284,16);
  b.cylinder(0,2.13,0,3.09,2.97,.51,0xb5b5a1,20);
  const bands=[[2.36,2.76],[4.26,2.64],[7.43,2.51],[10.78,2.38],[14.10,2.25],[17.38,2.12],[20.05,2.00]];
  for(let i=1;i<bands.length;i++){
    const [y0,r0]=bands[i-1],[y1,r1]=bands[i];
    b.cylinder(0,(y0+y1)*.5,0,r0,r1,y1-y0,[ivory,ivory,oxide,ivory,oxide,ivory][i-1],28);
  }
  b.cylinder(0,2.54,0,2.87,2.79,.26,0xc6c7b3,28);
  const shaftRadius=y=>2.76-(y-2.36)*.043;
  function opening(a,y,w,h,offset,c){
    const ca=Math.cos(a),sa=Math.sin(a),tx=-sa,tz=ca;
    const vertex=(s,k)=>{const r=shaftRadius(y+k)+offset;
      return [r*ca+s*tx,y+k,r*sa+s*tz];};
    quad(b,vertex(-w/2,-h/2),vertex(w/2,-h/2),vertex(w/2,h/2),vertex(-w/2,h/2),c);
  }
  for(const [a,y] of [[-2.37,3.62],[-1.86,6.38],[-2.51,9.33],[-1.82,12.70],[-2.58,16.10],[-1.98,18.86]]){
    const door=y<4;
    opening(a,y,door?1.32:.69,door?2.39:1.06,.042,door?0xb5b3a3:0xb3b3a6);
    opening(a,y-.022,door?1.02:.425,door?2.12:.80,.066,door?0x52695f:0x4a6364);
  }
  for(let i=0;i<4;i++)b.box(-2.34-i*.38,1.36+i*-.11,-1.55-i*.26,.80,.40,1.25,stone[1],-.56);
  // Gallery, cantilever brackets and a glazed twelve-sided lantern.
  b.cylinder(0,20.12,0,2.07,2.59,.48,ivory,28);
  b.cylinder(0,20.46,0,2.72,2.72,.24,iron,28);
  for(let i=0;i<16;i++){
    const a=i*TAU/16,c=(i+1)*TAU/16;
    const p=(t,y,r)=>[r*Math.cos(t),y,r*Math.sin(t)];
    b.beam(p(a,20.55,2.59),p(a,21.66,2.59),.077,iron);
    for(const y of [21.08,21.64])b.beam(p(a,y,2.59),p(c,y,2.59),.071,iron);
    if(i%2===0)b.beam(p(a,19.60,1.99),p(a,20.38,2.60),.17,0xbabda9);
  }
  b.cylinder(0,20.94,0,1.79,1.69,.71,ivory,16);
  const frame=12,rad=1.64,y0=21.28,y1=24.04;
  const lower=ellipse(0,y0,0,rad,rad,frame,Math.PI/12),upper=ellipse(0,y1,0,rad,rad,frame,Math.PI/12);
  for(let i=0;i<frame;i++){
    const j=(i+1)%frame,a=(i+.5)*TAU/frame+Math.PI/12;
    b.beam(lower[i],upper[i],.100,dark);
    b.beam(lower[i],lower[j],.104,iron);b.beam(upper[i],upper[j],.115,iron);
    if(Math.cos(a)+Math.sin(a)>.32)quad(b,lower[i],lower[j],upper[j],upper[i],0x58716e);
  }
  // Stepped Fresnel profile surrounds a small warm source. The open
  // landward glazing lets it read in silhouette from the track.
  b.cylinder(0,21.50,0,.61,.43,.43,iron,14);
  b.light(0,22.54,0,.87,1.49,.87,0xffedab);
  for(let i=0;i<7;i++){
    const r=.55+.27*Math.sin((i+.5)*Math.PI/7),yy=21.82+i*.205;
    b.cylinder(0,yy,0,r*.80,r,.14,0xe4c780,20);
    b.cylinder(0,yy+.093,0,r,r*.82,.057,0xf5d894,20);
    if(i>0&&i<6)for(const a of [-2.72,-2.16,-1.60,-1.04]){
      const d=r+.018;
      b.light(d*Math.cos(a),yy+.056,d*Math.sin(a),.34,.077,.058,0xffe8a4,Math.PI/2-a);
    }
  }
  b.cylinder(0,24.11,0,1.96,1.99,.22,iron,24);
  b.cylinder(0,24.51,0,2.10,1.51,.60,0x5d7971,24);
  b.cylinder(0,25.35,0,1.51,.24,1.10,0x69847a,24);
  b.cylinder(0,25.99,0,.34,.19,.24,iron,16);
  b.beam([0,26.05,0],[0,27.87,0],.077,dark);
  b.beam([-.60,27.18,-.13],[.64,27.18,.13],.066,iron);
  b.face([[.22,27.18,.045],[.66,27.46,.145],[.72,27.02,.15]],iron);
}

export function addCoastLandmark(id,b){
  if(id==='bridge')bridge(b);
  else if(id==='ferry')ferry(b);
  else if(id==='lighthouse')lighthouse(b);
}

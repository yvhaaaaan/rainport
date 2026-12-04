import {gt27Meshes} from './car-geometry.mjs';
import {rallyWheelFace} from './rally-wheel.mjs';

const smooth=(lo,hi,x)=>{
  const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
};
const bell=(x,width)=>Math.exp(-(x*x)/(width*width));
const originals=new Map();
function materialIds(name){
  if(!originals.has(name)){
    const raw=atob(gt27Meshes[name][0]);
    originals.set(name,Uint8Array.from({length:raw.length/10},(_,i)=>raw.charCodeAt(i*10+9)));
  }
  return originals.get(name);
}

// Keep the axles and cockpit hard points. Roll each fender crown into the door
// and undercut the tail corners so that the rear elevation has real depth.
function skin(x,y,z){
  const a=Math.abs(x),side=Math.sign(x);
  const haunch=.083*bell(z+1.40,.70)+.040*bell(z-1.36,.52);
  const flank=smooth(.59,.91,a)*smooth(.10,.44,y);
  const canopy=smooth(.69,1.20,y);
  const dx=side*(haunch*flank-.036*bell(z+.04,.63)*bell(y-.40,.17)*smooth(.64,.90,a))
    -x*.058*canopy;
  // Carry the wheel crown well inboard across the bonnet rather than leaving
  // the tire beside a flat hood. The outer edge keeps its wheel clearance.
  const crown=bell(z-1.37,.37);
  const bonnet=.066*bell(z-1.39,.58)*(1-smooth(.32,.92,a))
    +.136*crown*(smooth(.19,.72,a)-smooth(.67,.86,a))
    -.092*crown*smooth(.71,.88,a)*smooth(.59,.79,y);
  const dy=haunch*.83*smooth(.56,.87,a)*smooth(.37,.68,y)-.074*canopy
    +bonnet*smooth(.39,.55,y);
  const corner=smooth(1.74,2.31,-z);
  const dz=corner*(.13*smooth(.52,1.00,a)+.105*bell(y-.36,.16)*(1-smooth(.73,.99,a)))
    -.089*smooth(1.88,2.30,z)*bell(y-.295,.108);
  return [x+dx,y+dy,z+dz];
}

export function sculptGtBody(T,geometry,name){
  const ids=materialIds(name),pos=geometry.attributes.position,normal=geometry.attributes.normal;
  const index=geometry.index.array,faces=[];
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2],mat=ids[a];
    const x=Math.abs((pos.getX(a)+pos.getX(b)+pos.getX(c))/3);
    const y=(pos.getY(a)+pos.getY(b)+pos.getY(c))/3,z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
    const wheel=name==='rival'&&x>.72&&Math.min(Math.hypot(y-.353,z-1.36),Math.hypot(y-.353,z+1.40))<.37;
    if(!wheel){
      if(mat===8||mat===9)continue;
      if(mat===1&&x>.9&&y>.29&&y<.53&&z>-.113&&z<.163)continue; // die-cut door numbers
      if(z>1.05&&z<1.73&&x>.68&&y>.59&&[1,5,14].includes(mat))continue;
      if(z>1.08&&z<1.62&&x>.23&&x<.53&&y>.50&&[1,5,14].includes(mat))continue;
      if(z>1.73&&x>.6&&y>.43&&[1,3,10,14].includes(mat))continue;
      if(z>2.22&&y>.185&&y<.398&&x<.63&&[5,14].includes(mat))continue;
      if(mat!==0&&z<-2.095&&y<.59)continue; // replaced by the recessed fascia and diffuser
      if(mat===0&&x<.54&&y>.58&&y<.747&&z>-1.30&&z<.83)continue; // painted panel under the glazing
    }
    faces.push(a,b,c);
  }
  geometry.setIndex(faces);
  const transform=new T.Matrix3(),n=new T.Vector3(),eps=.001;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    if(name==='rival'&&(ids[i]===6||ids[i]===7||ids[i]===12||
        (Math.abs(x)>.73&&Math.min(Math.hypot(y-.353,z-1.36),Math.hypot(y-.353,z+1.40))<.36)))continue;
    const p=skin(x,y,z),alongX=skin(x+eps,y,z),alongY=skin(x,y+eps,z),alongZ=skin(x,y,z+eps);
    // Preserve the authored split normals along the door shutlines and rolled arch lips.
    transform.set(alongX[0]-p[0],alongY[0]-p[0],alongZ[0]-p[0],
      alongX[1]-p[1],alongY[1]-p[1],alongZ[1]-p[1],
      alongX[2]-p[2],alongY[2]-p[2],alongZ[2]-p[2]).invert().transpose();
    n.fromBufferAttribute(normal,i).applyMatrix3(transform).normalize();
    pos.setXYZ(i,...p);normal.setXYZ(i,n.x,n.y,n.z);
  }
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}

// Surface coefficients follow the GT material shader. The third channel
// selects lacquer, a normal surface, or an energized headlight/brake lens.
const finishes={
  body:[0x258d82,.52,.24,0],carbon:[0x242a2d,.13,.61],edge:[0x484e51,.38,.49],
  vent:[0x141a1c,.10,.70],mesh:[0x353c3f,.43,.52],smoke:[0x3b1116,.31,.23],
  lens:[0x8c1118,.24,.24],tail:[0xfe2732,.08,.21,1],lamp:[0xf0f8fb,.15,.18,2/3],
  optic:[0x20303b,.50,.19],opticalGlass:[0x728993,.52,.14],aluminum:[0x909998,.78,.37],titanium:[0x68645c,.79,.40],caliper:[0x923b2b,.41,.42],
  graphite:[0x505658,.66,.39],spoke:[0x677071,.72,.33],hub:[0x373d40,.71,.42]
};
function builder(T){
  const positions=[],colors=[],surfaces=[],triangles=[];
  const palette=Object.fromEntries(Object.entries(finishes).map(([k,[col,metal,rough,code=1/3]])=>
    [k,[new T.Color(col),[rough,metal,code]]]));
  function vertex(p,mat){
    const i=positions.length/3,[c,s]=palette[mat];
    positions.push(...p);colors.push(c.r,c.g,c.b);surfaces.push(...s);return i;
  }
  function grid(rows,mat){
    const ix=rows.map(row=>row.map(p=>vertex(p,mat)));
    for(let j=1;j<ix.length;j++)for(let k=1;k<ix[j].length;k++){
      const a=ix[j-1][k-1],b=ix[j-1][k],c=ix[j][k],d=ix[j][k-1];
      triangles.push(a,b,c,a,c,d);
    }
  }
  function panel(points,mat){
    const ids=points.map(p=>vertex(p,mat));
    for(let i=1;i<ids.length-1;i++)triangles.push(ids[0],ids[i],ids[i+1]);
  }
  function geometry(name){
    const g=new T.BufferGeometry();g.name=name;
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('gtSurface',new T.Float32BufferAttribute(surfaces,3));
    g.setIndex(triangles);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
  return {grid,panel,geometry};
}
const circle=(count,fn)=>Array.from({length:count+1},(_,i)=>fn(i*2*Math.PI/count));

// Sample the deformed lacquer. Each lens and extractor follows the actual
// double curvature of the front clip, including the rounding at the nose.
let bonnetSurface;
function bonnetHeight(x,z){
  if(!bonnetSurface){
    bonnetSurface=new Map();
    const [v,f]=gt27Meshes.Chassis.map(s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
    const vb=new DataView(v.buffer),ib=new DataView(f.buffer);
    const point=i=>skin(...[0,2,4].map(j=>vb.getInt16(i*10+j,true)/1000));
    for(let i=0;i<f.length;i+=6){
      const tri=[0,2,4].map(j=>ib.getUint16(i+j,true));
      if(v[tri[0]*10+9]!==0)continue;
      const pts=tri.map(point);
      if(!pts.every(([xx,y,zz])=>xx>-.05&&y>.37&&zz>.68))continue;
      const xs=pts.map(p=>p[0]*8),zs=pts.map(p=>p[2]*8);
      for(let a=Math.floor(Math.min(...xs));a<=Math.floor(Math.max(...xs));a++)
        for(let b=Math.floor(Math.min(...zs));b<=Math.floor(Math.max(...zs));b++){
          const key=a+':'+b;if(!bonnetSurface.has(key))bonnetSurface.set(key,[]);bonnetSurface.get(key).push(pts);
        }
    }
  }
  let y=-1;
  for(const [a,b,c] of bonnetSurface.get(Math.floor(x*8)+':'+Math.floor(z*8))||[]){
    const det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    if(Math.abs(det)<1e-7)continue;
    const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/det;
    const v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/det;
    if(u>=-.001&&v>=-.001&&u+v<=1.001)y=Math.max(y,u*a[1]+v*b[1]+(1-u-v)*c[1]);
  }
  return y<0?.478+(2.02-z)*.17:y;
}

// The plate and flames keep their mounting points. Loft each lens around the
// corners and give its bezel, light pipe and vent tunnel separate cross sections.
export function gtRearBodywork(T){
  const {grid,panel,geometry}=builder(T);
  const rearZ=x=>-2.333+.18*smooth(.73,1.00,Math.abs(x))+.085*smooth(.54,1.0,Math.abs(x));
  for(const s of [-1,1]){
    // Close the outer door pressing against the base of the frameless glass.
    // The window line rises towards the C-pillar, so the reveal changes depth
    // along the door rather than leaving a horizontal gap into the cockpit.
    const sill=[[-.87,.673,.748,.976,.677],[-.82,.669,.743,.973,.681],
      [-.60,.657,.749,.959,.681],[-.28,.656,.751,.934,.676],[-.04,.658,.747,.927,.670],
      [.08,.659,.746,.928,.667],[.28,.678,.724,.934,.661],[.52,.718,.698,.946,.655],
      [.713,.737,.671,.951,.647],[.81,.747,.657,.948,.637],[.85,.752,.652,.943,.637]];
    const shoulder=sill.map(([z,x,y,edge,h])=>[
      skin(s*(x-.012),y+.001,z),skin(s*(x+.010),y+.002,z),skin(s*(x+.034),y-.009,z),
      skin(s*(x*.42+edge*.58),h+(y-h)*.66,z),skin(s*(edge-.029),h+.022,z),skin(s*edge,h-.006,z)]);
    for(let k=0;k<shoulder[0].length-1;k++)
      grid(shoulder.map(row=>[row[k],row[k+1]]),k===0?'carbon':'body');
    const tail=(x,y,d=0)=>[s*x,y,rearZ(x)+d];
    // Return the bumper skin behind the wrapped lamp and the outer duct.
    // This closes the view through to the undertray at low oblique angles.
    const back=[0,.44,.65,.77,.87,.96,1.00];
    grid(back.map(x=>[tail(x,.155,.080),tail(x,.325,.076),tail(x,.408,.080)]),'carbon');
    grid(back.map(x=>[tail(x,.402,.082),tail(x,.490,.073),tail(x,.568,.080)]),'body');
    const sections=[
      [.18,.516,.551],[.24,.507,.562],[.37,.495,.573],[.57,.495,.585],
      [.73,.506,.598],[.85,.526,.608],[.94,.544,.605],[.995,.562,.599]
    ];
    const rail=(lower,upper,depth,mat)=>grid(sections.map(([x,l,h])=>
      [tail(x,l+(h-l)*lower,depth),tail(x,l+(h-l)*upper,depth)]),mat);
    grid(sections.map(([x,l,h])=>[tail(x,h+.010,.025),tail(x,h+.009,-.002),tail(x,h,-.012)]),'body');
    rail(0,1,-.009,'smoke');rail(.36,.84,-.017,'lens');rail(.55,.75,-.021,'tail');
    grid(sections.map(([x,l])=>[tail(x,l,-.009),tail(x,l-.012,.010),tail(x,l+.007,.045)]),'edge');
    for(let j=0;j<5;j++){
      const x=.55+j*.058,y=.514+j*.004;
      panel([tail(x,y,-.014),tail(x+.030,y+.004,-.014),tail(x+.030,y+.010,-.014),tail(x,y+.006,-.014)],'lens');
    }
    // A deep, painted shoulder flows around a black radiator opening above the floor.
    const rim=[[.13,.327],[.40,.333],[.67,.365],[.87,.397],[.95,.432]];
    grid(rim.map(([x,y])=>[tail(x,y+.040,.004),tail(x,y+.016,-.008),tail(x,y,-.005),tail(x,y-.020,.045)]),'body');
    const throat=[[0,.15,.306],[.27,.152,.320],[.48,.17,.342],[.65,.214,.36],[.82,.266,.387],[.90,.30,.405]];
    grid(throat.map(([x,l,h])=>[tail(x,l,.038),tail(x,h,.038)]),'vent');
    for(const [x,l,h] of throat.slice(1,-1)){
      grid([[tail(x,l,.033),tail(x+.011,l,.028)],[tail(x+.018,h,.028),tail(x+.025,h,.031)]],'mesh');
    }
    for(let j=1;j<4;j++)grid(throat.map(([x,l,h])=>{
      const y=l+(h-l)*j/4;return [tail(x,y,.014),tail(x,y+.006,.013)];}),'mesh');
    const floor=[[0,.15,-2.36],[.28,.14,-2.36],[.53,.16,-2.34],[.72,.20,-2.30],[.91,.225,-2.21],[.99,.23,-2.10]];
    grid(floor.map(([x,y,z])=>[[s*x,y+.10,z+.40],[s*x,y+.035,z+.12],[s*x,y,z],[s*x,y-.018,z+.006]]),'carbon');
    for(const [x,height,z] of [[.19,.098,-2.35],[.54,.115,-2.34],[.80,.112,-2.24]]){
      const fin=[[s*x,.095,z],[s*x,.095,z+.16],[s*x,.165,z+.39],[s*x,.245,z+.45],[s*x,.095+height,z+.015]];
      const other=fin.map(([xx,y,zz])=>[xx+s*.012,y,zz]);panel(fin,'carbon');panel(other,'carbon');grid([fin,other],'edge');
    }
    // Double-walled rolled titanium exhaust tip with a dark, recessed bore.
    const pipe=(rx,ry,z)=>circle(28,a=>[s*.42+rx*Math.cos(a),.245+ry*Math.sin(a),z]);
    grid([pipe(.068,.049,-2.285),pipe(.072,.052,-2.35),pipe(.068,.048,-2.361)],'titanium');
    grid([pipe(.068,.048,-2.361),pipe(.060,.041,-2.361)],'aluminum');
    grid([pipe(.060,.041,-2.361),pipe(.051,.036,-2.296)],'hub');panel(pipe(.051,.036,-2.296).slice(0,-1),'vent');
    // One continuous smoked light housing: two recessed optical elements
    // share the curved cover, with a short L-shaped running light at its nose.
    const hood=(x,z,lift)=>[s*x,bonnetHeight(x,z)+lift,z];
    const opticRows=[[1.76,.842,.876],[1.81,.784,.902],[1.90,.705,.906],
      [2.01,.636,.873],[2.12,.585,.836],[2.19,.555,.778],[2.23,.585,.704]];
    const lensRows=opticRows.map(([z,l,r])=>Array.from({length:7},(_,i)=>hood(l+(r-l)*i/6,z,.023)));
    grid(lensRows,'optic');
    for(const side of [0,6])grid(lensRows.map(row=>[row[side],[row[side][0],row[side][1]-.019,row[side][2]]]),'edge');
    grid(opticRows.slice(1).map(([z,l,r])=>[hood(r-.011,z,.027),hood(r-.025,z,.031)]),'lamp');
    grid([[hood(.579,2.201,.030),hood(.586,2.211,.031)],[hood(.654,2.203,.030),hood(.657,2.216,.031)],
      [hood(.751,2.19,.030),hood(.754,2.203,.031)]],'lamp');
    for(const [x,z,r] of [[.710,2.071,.056],[.809,1.94,.045]]){
      const optic=(rad,lift)=>circle(20,a=>hood(x+rad*Math.cos(a),z-rad*.87*Math.sin(a),lift));
      grid([optic(r,.026),optic(r*.94,.035),optic(r*.72,.034)],'graphite');
      grid([optic(r*.72,.035),optic(r*.46,.040),optic(r*.18,.044)],'opticalGlass');
      panel(optic(r*.18,.044).slice(0,-1),'optic');
    }
    const extract=[[1.12,.30,.47],[1.16,.289,.52],[1.32,.308,.515],[1.49,.34,.478],[1.57,.36,.446]];
    grid(extract.map(([z,l,r])=>[hood(l,z,.011),hood((l+r)/2,z,.013),hood(r,z,.012)]),'vent');
    for(const [z,l,r] of extract.slice(1,-1))
      grid([[hood(l+.014,z,.015),hood(r-.010,z,.018)],[hood(l+.018,z+.031,.020),hood(r-.015,z+.029,.024)]],'mesh');
    // Front brake duct: its tapered tunnel follows the wrap of the bumper.
    const inlet=[[.590,2.374,.238,.288],[.638,2.372,.222,.322],[.723,2.338,.215,.359],
      [.798,2.304,.229,.374],[.850,2.248,.258,.374],[.872,2.212,.293,.360]];
    grid(inlet.map(([x,z,l,h])=>[[s*x,l,z-.021],[s*x,h,z-.021]]),'vent');
    grid(inlet.map(([x,z,l,h])=>[[s*x,h-.022,z-.021],[s*x,h,z+.002],[s*x,h+.010,z+.005]]),'carbon');
    grid(inlet.map(([x,z,l])=>[[s*x,l,z+.004],[s*x,l+.013,z+.001],[s*x,l+.025,z-.02]]),'edge');
    for(const t of [.31,.63])grid(inlet.slice(1,-1).map(([x,z,l,h])=>[[s*x,l+t*(h-l),z-.012],[s*x,l+t*(h-l)+.008,z-.007]]),'mesh');
    // A deep radiator throat below the overhanging bumper replaces the old
    // freestanding silver bars. Hexagonal cells sit well behind its rolled edge.
    const radiator=[[0,.182,.376],[.18,.183,.374],[.36,.188,.370],[.495,.192,.361],
      [.55,.200,.335],[.587,.216,.286],[.605,.235,.248]];
    const front=(x,y,d)=>[s*x,y,2.379-.023*(x/.61)**2+d];
    grid(radiator.map(([x,l,h])=>[front(x,l,-.016),front(x,h,-.016)]),'vent');
    grid(radiator.map(([x,l,h])=>[front(x,h-.016,-.014),front(x,h,.010),front(x,h+.012,.011)]),'carbon');
    grid(radiator.map(([x,l])=>[front(x,l,.010),front(x,l+.009,.011),front(x,l+.019,-.014)]),'edge');
    for(let j=0;j<4;j++)for(let k=0;k<15;k++){
      const x=.015+k*.039+(j%2)*.0195,y=.214+j*.036;
      if(x>.52-.032*j)continue;
      const hex=r=>Array.from({length:7},(_,i)=>{
        const a=Math.PI*(i/3+.5);return front(x+r*Math.cos(a),y+r*Math.sin(a),-.011);});
      grid([hex(.022),hex(.0192)],'mesh');
    }
    // The caliper mounts to the upright. Only the disc and forged wheel rotate.
    for(const axle of [-1.40,1.36]){
      const direction=axle>0?-1:1,baseZ=axle+direction*.168;
      const outline=[[-.049,-.086],[-.063,-.041],[-.057,.057],[-.022,.096],[.024,.090],[.048,.041],[.047,-.051],[.012,-.082]];
      const section=x=>outline.map(([dz,dy])=>[s*x,.353+dy,baseZ+direction*dz]);
      const inner=section(.942),outer=section(.977);
      panel(outer,'caliper');grid([[...inner,inner[0]],[...outer,outer[0]]],'caliper');
    }
  }
  return geometry('GT27 rear valance');
}

// Keep the interchangeable tire carcass, drilled disc and caliper from the
// fitted part. Its replacement rim has open spoke pockets all the way through.
function wheelFace(T,rain){
  const {grid,panel,geometry}=builder(T);
  const rim=(x,r,count=56)=>circle(count,a=>[x,r*Math.cos(a),r*Math.sin(a)]);
  grid([rim(.142,.274),rim(.150,.269),rim(.151,.261),rim(.147,.257)],'aluminum');
  grid([rim(.147,.257),rim(.140,.249),rim(.118,.246),rim(.065,.241),rim(-.098,.247)],'graphite');
  grid([rim(.147,.252),rim(.145,.248)],'spoke');
  // The spokes grow out of a deep centre bell, with a straight milled face
  // and concave shoulders. A narrow gap separates the two arms at the rim.
  const point=(x,r,a)=>[x,r*Math.cos(a),r*Math.sin(a)];
  const beam=(stations,angle)=>{ // radius, centre angle, half-width, face depth
    const rows=stations.map(([r,t,w,x])=>{
      const a=angle+t;
      return [point(x-.031,r,a-w),point(x-.007,r,a-w),
        point(x,r,a-w*.58),point(x+.002,r,a+w*.58),point(x-.007,r,a+w),point(x-.031,r,a+w)];
    });
    for(let k=0;k<rows[0].length-1;k++)grid(rows.map(row=>[row[k],row[k+1]]),k===2?'spoke':'graphite');
  };
  const spokes=rain?7:5;
  for(let i=0;i<spokes;i++){
    const a=2*Math.PI*i/spokes;
    beam([[.050,0,.24,.116],[.080,.012,.19,.121],[.145,.033,.080,.132]],a);
    for(const sign of [-1,1])beam([[.116,.023+sign*.035,.070,.127],
      [.164,.045+sign*.095,.055,.136],[.216,.054+sign*.126,.037,.147],
      [.254,.041+sign*.145,.030,.143]],a);
  }
  grid([rim(.101,.062),rim(.119,.069),rim(.126,.057),rim(.126,.046)],'graphite');
  grid([rim(.127,.046),rim(.137,.043),rim(.139,.038)],'aluminum');
  grid([rim(.135,.036,6),rim(.150,.033,6),rim(.155,.026,6)],'titanium');
  panel(rim(.155,.026,6).slice(0,-1),'hub');panel(rim(.156,.011,20).slice(0,-1),'edge');
  return geometry('GT forged rim');
}

function wingSkin(T,highDownforce){
  const {grid,panel,geometry}=builder(T);
  const span=highDownforce?1.086:.904,sections=[],profile=[
    [.208,0],[.198,.010],[.140,.017],[.040,.024],[-.075,.036],
    [-.170,.052],[-.193,.055],[-.188,.045],[-.10,.024],[.022,.006],[.14,-.012],[.200,-.009],[.208,0]
  ];
  for(let i=0;i<=20;i++){
    const u=i/10-1,x=u*span,tip=u*u;
    sections.push(profile.map(([z,y])=>[x,.29-.013*tip+y*(highDownforce?1.15:.85),z*(1-.10*tip)-.05*tip]));
  }
  grid(sections,'carbon');
  for(const s of [-1,1]){
    const stations=[[.000,-.135,.105],[.020,-.140,.104],[.065,-.132,.034],
      [.168,-.099,-.014],[.251,-.075,-.003],[.306,-.050,.055]];
    const bracket=stations.map(([y,back,front])=>[
      [s*.518,y,back],[s*.538,y,back],[s*.538,y,front],[s*.518,y,front],[s*.518,y,back]]);
    for(let k=0;k<4;k++)grid(bracket.map(row=>[row[k],row[k+1]]),'graphite');
    const foot=[[s*.48,.006,-.17],[s*.57,.006,-.17],[s*.57,.006,.13],[s*.48,.006,.13]];
    panel(foot,'carbon');
    const x=span*s;
    const plate=[[-.254,.413],[-.210,.430],[.102,.366],[.188,.315],[.154,.284],[.030,.273],[-.167,.268],[-.241,.293]];
    const left=plate.map(([z,y])=>[x,y,z]),right=left.map(([xx,y,z])=>[xx+s*.014,y,z]);
    panel(left,'carbon');panel(right,'carbon');grid([[...left,left[0]],[...right,right[0]]],'edge');
    for(const [y,z] of [[.325,-.138],[.306,.062]])panel(circle(8,a=>[x+s*.016,y+.007*Math.cos(a),z+.007*Math.sin(a)]).slice(0,-1),'aluminum');
  }
  return geometry('GT airfoil');
}

// The touring wheel carries short, rounded magnesium spokes in a stepped
// polished rim. The prototype uses a shallow turbine face with open cooling slots.
function competitionRim(T,type,rain){
  const {grid,panel,geometry}=builder(T);
  const point=(x,r,a)=>[x,r*Math.cos(a),r*Math.sin(a)];
  const ring=(x,r,n=48)=>circle(n,a=>point(x,r,a));
  grid([ring(-.098,.243),ring(.082,.242),ring(.125,.234)],'graphite');
  if(type==='classic'){
    grid([ring(.125,.216),ring(.132,.225),ring(.132,.239),ring(.143,.243),
      ring(.146,.255),ring(.153,.259),ring(.145,.272)],'aluminum');
    const n=rain?10:8;
    for(let i=0;i<n;i++){
      const a=2*Math.PI*i/n;
      const spoke=[[.066,.110,.32],[.094,.129,.24],[.145,.136,.15],[.201,.128,.095],[.229,.126,.12]];
      const rows=spoke.map(([r,x,w])=>[-1,-.8,-.45,0,.45,.8,1].map(t=>
        point(x-.030*t*t,r,a+t*w)));
      grid(rows,'titanium');
    }
    grid([ring(.105,.092),ring(.124,.082),ring(.127,.035),ring(.136,.029)],'titanium');
    for(let i=0;i<4;i++){
      const a=(i+.5)*Math.PI/2;
      const lug=(x,r)=>circle(6,b=>[x,.057*Math.cos(a)+r*Math.cos(b),.057*Math.sin(a)+r*Math.sin(b)]);
      grid([lug(.124,.012),lug(.142,.010)],'aluminum');panel(lug(.142,.010).slice(0,-1),'edge');
    }
    panel(ring(.136,.029,24).slice(0,-1),'hub');
  }else{
    grid([ring(.121,.244),ring(.145,.254),ring(.149,.269),ring(.136,.273)],'graphite');
    const n=rain?14:12, pitch=2*Math.PI/n;
    for(let i=0;i<n;i++){
      const start=i*pitch;
      const blade=[[.063,.156,.00,.95],[.123,.151,.13,.84],[.191,.142,.30,.76],[.248,.131,.45,.67]];
      const rows=blade.map(([r,x,s,w])=>[point(x-.015,r,start+s*pitch),point(x,r,start+(s+.1)*pitch),
        point(x+.001,r,start+(s+w-.07)*pitch),point(x-.008,r,start+(s+w)*pitch)]);
      grid(rows.map(v=>v.slice(1)),'graphite');grid(rows.map(v=>v.slice(0,2)),'spoke');
    }
    grid([ring(.131,.073),ring(.152,.070),ring(.158,.055),ring(.157,.037)],'hub');
    grid([ring(.145,.036,6),ring(.166,.034,6),ring(.172,.028,6)],'titanium');
    panel(ring(.172,.028,6).slice(0,-1),'hub');
  }
  return geometry(type+' competition rim');
}

const partsByType={gt:new WeakMap(),rally:new WeakMap(),classic:new WeakMap(),prototype:new WeakMap()};
export function gtCompetitionPart(T,base,type='gt'){
  const partCache=partsByType[type];
  if(partCache.has(base))return partCache.get(base);
  const name=base.name,wheel=name==='RoadWheel'||name==='RainWheel';
  if(!wheel&&name!=='SprintWing'&&name!=='AeroWing')return base;
  if(!wheel){
    if(type==='rally'||type==='classic')return base;
    const wing=wingSkin(T,name==='AeroWing');wing.name=name;partCache.set(base,wing);return wing;
  }
  const rain=name==='RainWheel';
  const extra=type==='gt'?wheelFace(T,rain):type==='rally'?rallyWheelFace(T,rain):competitionRim(T,type,rain);
  const ids=materialIds(name),p=base.attributes.position,index=base.index.array,faces=[];
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2],mat=ids[a];
    if(mat===4||mat===5||mat===9)continue;
    faces.push(a,b,c);
  }
  const result=new T.BufferGeometry();result.name=name;
  for(const attribute of ['position','normal','color','gtSurface']){
    const values=[];
    for(const a of [base.attributes[attribute],extra.attributes[attribute]])
      for(let i=0;i<a.count;i++)values.push(a.getX(i),a.getY(i),a.getZ(i));
    result.setAttribute(attribute,new T.Float32BufferAttribute(values,3));
  }
  for(const i of extra.index.array)faces.push(p.count+i);
  result.setIndex(faces);result.computeBoundingSphere();extra.dispose();
  partCache.set(base,result);return result;
}

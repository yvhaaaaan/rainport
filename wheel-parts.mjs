import {makePartBuilder} from './part-tooling.mjs';

const turn=2*Math.PI;
const radial=(x,r,a)=>[x,r*Math.cos(a),r*Math.sin(a)];
const alloy=[0xb6bec0,.28,.77], lip=[0xd1d4cf,.23,.79], barrel=[0x51595b,.45,.60];
const rotor=[0x747571,.48,.66], brakeBell=[0x4b5252,.46,.55], center=[0x42494d,.36,.72];
const machined=[0x999b91,.39,.72],slot=[0x363b3c,.63,.40];
const rubber=[0x2e3030,.82,.01], tread=[0x323435,.84,.01], groove=[0x202222,.90,.01];
const hardware={
  gt:       {recess:.010,lugs:0,face:[0xa5afaf,.32,.68],flank:[0x576164,.43,.55]},
  rally:    {recess:.000,lugs:5,face:[0xd7d7c6,.38,.32],flank:[0x969a8d,.46,.37]},
  classic:  {recess:.022,lugs:4,face:[0xab9b81,.34,.69],flank:[0x756e60,.42,.59]},
  prototype:{recess:-.008,lugs:0,face:[0x879397,.31,.70],flank:[0x525d62,.41,.61]}
};

// X is the axle. The bead, shoulder and rolling radius fit the original wheel
// mounts on all four cars, with the wheel face on the positive side.
export function wheelGeometry(T,model,variant,type='gt'){
  if((model!==3&&model!==4)||!Number.isInteger(variant)||variant<0||variant>2)
    throw new RangeError('未知轮胎外观');
  const trim=hardware[type]??hardware.gt;
  const builder=makePartBuilder(T), batches=new Map(),wet=model===4;
  // Rows may wrap around the axle. Shared indices close the seam with smooth
  // normals, while independent strips preserve the hard machined edges.
  function batch(finish){
    if(!batches.has(finish))batches.set(finish,{positions:[],indices:[]});
    return batches.get(finish);
  }
  function strip(rows,finish,wrap=true,reverse=false){
    const {positions,indices}=batch(finish), start=positions.length/3,width=rows[0].length;
    for(const row of rows)for(const p of row)positions.push(...p);
    for(let j=1;j<rows.length;j++)for(let k=0;k<(wrap?width:width-1);k++){
      const a=start+(j-1)*width+k,b=a+width,c=start+j*width+(k+1)%width,d=c-width;
      if(reverse)indices.push(a,c,b,a,d,c);else indices.push(a,b,c,a,c,d);
    }
  }
  const ring=(x,r,n=40,cy=0,cz=0)=>Array.from({length:n},(_,i)=>{
    const p=radial(x,r,i*turn/n);p[1]+=cy;p[2]+=cz;return p;
  });
  const lathe=(profile,mat,n=40,reverse=false)=>strip(profile.map(([x,r])=>ring(x,r,n)),mat,true,reverse);

  // The crown is modelled as rubber lands separated by sunken channels.
  // Their angle across the width gives straight ribs, staggered shoulders or
  // directional rain chevrons. The shoulder and sidewall share a closed edge.
  const patterns=wet?[
    {count:24,shift:u=>.72*Math.abs(u), ribs:[.43],depth:.008},
    {count:23,shift:u=>u<0?-.43*u:.24+.34*u, ribs:[.00,.63],depth:.008},
    {count:22,shift:u=>u*(.38+.36*Math.abs(u)),ribs:[.58],depth:.0085}
  ]:[
    {count:23,shift:u=>.36*Math.abs(u),ribs:[.42],depth:.003},
    {count:24,shift:u=>.45*u,ribs:[.00,.54],depth:.003},
    {count:24,shift:u=>.59*u*u+.23*u,ribs:[0],depth:.0035}
  ];
  const pattern=patterns[variant],rows=[-1,0,1];
  const halfChannel=wet?.048:.035;
  for(const rib of pattern.ribs){
    for(const at of (rib===0?[0]:[-rib,rib]))rows.push(at-halfChannel,at,at+halfChannel);
  }
  const axial=[...new Set(rows)].sort((a,b)=>b-a);
  const phases=wet?[0,.11,.16,.96]:[0,.055,.11,.95];
  function crown(u,phaseIndex,block){
    const phase=phases[phaseIndex],radius=.353-.009*u**4;
    const rib=pattern.ribs.some(r=>Math.abs(Math.abs(u)-r)<.001);
    const notch=phaseIndex<2?pattern.depth*(wet?1:Math.abs(u)**1.3):0;
    // All grooves run out at the shoulders, where there is no sharp seam to snag.
    const angle=(block+phase+pattern.shift(u))*turn/pattern.count;
    return radial(u*.116,radius-(rib?(wet?.0065:.004):0)-notch*(1-u**8),angle);
  }
  // Use the actual varying end vertices on the sidewalls so the interfaces
  // stay watertight even where the directional tread changes its pitch.
  const fullCrown=u=>Array.from({length:pattern.count*4},(_,i)=>crown(u,i%4,Math.floor(i/4)));
  function shoulder(side){
    const edge=fullCrown(side),angles=edge.filter((_,i)=>i%2===0).map(([,y,z])=>Math.atan2(z,y));
    const profile=[[.120,.259],[.143,.277],[.152,.307],[.145,.331]];
    const wall=profile.map(([x,r])=>angles.map(a=>radial(x*side,r,a)));
    const {positions,indices}=batch(rubber);
    const start=positions.length/3,n=angles.length;
    for(const row of [...wall,edge])for(const p of row)positions.push(...p);
    const tri=(a,b,c)=>indices.push(a,side>0?b:c,side>0?c:b);
    for(let j=1;j<wall.length;j++)for(let i=0;i<n;i++){
      const a=start+(j-1)*n+i,b=a+n,d=start+(j-1)*n+(i+1)%n;
      tri(a,b,d+n);tri(a,d+n,d);
    }
    // Only the outermost shoulder uses all tread stations; the smooth sidewall
    // uses half as many. Join each pair of crown edges to one sidewall edge.
    const outer=start+(wall.length-1)*n,inner=outer+n;
    for(let i=0;i<n;i++){
      const j=(i+1)%n,a=inner+2*i,b=inner+2*j;
      tri(outer+i,a,a+1);tri(outer+i,a+1,outer+j);tri(outer+j,a+1,b);
    }
  }
  shoulder(1);shoulder(-1);
  const crownRows=axial.map(fullCrown),width=pattern.count*4;
  // Keep smooth normals around each continuous tread block. A separate strip
  // occupies the recessed groove floor instead of drawing over the land.
  for(let n=0;n<pattern.count;n++){
    const at=i=>(4*n+i)%width;
    strip(crownRows.map(row=>[row[at(0)],row[at(1)]]),groove,false);
    const land=crownRows.map(row=>[row[at(1)],row[at(2)],row[at(3)],row[at(4)]]);
    for(let j=1;j<axial.length;j++){
      const mid=Math.abs((axial[j]+axial[j-1])*.5);
      const inChannel=pattern.ribs.some(r=>Math.abs(mid-r)<halfChannel);
      strip([land[j-1],land[j]],inChannel?groove:tread,false);
    }
  }

  // Brake disc, mounting bell and the inside of the alloy barrel are visible
  // through the spoke windows. Brake calipers belong to the fixed chassis.
  lathe([[.016,.198],[.026,.203],[.039,.203],[.041,.198],[.041,.104]],rotor,32,true);
  lathe([[.040,.102],[.050,.093],[.054,.060]],brakeBell,32,true);
  lathe([[.0418,.193],[.0418,.196]],machined,32);
  lathe([[.0418,.110],[.0418,.113]],brakeBell,32);
  for(let i=0;i<14;i++){
    const a=i*turn/14;
    const ports=[[.134,0],[.163,.050],[.184,.129]];
    strip(ports.map(([r,s])=>[radial(.042,r,a+s-.011),radial(.042,r,a+s+.011)]),slot,false);
  }
  const well=!wet&&variant===0?.099:.123;
  lathe([[-.121,.249],[-.110,.239],[well-.014,.236],[well,.237]],barrel);
  lathe([[well,.237],[well+.004,.241],[.137,.248],[.147,.255],[.148,.265],[.138,.274]],lip);

  const face=(!wet&&variant===0&&type==='gt')?[0x778080,.34,.68]:
    (wet&&variant===0&&type!=='classic')?[0xc6c9bd,.36,.40]:trim.face;
  const flank=trim.flank;
  const dish=(x,r)=>x-trim.recess*(1-Math.min(1,r/.252));
  // Bevelled forged spoke. Every station specifies radius, angular sweep,
  // half-width and face depth, all measured from the axle and outer mounting plane.
  function spoke(angle,stations,top=face,edge=flank){
    const rows=stations.map(([r,offset,width,x])=>{
      const depth=dish(x,r),a=angle+offset;
      return [[-1,-.025],[-1,-.006],[-.76,-.001],[.12,.003],[.77,-.001],[1,-.006],[1,-.025]]
        .map(([w,dx])=>radial(depth+dx,r,a+width*w));
    });
    strip(rows.map(row=>row.slice(1,6)),top,false);
    strip(rows.map(row=>row.slice(0,2)),edge,false);
    strip(rows.map(row=>row.slice(5)),edge,false);
  }
  function each(n,draw){for(let i=0;i<n;i++)draw((i+.5)*turn/n)}
  const hubDepth=dish(wet&&variant===0?.115:!wet&&variant===0?.086:.113,.065);
  if(!wet&&variant===0){
    each(5,a=>spoke(a,[[.040,0,.40,.083],[.104,.025,.23,.088],[.180,.033,.13,.102],[.243,.012,.14,well]]));
  }else if(!wet&&variant===1){
    each(5,a=>{
      spoke(a,[[.045,0,.32,.110],[.084,.01,.245,.116],[.133,.035,.13,.126]]);
      for(const side of [-1,1])spoke(a,[[.121,.032+side*.050,.073,.125],
        [.160,.041+side*.125,.077,.133],[.211,.05+side*.184,.058,.139],[.249,.052+side*.202,.049,.139]]);
    });
  }else if(!wet){
    each(9,a=>spoke(a,[[.049,0,.23,.124],[.099,-.022,.217,.135],
      [.164,.103,.172,.142],[.213,.247,.136,.135],[.249,.342,.108,.134]]));
  }else if(variant===0){
    // Each punched opening is a real hole. Its turned lip and dark inner wall
    // reveal the rotor behind the disc at oblique viewing angles.
    const n=10,inner=.079,outer=.249,mid=(inner+outer)/2;
    const front=r=>dish(.115+.022*(r-inner)/(outer-inner),r);
    each(n,a=>{
      const boundary=[],bevel=[],hole=[],back=[];
      for(let i=0;i<16;i++){
        const t=i*turn/16,c=Math.cos(t),s=Math.sin(t),m=Math.max(Math.abs(c),Math.abs(s));
        const r=mid+(outer-inner)*.5*c/m;
        boundary.push(radial(front(r),r,a+Math.PI/n*s/m));
        const wall=(radius,dx)=>{
          const y=mid+radius*c,z=radius*s,r=Math.hypot(y,z);
          return radial(front(r)+dx,r,a+Math.atan2(z,y));
        };
        bevel.push(wall(.0410,0));hole.push(wall(.0367,-.0025));back.push(wall(.0357,-.014));
      }
      strip([bevel,boundary],face);
      strip([back,hole,bevel],flank);
    });
    lathe([[hubDepth,.045],[hubDepth+.003,inner]],face,40);
  }else if(variant===1){
    each(7,a=>{
      for(const side of [-1,1]){
        const depth=side>0?.009:0;
        spoke(a,[[.049,side*.28,.17,.104+depth],[.110,side*.161,.071,.110+depth],
          [.174,-side*.066,.049,.122+depth],[.247,-side*.300,.043,.133]],side>0?face:alloy);
      }
    });
  }else{
    each(3,a=>spoke(a,[[.039,-.13,.81,.116],[.091,-.20,.59,.118],[.142,-.15,.41,.128],
      [.203,.025,.285,.141],[.251,.154,.30,.136]]));
  }

  lathe([[hubDepth-.018,.071],[hubDepth-.007,.074],[hubDepth,.074],[hubDepth+.004,.058]],face,24,true);
  if(trim.lugs){
    lathe([[hubDepth+.007,.024],[hubDepth+.007,.060]],face,24);
    each(trim.lugs,a=>{
      const c=Math.cos(a)*.045,s=Math.sin(a)*.045;
      strip([ring(hubDepth+.008,.013,10,c,s),ring(hubDepth+.006,.0155,10,c,s)],barrel);
      strip([ring(hubDepth+.008,.011,6,c,s),ring(hubDepth+.019,.010,6,c,s),
        ring(hubDepth+.020,.001,6,c,s)],center,true,true);
    });
    lathe([[hubDepth+.015,.025],[hubDepth+.017,.023],[hubDepth+.017,.001]],alloy,20,true);
  }else{
    const splines=type==='prototype'?12:6;
    lathe([[hubDepth+.005,.058],[hubDepth+.010,.050],[hubDepth+.010,.039]],barrel,24,true);
    lathe([[hubDepth+.009,.036],[hubDepth+.026,.037],[hubDepth+.030,.031],
      [hubDepth+.030,.013]],type==='prototype'?alloy:lip,splines,true);
    lathe([[hubDepth+.027,.013],[hubDepth+.027,.001]],center,splines,true);
  }

  for(const [finish,{positions,indices}] of batches){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    builder.add(geometry,finish);geometry.dispose();
  }
  return builder.finish(wet?'RainWheel':'RoadWheel');
}

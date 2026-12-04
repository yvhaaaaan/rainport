// Car coordinates are metres, with the nose along +Z. Combine the interior
// into one draw call; the roll cage also reads clearly through tinted glazing.
export function raceCabin(T,type) {
  const rally=type==='rally', roof=rally?1.34:1.015;
  const positions=[],normals=[],colors=[],surface=[];
  const fabric=0x30363a, carbon=0x20272a, cage=rally?0x979f9d:0x50595a;
  const a=new T.Vector3(),b=new T.Vector3(),normal=new T.Vector3();
  function triangle(p,q,r,hex,metal=0,rough=.84){
    a.fromArray(q).sub(b.fromArray(p));b.fromArray(r).sub(normal.fromArray(p));
    normal.crossVectors(a,b).normalize();
    const c=new T.Color(hex);
    for(const v of [p,q,r]){
      positions.push(...v);normals.push(normal.x,normal.y,normal.z);
      colors.push(c.r,c.g,c.b);surface.push(rough,metal,1/3);
    }
  }
  function quad(p,q,r,s,hex,metal,rough){triangle(p,q,r,hex,metal,rough);triangle(p,r,s,hex,metal,rough);}
  function tube(start,end,radius,hex){
    const origin=new T.Vector3(...start),axis=new T.Vector3(...end).sub(origin).normalize();
    const u=new T.Vector3().crossVectors(axis,Math.abs(axis.y)>.9?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
    const v=new T.Vector3().crossVectors(axis,u);
    const ring=(point,i)=>new T.Vector3(...point).addScaledVector(u,Math.cos(i*Math.PI/6)*radius)
      .addScaledVector(v,Math.sin(i*Math.PI/6)*radius).toArray();
    for(let i=0;i<12;i++)quad(ring(start,i),ring(end,i),ring(end,i+1),ring(start,i+1),hex,.46,.39);
  }
  const head=roof-.12, z=rally?.02:-.22;
  for(const side of [-1,1]){
    const x=side*.36;
    // Bolstered seat back, narrower at the waist and the helmet opening.
    const rows=[[.28,.20,.08],[.48,.16,-.02],[head-.17,.235,-.105],[head-.10,.19,-.143],[head-.035,.104,-.154],[head,.090,-.15]];
    let last;
    for(const [h,w,offset] of rows){
      const f=z+offset;
      const row=[[x-w,h,f+.055],[x-w*.76,h,f-.022],[x-w*.52,h,f-.057],
        [x+w*.52,h,f-.057],[x+w*.76,h,f-.022],[x+w,h,f+.055]];
      if(last)for(let j=0;j<row.length-1;j++)quad(last[j],last[j+1],row[j+1],row[j],j===2?fabric:carbon);
      last=row;
    }
    for(const dx of [-.062,.062])
      quad([x+dx-.024,head-.17,z-.174],[x+dx+.024,head-.17,z-.174],
        [x+dx+.02,.58,z-.068],[x+dx-.02,.58,z-.068],0x765145);
    const post=[side*(rally?.54:.41),roof,-.45], elbow=[side*(rally?.61:.49),roof-.10,-.45];
    const front=[side*(rally?.49:.38),roof-.055,rally?.41:.19];
    tube([side*(rally?.66:.56),.36,-.45],elbow,.022,cage);tube(elbow,post,.022,cage);
    tube(post,front,.021,cage);
    tube(front,[side*(rally?.64:.54),rally?.57:.44,rally?.87:.71],.022,cage);
    tube(elbow,[-side*.49,.52,rally?-1.28:-.88],.021,cage);
  }
  const half=rally?.54:.41;
  tube([-half,roof,-.45],[half,roof,-.45],.023,cage);
  quad([-.7,.31,-1.2],[.7,.31,-1.2],[.7,.31,1],[-.7,.31,1],carbon);
  const dashY=rally?.78:.66;
  for(const [from,to] of [[-.7,-.46],[-.46,-.20],[-.20,.16],[.16,.46],[.46,.7]]){
    const profile=x=>dashY-.068*(x/.7)**2;
    quad([from,profile(from),.44],[to,profile(to),.44],[to,profile(to)+.045,.77],[from,profile(from)+.045,.77],carbon);
    quad([from,profile(from),.44],[to,profile(to),.44],[to,profile(to)-.10,.49],[from,profile(from)-.10,.49],carbon);
  }
  const wheelPoint=i=>{
    const t=i*Math.PI/12;
    return [-.35+.15*Math.cos(t),dashY+.024+.135*Math.sin(t),.33+.045*Math.sin(t)];
  };
  for(let i=0;i<24;i++)tube(wheelPoint(i),wheelPoint(i+1),.014,fabric);
  for(const spoke of [0,12,18])tube([-.35,dashY+.024,.335],wheelPoint(spoke),.011,carbon);
  const geometry=new T.BufferGeometry();geometry.name='Competition cockpit';
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('gtSurface',new T.Float32BufferAttribute(surface,3));
  geometry.computeBoundingSphere();
  return geometry;
}

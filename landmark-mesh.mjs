import * as T from 'three';

// Bake stationary parts into one indexed surface per finish. Landmark authors
// work in metres across, up and along the circuit from the surveyed anchor.
export function makeLandmark(id,paint,lights,build){
  const group=new T.Group();group.name=id;
  const solid={position:[],normal:[],color:[],indices:[]};
  const glow={position:[],normal:[],color:[],indices:[]};
  const boxGeo=new T.BoxGeometry(1,1,1),cylinders=new Map();
  const model=new T.Object3D(),p=new T.Vector3(),n=new T.Vector3(),c=new T.Color(),N=new T.Matrix3();
  const up=new T.Vector3(0,1,0),direction=new T.Vector3();
  function append(geometry,batch,color){
    model.updateMatrix();N.getNormalMatrix(model.matrix);c.set(color);
    const offset=batch.position.length/3,pos=geometry.attributes.position,norm=geometry.attributes.normal;
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(model.matrix);n.fromBufferAttribute(norm,i).applyNormalMatrix(N);
      batch.position.push(p.x,p.y,p.z);batch.normal.push(n.x,n.y,n.z);batch.color.push(c.r,c.g,c.b);
    }
    for(const index of geometry.index.array)batch.indices.push(offset+index);
  }
  function block(batch,x,y,z,w,h,l,color,yaw=0){
    model.position.set(x,y,z);model.rotation.set(0,yaw,0);model.scale.set(w,h,l);
    append(boxGeo,batch,color);
  }
  const builder={
    box:(...args)=>block(solid,...args),light:(...args)=>block(glow,...args),
    beam(a,b,width,color,depth=width){
      p.fromArray(a);direction.fromArray(b).sub(p);
      model.position.copy(p).addScaledVector(direction,.5);
      model.scale.set(width,direction.length(),depth);model.quaternion.setFromUnitVectors(up,direction.normalize());
      append(boxGeo,solid,color);
    },
    cylinder(x,y,z,bottom,top,height,color,sides=16){
      const radius=Math.max(bottom,top),key=[bottom/radius,top/radius,sides].join('/');
      if(!cylinders.has(key))cylinders.set(key,new T.CylinderGeometry(top/radius,bottom/radius,1,sides));
      model.position.set(x,y,z);model.rotation.set(0,0,0);model.scale.set(radius,height,radius);
      append(cylinders.get(key),solid,color);
    },
    face(points,color){
      const offset=solid.position.length/3;
      // Newell normal also works for polygons with collinear points at the start.
      n.set(0,0,0);
      for(let i=0;i<points.length;i++){
        const [x,y,z]=points[i],[xx,yy,zz]=points[(i+1)%points.length];
        n.x+=(y-yy)*(z+zz);n.y+=(z-zz)*(x+xx);n.z+=(x-xx)*(y+yy);
      }
      n.normalize();c.set(color);
      for(const v of points){solid.position.push(...v);solid.normal.push(n.x,n.y,n.z);solid.color.push(c.r,c.g,c.b);}
      for(let i=1;i<points.length-1;i++)solid.indices.push(offset,offset+i,offset+i+1);
    }
  };
  build(builder);
  for(const [batch,mat] of [[solid,paint],[glow,lights]]){
    if(!batch.indices.length)continue;
    const geo=new T.BufferGeometry();
    for(const attr of ['position','normal','color'])geo.setAttribute(attr,new T.Float32BufferAttribute(batch[attr],3));
    geo.setIndex(batch.indices);geo.computeBoundingSphere();
    group.add(new T.Mesh(geo,mat));
  }
  boxGeo.dispose();for(const g of cylinders.values())g.dispose();return group;
}

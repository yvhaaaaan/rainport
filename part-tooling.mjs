// Parts share the chassis shader. Bake each assembly into one mesh, keeping the
// metalness and roughness of its rubber, castings, sheet metal and fasteners.
export function makePartBuilder(T){
  const positions=[],normals=[],colors=[],surfaces=[],indices=[];
  const transform=new T.Object3D(),normalMatrix=new T.Matrix3(),color=new T.Color();
  const p=new T.Vector3(),n=new T.Vector3(),axis=new T.Vector3(),up=new T.Vector3(0,1,0);
  const cube=new T.BoxGeometry(1,1,1);
  function emitVertex(finish){
    positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);
    colors.push(color.r,color.g,color.b);surfaces.push(finish[1],finish[2],1/3);
  }
  function append(geometry,finish){
    transform.updateMatrix();normalMatrix.getNormalMatrix(transform.matrix);
    const start=positions.length/3,{position,normal}=geometry.attributes;
    color.setHex(finish[0]);
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).applyMatrix4(transform.matrix);
      n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix);
      emitVertex(finish);
    }
    const faces=geometry.index?.array,flipped=transform.matrix.determinant()<0;
    for(let i=0;i<(faces?.length??position.count);i+=3){
      const a=start+(faces?faces[i]:i),b=start+(faces?faces[i+1]:i+1),c=start+(faces?faces[i+2]:i+2);
      indices.push(a,flipped?c:b,flipped?b:c);
    }
  }
  function add(geometry,finish,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1]){
    transform.position.fromArray(position);transform.rotation.set(...rotation);transform.scale.fromArray(scale);
    append(geometry,finish);
  }
  function rod(a,b,radius,finish,sides=12,endRadius=radius){
    axis.fromArray(b).sub(p.fromArray(a));
    const length=axis.length();
    if(length<1e-8)return;
    transform.position.copy(p).addScaledVector(axis,.5);
    transform.quaternion.setFromUnitVectors(up,axis.normalize());transform.scale.set(1,length,1);
    const geometry=new T.CylinderGeometry(endRadius,radius,1,sides);
    append(geometry,finish);geometry.dispose();
  }
  function tube(points,radius,finish,sides=8){
    const path=new T.CatmullRomCurve3(points.map(point=>new T.Vector3(...point)));
    const geometry=new T.TubeGeometry(path,Math.max(4,(points.length-1)*3),radius,sides,false);
    add(geometry,finish);geometry.dispose();
  }
  function face(points,finish){
    const start=positions.length/3;
    n.set(0,0,0);
    for(let i=0;i<points.length;i++){
      const [x,y,z]=points[i],[a,b,c]=points[(i+1)%points.length];
      n.x+=(y-b)*(z+c);n.y+=(z-c)*(x+a);n.z+=(x-a)*(y+b);
    }
    n.normalize();color.setHex(finish[0]);
    for(const point of points){p.fromArray(point);emitVertex(finish)}
    for(let i=1;i<points.length-1;i++)indices.push(start,start+i,start+i+1);
  }
  function finish(name){
    const geometry=new T.BufferGeometry();geometry.name=name;
    for(const [key,values] of [['position',positions],['normal',normals],['color',colors],['gtSurface',surfaces]])
      geometry.setAttribute(key,new T.Float32BufferAttribute(values,3));
    geometry.setIndex(indices);geometry.computeBoundingBox();geometry.computeBoundingSphere();
    cube.dispose();return geometry;
  }
  return {add,box:(center,size,material,rotation)=>add(cube,material,center,rotation,size),rod,tube,face,finish};
}

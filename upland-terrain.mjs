import * as T from 'three';
import {makeLandmark} from './landmark-mesh.mjs';
import {drawUplandSite,uplandSites} from './upland-landmarks.mjs';

export function hash(n){const s=Math.sin(n*127.1+31.7)*43758.545;return s-Math.floor(s);}
function ease(x){x=Math.min(1,Math.max(0,x));return x*x*(3-2*x);}
const facies=[0xa79377,0xab8c70,0xb69880,0xa7826a,0xb38972,0xa37760,0x9c7763,0xb7866a,
  0xad8169,0xa57f69,0xac8269,0xb08b73,0x997664,0xa18371];
const alpineBands=[0x6a7163,0x94927d,0x7a8068,0x9a9c89,0x707c70,0x648175,0x697d72,0x596f66,0x768479,0x778781];
export function crossSection(id,d,side){
  let flat=0;
  for(const [type,pos,x] of uplandSites[id]){
    if(x*side>0)flat=Math.max(flat,1-ease((Math.abs(d-pos)-(type==='crusher'?34:22))/30));
  }
  const n=Math.sin(d*.021+side)*.56+Math.sin(d*.043+side*2)*.23+Math.sin(d*.081)*.12;
  if(id==='quarry'){
    const amt=.76+.21*Math.sin(d*.005+side)+.13*Math.sin(d*.015),width=1+n*.19;
    // An excavated bench has a sloping face followed by a gently drained working shelf.
    const stations=side<0?
      [[0,-.12],[7.0,-.12],[9,-.13],[14,1.10],[17,7],[25,7.55],[29,13.6],[39,14.1],[43,21.5],[55,21.9],[61,29.7],[76,30.1],[84,37],[118,40]]:
      [[0,-.12],[7,-.12],[10,-.14],[16,-.1],[19,-4],[27,-4.4],[32,-9],[42,-9.3],[53,-13],[68,-13.7],[76,-6],[90,-5.7],[103,8.7],[127,12.4]];
    return stations.map(([x,y],i)=>[side*(i<3?x:9+(x-9)*width+n*Math.min(i*.28,2.8)),
      i<3?y:y*amt*(1-flat*(1-ease((x-34)/34)))+n*Math.min(.12*i,.8)*(1-flat),facies[i]]);
  }
  const wave=d/263, cliff=.5+.5*Math.sin(wave+.5), valley=.5+.5*Math.cos(d/380-.8);
  const stations=side<0?
    [[0,-.12],[7,-.12],[9,-.16],[12,.37],[17,3+cliff*6],[27,6+cliff*10],[42,10+cliff*12],[63,14+cliff*11],[85,23+cliff*13],[118,35+cliff*17]]:
    [[0,-.12],[7,-.12],[9,-.16],[12,-.22],[18,-1.7],[28,-3-valley*6],[43,-7-valley*9],[63,-9-valley*17],[86,-7-valley*12],[118,6+valley*3]];
  return stations.map(([x,y],i)=>[side*(i<3?x:x+n*Math.min((i-2)*.8,3.8)),i<3?y:
    (y+n*i*.40)*(1-flat*(1-ease((x-32)/28))),alpineBands[i]]);
}
export function groundAt(section,x){
  for(let i=1;i<section.length;i++)if(Math.abs(section[i][0])>=Math.abs(x)){
    const a=section[i-1],b=section[i];return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);
  }
  return section.at(-1)[1];
}
export function firsAt(d){
  const i=Math.floor(d/11),out=[];
  for(const side of [-1,1])for(let j=0;j<3;j++){
    const key=i*17+j*377+side*59,offset=side*(j===0?10+hash(key)*6:21+j*7+hash(key)*26);
    const station=i*11+hash(key+47)*10;
    if((j===0&&hash(key+3)<.58)||uplandSites.alpine.some(([,pos,x])=>Math.abs(station-pos)<29&&(x===0||x*side>0)&&Math.abs(offset)<43))continue;
    out.push([station,offset,5.9+hash(key+33)*(j===0?6.6:13.2),hash(key+5)]);
  }
  return out;
}
function surfaceMaterial(grain){
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.rockGrain={value:grain};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 rockPoint;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nrockPoint=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 rockPoint;uniform sampler2D rockGrain;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=vec2(rockPoint.x*.76+rockPoint.z*.48,rockPoint.y);
        float l=texture2D(rockGrain,p*vec2(.041,.087)).g;
        float strata=texture2D(rockGrain,p*vec2(.028,.51)).b;
        float speck=texture2D(rockGrain,rockPoint.xz*.42+p*.12).r;
        float ledge=texture2D(rockGrain,vec2(p.x*.04,p.y*.34+l*.43)).g;
        diffuseColor.rgb*=.45+.49*l+.37*strata+.25*speck;
        diffuseColor.rgb*=.82+.22*smoothstep(.15,.76,ledge);`);
  };return mat;
}
function groundMesh(start,id,point,material){
  const positions=[],normals=[],colors=[],tint=new T.Color(),n=new T.Vector3(),u=new T.Vector3();
  function tri(a,b,c,color,value){n.crossVectors(u.subVectors(b,a),new T.Vector3().subVectors(c,a)).normalize();
    const reversed=n.y<0;if(reversed)n.negate();tint.set(color).multiplyScalar(value);
    for(const p of (reversed?[a,c,b]:[a,b,c])){positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);colors.push(tint.r,tint.g,tint.b);}
  }
  for(const side of [-1,1]){
    let previous;
    for(let d=start;d<=start+160;d+=8){
      const cross=crossSection(id,d,side),row=cross.map(([x,y])=>point(d,x,y));
      if(previous)for(let i=0;i<row.length-1;i++){
        const v=.94+hash(d+i*5+side)*.09;tri(previous[i],previous[i+1],row[i+1],cross[i+1][2],v);
        tri(previous[i],row[i+1],row[i],cross[i+1][2],v+.015);
      }
      previous=row;
    }
  }
  const g=new T.BufferGeometry();for(const [k,a] of [['position',positions],['normal',normals],['color',colors]])g.setAttribute(k,new T.Float32BufferAttribute(a,3));
  g.computeBoundingSphere();return new T.Mesh(g,material);
}
function firGeometry(){
  const positions=[],colors=[],cl=new T.Color(),g=new T.BufferGeometry();
  function tri(a,b,c,color){cl.set(color);for(const p of [a,b,c]){positions.push(...p);colors.push(cl.r,cl.g,cl.b);}}
  for(let k=0;k<10;k++){
    const base=.13+k*.084,r=.222*(1-k*.089),count=k>7?6:10;
    for(let i=0;i<count;i++){
      const a=(i+k*.385)*2*Math.PI/count, spread=2.65/count,rand=hash(i+k*29),len=r*(.65+.38*rand);
      const p=(angle,rr,y)=>[Math.cos(angle)*rr,y,Math.sin(angle)*rr];
      const root=p(a,.012,base+.15),tip=p(a,len,base-.037*rand);
      const left=p(a-spread,len*.75,base+.004),right=p(a+spread,len*.78,base+.009);
      const crest=p(a,len*.46,base+.083);
      tri(root,left,crest,0x526f54);tri(crest,left,tip,0x55785b);tri(crest,tip,right,0x3e624c);tri(root,crest,right,0x45674e);
      for(const side of [-1,1]){
        const tip2=p(a+side*spread*.75,len*.93,base-.018);
        tri(crest,p(a+side*spread,len*.70,base+.021),tip2,0x486e51);
      }
    }
  }
  for(let i=0;i<5;i++){const a=i*Math.PI*.4;tri([0,1.02,0],[Math.cos(a)*.045,.88,Math.sin(a)*.045],[Math.cos(a+.97)*.04,.89,Math.sin(a+.97)*.04],0x65836b);}
  for(let i=0;i<5;i++){const a=i*Math.PI*.4,b=a+Math.PI*.4;tri([.033*Math.cos(a),0,.033*Math.sin(a)],[0,.48,0],[.033*Math.cos(b),0,.033*Math.sin(b)],0x645442);}
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
function roadFurniture(b,id,d,site){
  const mountain=id==='alpine',side=site;
  if(mountain){
    b.box(0,.59,0,.14,1.18,.21,0xe0dfca);b.box(0,.93,0,.151,.23,.217,0x424b49);
    b.light(0,.95,-.112,.10,.10,.019,side>0?0xe46845:0xe8e0ac);
  }else{
    b.box(0,.43,0,.82,.86,2.54,0xb99e7d);b.box(0,.88,0,.73,.08,2.46,0xdcc392);
    b.box(-side*.419,.51,0,.031,.14,.91,0x966c39);
  }
}
function timingGate(b,id){
  const accent=id==='alpine'?0x4d817d:0xaa683b;
  for(const x of [-8.7,8.7]){b.box(x,2.98,0,.31,5.96,.37,0x636c68);b.box(x,.58,0,.61,1.16,.65,0xc1b79f);}
  b.box(0,5.91,0,17.65,.37,.42,accent);
  for(let i=0;i<14;i++)for(let j=0;j<2;j++)b.box((i-6.5)*.38,5.76+j*.38,-.02,.38,.38,.49,(i+j)%2?0x5d6965:0xe7ddc6);
}
export function inlandScenery(scene,id,course,point,station,grain){
  const material=surfaceMaterial(grain),structure=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const glow=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),groups=[];
  const fir=id==='alpine'?firGeometry():null,model=new T.Object3D(),tint=new T.Color();
  const rock=new T.DodecahedronGeometry(1,0),rockColors=[];
  for(let i=0;i<rock.attributes.position.count;i+=3){
    const c=new T.Color().setScalar(.75+hash(i+17)*.22);
    for(let j=0;j<3;j++)rockColors.push(c.r,c.g,c.b);
  }
  rock.setAttribute('color',new T.Float32BufferAttribute(rockColors,3));
  function install(group,key,d,x,fn){const obj=makeLandmark(key,structure,glow,fn);
    obj.position.copy(point(d,x));obj.rotation.y=-station(d).a;obj.scale.z=-1;group.add(obj);}
  for(let start=-160;start<course.length+160;start+=160){
    const group=new T.Group();group.add(groundMesh(start,id,point,material));scene.add(group);groups.push([start,group]);
    for(const [key,d,x] of uplandSites[id])if(d>=start&&d<start+160)install(group,key,d,x,b=>drawUplandSite(key,b));
    for(const d of [24,course.split,course.length])if(d>=start&&d<start+160)install(group,'timing',d,0,b=>timingGate(b,id));
    // Bake every marker for a slab into a pair of meshes, preserving the curve between posts.
    const markers=makeLandmark('markers',structure,glow,b=>{
      for(let d=Math.ceil(start/16)*16;d<start+160;d+=16)for(const side of [-1,1]){
        if(id==='quarry'&&((d/16)%2===0)!==(side>0))continue;
        const p=point(d,side*(id==='alpine'?8.22:8.30)),a=station(d).a,co=Math.cos(a),si=Math.sin(a);
        const draw=(fn)=>(x,y,z,w,h,l,c)=>fn(p.x+x*co+z*si,p.y+y,p.z+x*si-z*co,w,h,l,c,-a);
        roadFurniture({box:draw(b.box),light:draw(b.light)},id,d,side);
      }
    });group.add(markers);
    const stones=[];
    for(let j=0;j<(fir?55:115);j++){
      const k=start*17+j*11,side=hash(k+1)>.57?1:-1,d=start+hash(k)*160;
      const x=side*(j%4===0?9.2+hash(k+2)*4:14+hash(k+2)*(fir?30:52));
      const inYard=uplandSites[id].some(([,pos,sx])=>Math.abs(pos-d)<25&&Math.abs(x-sx)<13);
      if(inYard)continue;
      const rad=(j%4===0?.29:1.05)*(.23+2.1*hash(k+3)**2);
      stones.push([d,x,rad,k]);
    }
    const scree=new T.InstancedMesh(rock,structure,stones.length);
    stones.forEach(([d,x,r,k],i)=>{
      const y=groundAt(crossSection(id,d,Math.sign(x)),x);
      model.position.copy(point(d,x,y+r*.13-.08));model.rotation.set(hash(k+4)*.4,hash(k+5)*6,hash(k+6)*.6);
      model.scale.set(r*(1.1+hash(k+7)),r*(.48+hash(k+8)*.49),r*(1+hash(k+9)*.45));model.updateMatrix();
      scree.setMatrixAt(i,model.matrix);tint.set(fir?0x959c8f:0xb18c71).multiplyScalar(.74+hash(k+10)*.50);scree.setColorAt(i,tint);
    });scree.computeBoundingSphere();group.add(scree);
    if(!fir)continue;
    const trees=[];
    for(let d=Math.ceil(start/11)*11;d<start+160;d+=11)trees.push(...firsAt(d));
    const forest=new T.InstancedMesh(fir,structure,trees.length);
    trees.forEach(([d,x,h,v],i)=>{
      model.position.copy(point(d,x,groundAt(crossSection(id,d,Math.sign(x)),x)-.17));
      model.rotation.set(0,6.28*v,0);model.scale.set(h*(.83+.35*v),h,h);model.updateMatrix();
      forest.setMatrixAt(i,model.matrix);forest.setColorAt(i,tint.setRGB(.70+v*.24,.70+v*.24,.72+v*.24));
    });forest.computeBoundingSphere();group.add(forest);
  }
  return d=>{for(const [start,g] of groups)g.visible=start+160>d-180&&start<d+760;};
}

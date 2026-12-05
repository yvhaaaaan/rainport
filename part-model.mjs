import {engineGeometry} from './engine-parts.mjs';
import {wheelGeometry} from './wheel-parts.mjs';
import {wingGeometry} from './wing-parts.mjs';
import {frameGeometry} from './frame-geometry.mjs';
import {normalizeCarType} from './car-types.mjs';
import {partCondition} from './part-styles.mjs';
import {assemblyGeometry} from './assembly-geometry.mjs';
import {carFixtures} from './car-appearance.mjs';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const geometryNames=['','HarborV8','SprintV8','RoadWheel','RainWheel','SprintWing','AeroWing'];
function applyCondition(T,geometry,model){
  const tire=model===4;
  const dirt=new T.Color(tire?0x916943:0x9b8262), color=new T.Color();
  const {position,normal,color:colors,gtSurface:surface}=geometry.attributes;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const radius=Math.hypot(y,z);
    const grain=.52+.24*Math.sin(189*x+61*y)*Math.cos(134*z-22*y)+.24*Math.sin(89*y-117*z);
    const streak=tire?Math.sin(Math.atan2(y,z)*5+radius*29)*.5+.5:Math.sin(x*15+y*11-z*38)*.5+.5;
    const coverage=Math.min(1,tire
      ? Math.min(1,Math.max(0,(radius-.212)*20))*Math.max(0,(streak+grain*.46-.54))*1.42
      : Math.max(0,(streak*.50+grain*.57-.44))*Math.max(0,normal.getY(i))*.90);
    if(coverage<=.03||tire&&x<-.04)continue;
    color.fromBufferAttribute(colors,i).lerp(dirt,Math.min(.82,coverage));
    colors.setXYZ(i,color.r,color.g,color.b);
    surface.setXY(i,T.MathUtils.lerp(surface.getX(i),.91,coverage),T.MathUtils.lerp(surface.getY(i),.02,coverage));
  }
}
const caches=new WeakMap();
export function partGeometry(T,model,variant=0,type='gt'){
  let cache=caches.get(T);
  if(!cache){cache=new Map();caches.set(T,cache)}
  const chassisType=normalizeCarType(type);
  const key=model===0?'frame/'+chassisType:[model,variant,model<3?'':type].join('/');
  if(!cache.has(key)){
    const make=model<=2?engineGeometry:model<=4?wheelGeometry:wingGeometry;
    const geometry=model===0?frameGeometry(T,chassisType):make(T,model,variant,type);
    if(partCondition(model,variant))applyCondition(T,geometry,model);
    if(model)geometry.name=geometryNames[model];
    geometry.userData.variant=variant;
    cache.set(key,geometry);
  }
  return cache.get(key);
}

export function hardwareGeometry(T,model,variant=0,type='gt',installed=false){
  let cache=caches.get(T);
  if(!cache){cache=new Map();caches.set(T,cache)}
  const key=['assembly',model,variant,type,installed].join('/');
  if(cache.has(key))return cache.get(key);
  if(model<=2)return partGeometry(T,model,variant,type);
  let geometry=assemblyGeometry(T,model,variant,type,installed||model<=6);
  if(!installed&&model<=6){
    const fixture=carFixtures[type],part=partGeometry(T,model,variant,type),mounted=[geometry];
    if(model<=4){
      for(const side of [-1,1])for(const z of [fixture.front,fixture.rear]){
        const copy=part.clone().scale(fixture.radius/.353,fixture.radius/.353,fixture.radius/.353);
        if(side===-1)copy.rotateY(Math.PI);
        mounted.push(copy.translate(side*fixture.track,fixture.axle,z));
      }
    }else{
      geometry.translate(0,0,-1.12);
      const [x,y,z]=fixture.wing;
      mounted.push(part.clone().scale(...fixture.wingScale).translate(x,y,z+1.04));
    }
    geometry=mergeGeometries(mounted);
    for(const piece of mounted)piece.dispose();
  }
  geometry.name='Assembly '+model;
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  cache.set(key,geometry);
  return geometry;
}

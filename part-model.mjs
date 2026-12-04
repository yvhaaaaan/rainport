import {engineGeometry} from './engine-parts.mjs';
import {wheelGeometry} from './wheel-parts.mjs';
import {wingGeometry} from './wing-parts.mjs';

const geometryNames=['','HarborV8','SprintV8','RoadWheel','RainWheel','SprintWing','AeroWing'];
const caches=new WeakMap();
export function partGeometry(T,model,variant=0,type='gt'){
  let cache=caches.get(T);
  if(!cache){cache=new Map();caches.set(T,cache)}
  const key=[model,variant,model<3?'':type].join('/');
  if(!cache.has(key)){
    const make=model<=2?engineGeometry:model<=4?wheelGeometry:wingGeometry;
    const geometry=make(T,model,variant,type);
    geometry.name=geometryNames[model];
    geometry.userData.variant=variant;
    cache.set(key,geometry);
  }
  return cache.get(key);
}

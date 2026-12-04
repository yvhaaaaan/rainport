import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {gt27Material} from './car-model.mjs';
import {partGeometry} from './part-model.mjs';
import {drawModel2d} from './car-preview.mjs';

let studio;
function createStudio(){
  const surface=document.createElement('canvas');
  const options={alpha:true,antialias:true,powerPreference:'low-power'};
  const context=surface.getContext('webgl2',options);
  const renderer=context?new T.WebGLRenderer({canvas:surface,context,...options}):null;
  if(renderer){
    renderer.setClearColor(0,0);
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
  }
  const scene=new T.Scene();
  if(renderer){
    const room=new RoomEnvironment(),filter=new T.PMREMGenerator(renderer);
    const reflections=filter.fromScene(room,.025);
    scene.environment=reflections.texture;
    scene.environmentIntensity=.62;
    room.dispose();filter.dispose();
  }
  scene.add(new T.HemisphereLight(0xf2f6ff,0x494447,.6));
  const key=new T.DirectionalLight(0xffeed9,2.6);
  key.position.set(2.8,4,-2);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.camera.near=1;key.shadow.camera.far=12;
  key.shadow.bias=-.0001;key.shadow.normalBias=.001;
  scene.add(key);
  for(const [position,color,intensity] of [[[-4,3,1],0xc6defa,1.6],[[1,1,4],0xf3f6f5,.7]]){
    const light=new T.DirectionalLight(color,intensity);
    light.position.fromArray(position);scene.add(light);
  }
  const mesh=new T.Mesh(undefined,gt27Material(T,{value:new T.Color()},{value:0},false));
  mesh.castShadow=true;mesh.receiveShadow=true;
  scene.add(mesh);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.05,30);
  return {renderer,scene,camera,mesh,key};
}

// Frame the actual silhouette, including the open spaces between wheel spokes
// and wing pylons. The same camera and material also bake the inventory images.
function projectedBounds(geometry,right,up){
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  const points=geometry.attributes.position.array;
  for(let i=0;i<points.length;i+=3){
    const x=points[i]*right.x+points[i+1]*right.y+points[i+2]*right.z;
    const y=points[i]*up.x+points[i+1]*up.y+points[i+2]*up.z;
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  return {x:(maxX+minX)*.5,y:(maxY+minY)*.5,width:maxX-minX,height:maxY-minY};
}

export function renderPartView(canvas,model,variant=0,yaw=0,allowCanvas=false){
  if(studio===undefined)studio=createStudio();
  const {renderer,scene,camera,mesh,key}=studio;
  const webgl=renderer&&!renderer.getContext().isContextLost();
  if(!webgl&&!allowCanvas)return false;
  const geometry=partGeometry(T,model,variant);
  if(mesh.geometry!==geometry){
    mesh.geometry=geometry;
    const radius=geometry.boundingSphere.radius*1.1+.12;
    const shadow=key.shadow.camera;
    shadow.left=shadow.bottom=-radius;shadow.top=shadow.right=radius;
    key.target.position.copy(geometry.boundingSphere.center);
    key.target.updateMatrixWorld();
    shadow.updateProjectionMatrix();
  }
  const wheels=model===3||model===4;
  const angle=(wheels?1.04:model<=2?2.40:2.38)+yaw;
  const elevation=wheels?.23:model<=2?.55:.24;
  const direction=new T.Vector3(Math.sin(angle)*Math.cos(elevation),Math.sin(elevation),Math.cos(angle)*Math.cos(elevation));
  const right=new T.Vector3(Math.cos(angle),0,-Math.sin(angle));
  const up=new T.Vector3().crossVectors(direction,right);
  const bounds=projectedBounds(geometry,right,up);
  const aspect=canvas.width/canvas.height;
  // Limit magnification when a long wing is turned end-on.
  const half=Math.max(bounds.height,bounds.width/aspect,model>=5?geometry.boundingSphere.radius*.83:0)*.557;
  camera.top=bounds.y+half;camera.bottom=bounds.y-half;
  camera.left=bounds.x-half*aspect;camera.right=bounds.x+half*aspect;
  camera.position.copy(direction).multiplyScalar(6);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if(webgl){
    if(renderer.domElement.width!==canvas.width||renderer.domElement.height!==canvas.height)renderer.setSize(canvas.width,canvas.height,false);
    renderer.render(scene,camera);
    ctx.drawImage(renderer.domElement,0,0);
  }else{
    camera.updateMatrixWorld(true);
    drawModel2d(ctx,mesh,camera,{color:0xffffff},canvas.width,canvas.height);
  }
  return true;
}

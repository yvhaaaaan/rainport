import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {bodySkinGeometry,gt27Material} from './car-model.mjs';
import {hardwareGeometry,partGeometry} from './part-model.mjs';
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
  const paint={value:new T.Color()},raw={value:0};
  const finish=gt27Material(T,paint,{value:0},false,raw);
  const mesh=new T.Mesh(undefined,finish),skin=new T.Mesh(undefined,finish),model=new T.Group();
  mesh.castShadow=true;mesh.receiveShadow=true;
  skin.castShadow=true;skin.receiveShadow=true;
  model.add(mesh,skin);scene.add(model);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.05,30);
  return {renderer,scene,camera,mesh,skin,model,key,paint,raw};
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

export function renderPartView(canvas,model,variant=0,yaw=0,allowCanvas=false,type='gt',kit=false){
  if(studio===undefined)studio=createStudio();
  const {renderer,scene,camera,mesh,skin,model:group,key,paint,raw}=studio;
  const webgl=renderer&&!renderer.getContext().isContextLost();
  if(!webgl&&!allowCanvas)return false;
  const shell=model===7||model===8;
  const geometry=kit||model>=7?hardwareGeometry(T,model,variant,type,shell):partGeometry(T,model,variant,type);
  skin.visible=shell;
  if(shell)skin.geometry=bodySkinGeometry(T,type);
  paint.value.setHex(model===8?0x636c74:0xaeb2ad);
  raw.value=shell?(model===8?.22:.66):0;
  const boundsGeometry=shell?skin.geometry:geometry;
  if(mesh.geometry!==geometry){
    mesh.geometry=geometry;
    const radius=boundsGeometry.boundingSphere.radius*1.1+.12;
    const shadow=key.shadow.camera;
    shadow.left=shadow.bottom=-radius;shadow.top=shadow.right=radius;
    key.target.position.copy(boundsGeometry.boundingSphere.center);
    key.target.updateMatrixWorld();
    shadow.updateProjectionMatrix();
  }
  const wheels=model===3||model===4;
  const overview=model===0||model>=7||kit;
  const angle=(overview?2.22:wheels?1.04:model<=2?2.40:2.38)+yaw;
  const elevation=overview?.72:wheels?.23:model<=2?.55:.24;
  const direction=new T.Vector3(Math.sin(angle)*Math.cos(elevation),Math.sin(elevation),Math.cos(angle)*Math.cos(elevation));
  const right=new T.Vector3(Math.cos(angle),0,-Math.sin(angle));
  const up=new T.Vector3().crossVectors(direction,right);
  const bounds=projectedBounds(boundsGeometry,right,up);
  const aspect=canvas.width/canvas.height;
  // Limit magnification when a long wing is turned end-on.
  const half=Math.max(bounds.height,bounds.width/aspect,model>=5?boundsGeometry.boundingSphere.radius*.83:0)*.557;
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
    drawModel2d(ctx,group,camera,{color:paint.value.getHex()},canvas.width,canvas.height);
  }
  return true;
}

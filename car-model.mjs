import {gt27Atlas} from './gt27-environment.mjs';
import {gt27Meshes} from './car-geometry.mjs';
import {rallyChassis} from './car-bodywork.mjs';
import {classicChassis} from './classic-bodywork.mjs';
import {prototypeChassis} from './prototype-bodywork.mjs';
import {normalizeCarType} from './car-types.mjs';
import {createCarStickers} from './car-stickers.mjs';
import {assemblyOffsets,carFixtures} from './car-appearance.mjs';
import {raceCabin} from './car-cabin.mjs';
import {sculptGtBody,gtRearBodywork} from './gt-bodywork.mjs';
import {hardwareGeometry,partGeometry} from './part-model.mjs';

// Each surface keeps its original metal, lacquer, glass or rubber response. A single
// indexed mesh per part lets a full field share geometry without changing materials
// for every grille strip, spoke and brake disc.
const gt27Surfaces = [
  [0x258d82, .52, .24], [0x29323a, .52, .31], [0x222a31, .27, .37],
  [0x294554, .69, .12], [0xd0d5d8, .78, .23], [0x697277, .69, .28],
  [0x27292a, .02, .82], [0x171b1e, .01, .88], [0xffecd2, .21, .27],
  [0xff7937, .34, .27], [0xc7eeff, .05, .14], [0xff2531, .08, .19],
  [0x9a9b9e, .70, .43], [0x31393d, .05, .67], [0x11171b, .13, .43]
];
const gt27Shared = new WeakMap();
const bodies={gt:'Chassis',rally:'RallyChassis',classic:'ClassicChassis',prototype:'PrototypeChassis'};
const customBodies={RallyChassis:rallyChassis,ClassicChassis:classicChassis,PrototypeChassis:prototypeChassis};

function separateWindows(T,geometry,meshes){
  const surface=geometry.attributes.gtSurface,index=geometry.index;
  const opaque=[],windows=[];
  for(let i=0,n=index?.count??surface.count;i<n;i+=3){
    const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
    // The source palette marks smoked glazing by its distinct roughness and metalness.
    const pane=Math.abs(surface.getX(a)-.12)<.008&&Math.abs(surface.getY(a)-.69)<.008&&surface.getZ(a)<.5;
    (pane?windows:opaque).push(a,b,c);
  }
  const glass=new T.BufferGeometry();
  glass.name='Tinted glazing';
  for(const [key,attribute] of Object.entries(geometry.attributes))glass.setAttribute(key,attribute);
  glass.setIndex(windows);geometry.setIndex(opaque);
  meshes.set(geometry.name+':windows',glass);
}

function gt27Library(T) {
  if(gt27Shared.has(T)) return gt27Shared.get(T);
  const cache = {meshes:new Map(), textures:new Map()};
  gt27Shared.set(T,cache);
  return cache;
}

function gt27Geometry(T,name){
  const meshes=gt27Library(T).meshes;
  if(meshes.has(name)) return meshes.get(name);
  const buildBody=customBodies[name];
  if(buildBody){
    const geo=buildBody(T,gt27Surfaces);separateWindows(T,geo,meshes);meshes.set(name,geo);return geo;
  }
  const bytes=s=>Uint8Array.from(atob(s), c=>c.charCodeAt(0));
  const [vertices,faces]=gt27Meshes[name].map(bytes);
  const raw=new DataView(vertices.buffer);
  const count=vertices.length/10;
  const pos=new Float32Array(count*3), normal=new Int8Array(count*3);
  const rgb=new Uint8Array(count*3), surface=new Uint8Array(count*3);
  const palette=gt27Surfaces.map(([c])=>new T.Color(c));
  for(let i=0;i<count;i++){
    const src=i*10, k=i*3, mat=vertices[src+9], c=palette[mat];
    for(let j=0;j<3;j++){
      pos[k+j]=raw.getInt16(src+j*2,true)*.001;
      normal[k+j]=raw.getInt8(src+6+j);
    }
    rgb[k]=Math.round(c.r*255);rgb[k+1]=Math.round(c.g*255);rgb[k+2]=Math.round(c.b*255);
    surface[k]=Math.round(gt27Surfaces[mat][2]*255);
    surface[k+1]=Math.round(gt27Surfaces[mat][1]*255);
    // 0 = coloured lacquer, 1 = standard surface, 2 = headlight, 3 = brake lens.
    surface[k+2]=mat===0?0:mat===10?170:mat===11?255:85;
  }
  const mesh=new T.BufferGeometry();
  mesh.name=name;
  mesh.setAttribute('position',new T.BufferAttribute(pos,3));
  mesh.setAttribute('normal',new T.BufferAttribute(normal,3,true));
  mesh.setAttribute('color',new T.BufferAttribute(rgb,3,true));
  mesh.setAttribute('gtSurface',new T.BufferAttribute(surface,3,true));
  mesh.setIndex(new T.BufferAttribute(new Uint16Array(faces.buffer),1));
  if(name==='Chassis'||name==='rival')sculptGtBody(T,mesh,name);
  if(name==='Chassis')separateWindows(T,mesh,meshes);
  mesh.computeBoundingSphere();
  meshes.set(name,mesh);
  return mesh;
}

export function bodySkinGeometry(T,type){
  const library=gt27Library(T).meshes,key=type+':bare-skin';
  if(library.has(key))return library.get(key);
  const body=gt27Geometry(T,bodies[type]),indices=body.index;
  const surface=body.attributes.gtSurface;
  const skin=new T.BufferGeometry(),panels=[];
  for(const [name,attribute] of Object.entries(body.attributes))skin.setAttribute(name,attribute);
  for(let at=0;at<indices.count;at+=3){
    const a=indices.getX(at),b=indices.getX(at+1),c=indices.getX(at+2);
    if(surface.getZ(a)<.16&&surface.getZ(b)<.16&&surface.getZ(c)<.16)panels.push(a,b,c);
  }
  skin.setIndex(panels);
  skin.computeBoundingSphere();
  library.set(key,skin);
  return skin;
}

export function gt27Material(T,paint,braking,ghost,raw={value:0}){
  if(ghost)return new T.MeshBasicMaterial({color:0x79eddf,transparent:true,opacity:.31,depthWrite:false});
  const material=new T.MeshPhysicalMaterial({
    color:0xffffff,vertexColors:true,roughness:1,metalness:1,side:T.DoubleSide,envMapIntensity:1.15,
    clearcoat:1,clearcoatRoughness:.13
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.gtFinish=paint;
    shader.uniforms.gtBrake=braking;
    shader.uniforms.rawShell=raw;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec3 gtSurface; varying vec3 gtCoefficients; uniform vec3 gtFinish;')
      .replace('#include <color_vertex>',
        '#include <color_vertex>\n gtCoefficients=gtSurface; if(gtSurface.b<0.16) vColor.rgb=gtFinish;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 gtCoefficients; uniform float gtBrake; uniform float rawShell;')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=gtCoefficients.b < .16 && rawShell > 0. ? .58 : gtCoefficients.r;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n metalnessFactor=gtCoefficients.b < .16 && rawShell > 0. ? rawShell : gtCoefficients.g;')
      .replace('#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\n material.clearcoat *= rawShell > 0. ? 0. : 1.0-smoothstep(0.12,0.18,gtCoefficients.b);')
      .replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n if(gtCoefficients.b>.84){totalEmissiveRadiance+=vec3(.70+2.8*gtBrake,.006,.014);}else if(gtCoefficients.b>.50){totalEmissiveRadiance+=vec3(.98,1.30,1.55);}');
  };
  material.customProgramCacheKey=()=>'gt27-shell-v3';
  return material;
}

// Load the prefiltered HDR atlas directly. Generating a separate PMREM for this
// fixed environment at every grid and replay used to stall the first displayed frame.
function gt27Reflections(T){
  const cache=gt27Library(T);
  if(cache.reflections)return cache.reflections;
  const width=336,height=256,pixels=width*height;
  const rgba=new Uint16Array(pixels*4),radiance=new Uint16Array(256);
  for(let i=0;i<256;i++)radiance[i]=T.DataUtils.toHalfFloat((i/116)**2);
  const packed=atob(gt27Atlas);
  let src=0;
  for(let c=0;c<3;c++){
    let value=0,dst=0;
    while(dst<pixels){
      const header=packed.charCodeAt(src++),run=(header&127)+1;
      for(let j=0;j<run;j++,dst++){
        if(header<128)value=(value+packed.charCodeAt(src++))&255;
        rgba[dst*4+c]=radiance[value];
      }
    }
  }
  for(let i=3;i<rgba.length;i+=4)rgba[i]=0x3c00;
  const tex=new T.DataTexture(rgba,width,height,T.RGBAFormat,T.HalfFloatType);
  tex.mapping=T.CubeUVReflectionMapping;tex.colorSpace=T.LinearSRGBColorSpace;
  tex.minFilter=T.LinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  cache.reflections=tex;return tex;
}

function gt27RearFascia(T){
  const meshes=gt27Library(T).meshes,key='rear-fascia';
  if(!meshes.has(key))meshes.set(key,gtRearBodywork(T));
  return meshes.get(key);
}

function gt27Texture(T,type){
  const textures=gt27Library(T).textures;
  if(textures.has(type))return textures.get(type);
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const c=canvas.getContext('2d');
  if(type==='tail-pair'){
    const single=gt27Texture(T,'reflection').image;
    c.drawImage(single,0,0,51,128);c.drawImage(single,77,0,51,128);
  }else if(type==='shadow'){
    const gradient=c.createRadialGradient(64,64,0,64,64,64);
    gradient.addColorStop(0,'#fff');gradient.addColorStop(.64,'rgba(255,255,255,.93)');
    gradient.addColorStop(.88,'rgba(255,255,255,.37)');gradient.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=gradient;c.fillRect(0,0,128,128);
    // Contact patches below the four tyres, baked together to keep one draw call.
    for(const x of [26,102])for(const y of [31,97]){
      const foot=c.createRadialGradient(x,y,1,x,y,12);
      foot.addColorStop(0,'#fff');foot.addColorStop(.45,'rgba(255,255,255,.92)');foot.addColorStop(1,'rgba(255,255,255,0)');
      c.fillStyle=foot;c.fillRect(x-12,y-12,24,24);
    }
  }else{
    const glow=c.createRadialGradient(64,64,0,64,64,62);
    glow.addColorStop(0,'rgba(255,255,255,.94)');
    glow.addColorStop(.25,'rgba(255,255,255,.64)');
    glow.addColorStop(.61,'rgba(255,255,255,.16)');glow.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=glow;c.fillRect(0,0,128,128);
    if(type==='reflection'){
      c.globalCompositeOperation='destination-out';
      for(let i=0;i<45;i++){
        c.fillStyle='rgba(0,0,0,'+(.18+((i*11)%17)/27)+')';
        c.fillRect(0,(i*37)%128,128,1+(i%2));
      }
    }
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  textures.set(type,texture);return texture;
}

function createPlate(T,ghost){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=80;
  const c=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,opacity:ghost ? .46 : 1,depthWrite:false,toneMapped:false});
  const geometry=new T.PlaneGeometry(.46,.144);
  const mesh=new T.Mesh(geometry,material);
  mesh.name='GT27 rear number';mesh.position.set(0,.419,-2.355);mesh.rotation.y=Math.PI;
  let text;
  function setNumber(next){
    if(next===text)return;
    text=next;
    c.clearRect(0,0,256,80);
    const enamel=c.createLinearGradient(0,0,0,80);
    enamel.addColorStop(0,'#d9ded8');enamel.addColorStop(.6,'#c9d2cc');enamel.addColorStop(1,'#aeb8b4');
    c.fillStyle=enamel;c.fillRect(2,3,252,74);
    c.strokeStyle='#667673';c.lineWidth=2;c.strokeRect(5,6,246,68);
    c.fillStyle='#233d45';c.fillRect(6,7,22,66);
    c.fillStyle='#eef2e9';c.font='bold 12px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText('RP',17,42);
    c.font='bold 46px sans-serif';c.fillStyle='#1b2729';c.fillText(text,139,41,175);
    c.fillStyle='#7c8786';for(const x of [35,243]){c.beginPath();c.arc(x,40,3,0,Math.PI*2);c.fill();}
    texture.needsUpdate=true;
  }
  return {mesh,setNumber,dispose(){texture.dispose();material.dispose();geometry.dispose()}};
}

function rallyDoorNumbers(T,ghost){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=176;
  const c=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  const material=new T.MeshStandardMaterial({map:texture,metalness:.06,roughness:.44,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,transparent:ghost,opacity:ghost?.33:1});
  const group=new T.Group(),geometries=[];
  for(const side of [-1,1]){
    const corners=carFixtures.rally.doorNumber,order=side>0?[0,1,2,3]:[1,0,3,2];
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(order.flatMap(i=>{
      const [x,y,z]=corners[i];return [side*x,y,z];
    }),3));
    g.setAttribute('uv',new T.Float32BufferAttribute([0,1,1,1,0,0,1,0],2));
    g.setIndex([0,2,1,1,2,3]);g.computeVertexNormals();
    const panel=new T.Mesh(g,material);panel.name='Rally door number';group.add(panel);geometries.push(g);
  }
  let current;
  function setNumber(serial){
    if(current===serial)return;
    current=serial;
    c.fillStyle='#e9e7d9';c.fillRect(0,0,256,176);
    c.fillStyle='#22292b';c.fillRect(0,0,256,32);
    c.font='bold 19px sans-serif';c.textAlign='left';c.textBaseline='middle';
    c.fillStyle='#f1efdf';c.fillText('RAINPORT',11,17);
    c.fillStyle='#e18b31';c.fillRect(209,7,9,18);c.fillRect(224,7,20,18);
    c.textAlign='center';c.font='italic bold 134px Arial, sans-serif';c.fillStyle='#202325';
    c.fillText(String(serial||0).padStart(2,'0'),124,109,222);texture.needsUpdate=true;
  }
  return {group,setNumber,dispose(){texture.dispose();material.dispose();for(const g of geometries)g.dispose();}};
}

function createRaceCar(T,{color=0xe8763e,ghost=false,player=false,studio=false,appearance}={}){
  const object=new T.Group(), body=new T.Group();
  object.name=ghost?'GT27 ghost':studio?'GT27 studio':player?'GT27 driver':'GT27 rival';
  object.add(body);
  const pivot=new T.Group();pivot.rotation.y=Math.PI;body.add(pivot);
  const brakeLevel={value:0}, paint={value:new T.Color(appearance?.color??color)};
  const bareMaterial={value:0};
  const finish=gt27Material(T,paint,brakeLevel,ghost,bareMaterial);
  const ghostTint=ghost?new T.Color(0x79eddf):null;
  const ownedMaterials=[finish], ownedGeometry=[];
  const mesh=(name,parent)=>{const m=new T.Mesh(gt27Geometry(T,name),finish);parent.add(m);return m;};
  const wheels=[];
  const detailed=player||studio||ghost;
  const chassis=mesh(detailed?'Chassis':'rival',pivot);
  const components=new T.Group();pivot.add(components);
  const trim=new T.Group();components.add(trim);
  let bareFrame;
  const installation=new Map();
  let wingMesh,engineMesh,plate,windows,interior,doorNumbers,stickers;
  function prepareComponents(){
    if(wingMesh)return;
    for(const side of [-1,1])for(const front of [true,false]){
      const mount=new T.Group();
      components.add(mount);
      const wheel=new T.Mesh(partGeometry(T,3),finish);mount.add(wheel);
      wheel.rotation.y=side<0?Math.PI:0;
      wheels.push({wheel,mount,front,side});
    }
    wingMesh=new T.Mesh(partGeometry(T,5),finish);
    engineMesh=new T.Mesh(partGeometry(T,1),finish);
    components.add(wingMesh,engineMesh);
    plate=createPlate(T,ghost);trim.add(plate.mesh);
    const glass=ghost?finish:new T.MeshPhysicalMaterial({color:0x293c45,roughness:.115,metalness:.08,
      ior:1.52,clearcoat:.9,clearcoatRoughness:.085,transparent:true,opacity:.67,depthWrite:false,side:T.DoubleSide});
    if(!ghost){
      glass.forceSinglePass=true;
      glass.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
          'diffuseColor.a=mix(diffuseColor.a,.91,pow(1.-abs(dot(normalize(vViewPosition),normal)),3.));\n#include <opaque_fragment>');
      };
      if(!studio)glass.envMap=gt27Reflections(T);
      ownedMaterials.push(glass);
      interior=new T.Mesh(chassis.geometry,finish);trim.add(interior);
    }
    windows=new T.Mesh(chassis.geometry,glass);trim.add(windows);
  }
  const gtTrim=new T.Mesh(gt27RearFascia(T),finish);
  pivot.add(gtTrim);
  if(!ghost&&!studio)finish.envMap=gt27Reflections(T);

  const patches=[];
  const glows=[], fans=[],jets=[];
  if(!ghost&&!studio){
    const plane=new T.PlaneGeometry(1,1);ownedGeometry.push(plane);
    const groundPatch=(type,col,w,h,x,z,alpha,add)=>{
      const mat=new T.MeshBasicMaterial({map:gt27Texture(T,type),color:col,transparent:true,opacity:alpha,
        depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending,polygonOffset:true,polygonOffsetFactor:-2});
      const patch=new T.Mesh(plane,mat);patch.rotation.x=-Math.PI/2;
      patch.scale.set(w,h,1);patch.position.set(x,.028,z);patch.renderOrder=add?2:1;
      object.add(patch);ownedMaterials.push(mat);return patch;
    };
    groundPatch('shadow',0x010305,3.05,5.7,0,.01,.92,false);
    if(!player)patches.push(groundPatch('tail-pair',0xf41c12,1.8,2.0,0,2.42,.33,true));
    if(player)for(const x of [-.54,.54]){
      patches.push(groundPatch('reflection',0xf41c12,.72,2.0,x,2.42,.33,true));
      const mat=new T.SpriteMaterial({map:gt27Texture(T,'glow'),color:0xff251b,opacity:.61,
        blending:T.AdditiveBlending,depthWrite:false});
      const glow=new T.Sprite(mat);glow.position.set(x,.534,2.351);glow.scale.set(.71,.13,1);
      body.add(glow);glows.push(glow);ownedMaterials.push(mat);
    }
    if(player)for(const side of [-1,1]){
      const mat=new T.SpriteMaterial({map:gt27Texture(T,'glow'),color:0xb6d6e3,transparent:true,depthWrite:false,opacity:0});
      const fan=new T.Sprite(mat);fan.position.set(side*.90,.20,2.4);object.add(fan);ownedMaterials.push(mat);fans.push(fan);
    }
    const jetGeometry=new T.ConeGeometry(.049,.245,12,1,true);
    jetGeometry.translate(0,.1225,0);jetGeometry.rotateX(Math.PI/2);ownedGeometry.push(jetGeometry);
    const jetMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
      vertexShader:'varying float plume; void main(){plume=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying float plume; void main(){vec3 c=mix(vec3(.94,.91,.70),vec3(.24,.40,.79),smoothstep(.02,.6,plume));gl_FragColor=vec4(c,.36*pow(1.-plume,1.5));}'});
    ownedMaterials.push(jetMaterial);jetMaterial.forceSinglePass=true;
    for(const side of [-1,1]){
      const jet=new T.Mesh(jetGeometry,jetMaterial);jet.name='Nitro plume';jet.visible=false;body.add(jet);jets.push(jet);
    }
  }
  let steering=0, pitch=0, wheelAngle=0, oldTire=-1,oldWing=-1,oldEngine=-1,fixedSpec,fixture,appearanceKey;
  let variants=[0,0,0];
  function updateHardware(spec,type){
    for(const i of [1,2,3,4,5]){
      const model=spec?.length>3?spec[i]:0;
      let mesh=installation.get(i);
      if(model&&!mesh){mesh=new T.Mesh(undefined,finish);components.add(mesh);installation.set(i,mesh)}
      if(mesh){
        mesh.visible=Boolean(model);
        if(model)mesh.geometry=hardwareGeometry(T,model,variants[i]??0,type,true);
      }
    }
    const shellPresent=spec?.length>3?Boolean(spec[3]):true;
    chassis.visible=trim.visible=shellPresent;
    gtTrim.visible=type==='gt'&&shellPresent;
    if(interior&&spec?.length>3)interior.visible=false;
  }
  function updateParts(engineId,tire,wingId){
    if(!wheels.length)return;
    if(oldEngine!==engineId||oldTire!==tire||oldWing!==wingId)object.userData.visualSpec=[engineId,tire,wingId];
    if(tire!==oldTire){
      for(const {wheel} of wheels){
        wheel.visible=!!tire;
        if(tire){
          wheel.geometry=partGeometry(T,tire,variants[1],object.userData.carType);
        }
      }
      oldTire=tire;
    }
    if(oldWing!==wingId){
      wingMesh.visible=!!wingId;
      if(wingId){
        wingMesh.geometry=partGeometry(T,wingId,variants[2],object.userData.carType);
      }
      oldWing=wingId;
    }
    if(oldEngine!==engineId){
      engineMesh.visible=!!engineId;
      if(engineId)engineMesh.geometry=partGeometry(T,engineId,variants[0]);
      oldEngine=engineId;
    }
  }
  function setAppearance(next){
    const key=next?[next.carType??'gt',next.chassisId,next.plate,next.color,next.rawShell,next.sticker??0,...(next.spec??[]),...(next.partVariants??[])].join('/'):'fleet';
    if(key===appearanceKey)return;
    appearanceKey=key;
    paint.value.set(next?.color??color);
    bareMaterial.value=next?.rawShell?(next.spec[3]===8?.22:.66):0;
    if(ghostTint)finish.color.copy(paint.value).lerp(ghostTint,.58);
    fixedSpec=next?.spec;
    object.userData.chassisId=next?.chassisId??0;
    const type=normalizeCarType(next?.carType);
    const hasParts=detailed||type!=='gt'||!!fixedSpec;
    components.visible=!!hasParts;
    if(hasParts)prepareComponents();
    const styles=next?.partVariants??[0,0,0];
    if(variants[0]!==styles[0])oldEngine=-1;
    if(variants[1]!==styles[1]||object.userData.carType!==type)oldTire=-1;
    if(variants[2]!==styles[2]||object.userData.carType!==type)oldWing=-1;
    variants=styles;object.userData.partVariants=styles;
    fixture=carFixtures[type];object.userData.carType=type;
    chassis.geometry=gt27Geometry(T,hasParts?bodies[type]:'rival');
    if(!chassis.geometry.boundingBox)chassis.geometry.computeBoundingBox();
    object.userData.roofHeight=chassis.geometry.boundingBox.max.y;
    gtTrim.visible=type==='gt';
    if(next?.sticker&&!stickers){stickers=createCarStickers(T,ghost);trim.add(stickers.group);}
    stickers?.set(type,next?.sticker??0);
    if(type==='rally'&&!doorNumbers){doorNumbers=rallyDoorNumbers(T,ghost);trim.add(doorNumbers.group);}
    if(doorNumbers){
      doorNumbers.group.visible=type==='rally';
      if(type==='rally')doorNumbers.setNumber(next?.chassisId??0);
    }
    if(hasParts){
      const meshes=gt27Library(T).meshes;
      windows.geometry=meshes.get(chassis.geometry.name+':windows');
      windows.visible=windows.geometry.index.count>0;
      if(!ghost)windows.material.opacity=type==='rally'?.57:.72;
      if(interior){
        interior.visible=type!=='prototype';
        if(interior.visible){
          const cabin=type==='rally'?'rally':'gt',cabinKey=cabin+':cabin';
          if(!meshes.has(cabinKey))meshes.set(cabinKey,raceCabin(T,cabin));
          interior.geometry=meshes.get(cabinKey);
          interior.scale.set(...(fixture.cabinScale??[1,1,1]));
          interior.position.set(...(fixture.cabinOffset??[0,0,0]));
        }
      }
      for(const {mount,wheel,front,side} of wheels){
        mount.position.set(side*fixture.track,fixture.axle,front?fixture.front:fixture.rear);
        wheel.scale.setScalar(fixture.radius/.353);
      }
      wingMesh.position.set(...fixture.wing);wingMesh.scale.set(...fixture.wingScale);
      engineMesh.position.set(...fixture.engine);
      engineMesh.scale.set(...(fixture.engineScale??[1,1,1]));
      plate.mesh.position.set(...fixture.plate);
    }
    const [lx,ly,lz]=fixture.lamp;
    glows.forEach((glow,i)=>glow.position.set((i?1:-1)*lx,ly,-lz));
    patches.forEach((patch,i)=>{patch.position.z=-lz+.07;if(player)patch.position.x=(i?1:-1)*lx;});
    const [ex,ey,ez]=fixture.exhaust;
    jets.forEach((jet,i)=>jet.position.set((i?1:-1)*ex,ey,-ez+.008));
    plate?.setNumber(next?.plate??'GT 27');
    updateParts(fixedSpec?.[0]??1,fixedSpec?.[1]??3,fixedSpec?.[2]??5);
    updateHardware(fixedSpec,type);
  }
  setAppearance(appearance);
  function setAssemblyView(open){
    if(!studio)return;
    const type=object.userData.carType;
    const shellPresent=fixedSpec?.length>3?Boolean(fixedSpec[3]):true;
    if(open||!shellPresent){
      const geometry=partGeometry(T,0,0,type);
      if(!bareFrame){bareFrame=new T.Mesh(geometry,finish);pivot.add(bareFrame)}
      bareFrame.geometry=geometry;
    }
    if(bareFrame)bareFrame.visible=open||!shellPresent;
    chassis.visible=trim.visible=!open&&shellPresent;
    gtTrim.visible=!open&&shellPresent&&type==='gt';
    for(const [index,mesh] of installation)if(fixedSpec?.length>3){
      mesh.visible=Boolean(fixedSpec[index])&&(index!==3||!open);
      mesh.position.y=open?(index===4?.24:index===5?.36:0):0;
    }
    const spread=Number(open);
    for(const {mount,side} of wheels)mount.position.x=side*(fixture.track+spread*assemblyOffsets.wheel);
    engineMesh.position.y=fixture.engine[1]+spread*assemblyOffsets.engine;
    wingMesh.position.y=fixture.wing[1]+spread*assemblyOffsets.wing;
  }
  function update({speed=0,steer=0,brake=0,throttle=0,slip=0,wing=5,spec,dt=.016,time=0,nitroActive=false}={}){
    const v=Math.max(0,speed), s=Math.min(1,v/40), span=Math.max(0,Math.min(.1,dt));
    const damp=1-Math.exp(-span*11);
    steering+=(Math.max(-1,Math.min(1,steer))-steering)*damp;
    pitch+=((Number(brake)*-.027+Number(throttle)*.009)*s-pitch)*damp;
    body.rotation.set(pitch,0,steering*s*.026);
    body.position.y=.004*s*Math.sin(time*29);
    brakeLevel.value=Number(brake)||0;
    if(wheels.length&&components.visible){
      wheelAngle=(wheelAngle+v*span/fixture.radius)%(Math.PI*2);
      const models=spec??fixedSpec;
      updateParts(models?.[0]??1,models?.[1]??3,models?.[2]??wing);
      for(const {mount,front} of wheels){mount.rotation.order='YXZ';mount.rotation.y=front?-steering*.27:0;mount.rotation.x=wheelAngle;}
    }
    for(const p of patches){p.material.opacity=.28+brakeLevel.value*.48;p.scale.y=1.6+s*.9+brakeLevel.value*.55;}
    for(const g of glows){g.material.opacity=.27+brakeLevel.value*.46;g.scale.y=.10+brakeLevel.value*.07;}
    for(const jet of jets){
      jet.visible=Boolean(nitroActive);
      if(jet.visible)jet.scale.z=.68+.32*Math.sin(time*52+jet.position.x*7);
    }
    for(let i=0;i<fans.length;i++){
      const fan=fans[i], ripple=Math.sin(time*17+i*2);
      const spray=Math.max(0,Math.min(1,(v-8)/35));
      fan.visible=spray>.012;fan.scale.set(.65+spray*.9,.20+spray*.49,1);
      fan.position.z=-fixture.plate[2]-.15+spray*.71+ripple*.06;fan.position.y=.18+spray*.06;
      fan.material.opacity=spray*(.115+Math.min(1,Math.abs(slip))*.085+ripple*.016);
    }
  }
  function installationPose(slot,distance){
    const moved=[];
    function move(mesh,x,y,z){
      if(!mesh)return;
      moved.push([mesh,mesh.position.clone()]);
      mesh.position.x+=x*distance;mesh.position.y+=y*distance;mesh.position.z+=z*distance;
    }
    const frameVisible=bareFrame?.visible;
    switch(slot){
      case 0:move(bareFrame,0,.65,0);break;
      case 1:move(engineMesh,0,1.15,-.25);break;
      case 2:
        for(const {mount,side} of wheels)move(mount,side*.8,.12,0);
        move(installation.get(1),0,.55,0);break;
      case 3:move(wingMesh,0,.75,-.35);move(installation.get(2),0,.55,.3);break;
      case 4:
        if(bareFrame)bareFrame.visible=true;
        for(const mesh of [chassis,trim,gtTrim,installation.get(3)])move(mesh,0,1,0);
        break;
      case 5:move(installation.get(4),0,1.1,0);break;
      case 6:move(installation.get(5),-.8,.45,-.3);break;
    }
    return ()=>{
      for(const [mesh,position] of moved)mesh.position.copy(position);
      if(bareFrame)bareFrame.visible=frameVisible;
    };
  }
  return {object,update,setAppearance,setAssemblyView,installationPose,dispose(){
    plate?.dispose();doorNumbers?.dispose();stickers?.dispose();
    for(const m of ownedMaterials)m.dispose();
    for(const g of ownedGeometry)g.dispose();
  }};
}
export {createRaceCar};

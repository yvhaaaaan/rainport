import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createRaceCar} from './car-model.mjs';
import {assemblyOffsets,carFixtures} from './car-appearance.mjs';
import {assemblyMounts} from './assembly-geometry.mjs';

const selector = 'canvas.car-preview[data-car-preview]';
const pinOffsets = [[9,-17],[4,-9],[-8,-11],[9,-13],[8,-17],[-9,-10]];
const targets = new Map();
const pending = new Set();
const rearImages = new Map();
const srgb = Array.from({length: 256}, (_, index) => {
  const linear = index / 255;
  return Math.round(255 * (linear <= .0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - .055));
});
let frame = 0;
let studio;
let rearModel;
let resized;
let intersected;

export function retainCarPreviews(container){
  const previous=new Map();
  const key=canvas=>canvas.closest('.workshop-car')?'workshop':canvas.dataset.carPreview+'/'+(canvas.dataset.carType??'');
  for(const canvas of container.querySelectorAll(selector)){
    const id=key(canvas);
    if(!previous.has(id))previous.set(id,[]);
    previous.get(id).push(canvas);
  }
  return ()=>{
    for(const placeholder of container.querySelectorAll(selector)){
      const canvas=previous.get(key(placeholder))?.shift();
      if(!canvas)continue;
      for(const name of ['data-car-preview','data-parts','data-car-type','data-exploded','role','aria-label','aria-hidden']){
        const value=placeholder.getAttribute(name);
        if(value===null)canvas.removeAttribute(name);
        else canvas.setAttribute(name,value);
      }
      placeholder.replaceWith(canvas);
    }
  };
}

function makeStudio(appearance) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const fill = new THREE.HemisphereLight(0xeaf1fa, 0x494b50, 1.0);
  const key = new THREE.DirectionalLight(0xfff4e6, 2.0);
  const rim = new THREE.DirectionalLight(0xc9e2ff, 1.5);
  key.position.set(3, 8, 2);
  rim.position.set(-5, 4, -3);
  scene.add(fill, key, rim);
  const car = createRaceCar(THREE, {appearance, studio: true});
  scene.add(car.object);
  let renderer = null;
  let lost = false;
  const surface = document.createElement('canvas');
  try {
    const options = {alpha: true, antialias: true, powerPreference: 'low-power'};
    const context = surface.getContext('webgl2', options);
    if (context) {
      renderer = new THREE.WebGLRenderer({canvas: surface, context, ...options});
      renderer.setClearColor(0, 0);
      renderer.toneMapping=THREE.ACESFilmicToneMapping;
      let reflections;
      function lightStudio(){
        // The long softboxes reveal curvature across the fenders and glazing.
        const environment=new RoomEnvironment(),filter=new THREE.PMREMGenerator(renderer);
        reflections?.dispose();
        try{
          reflections=filter.fromScene(environment,.015);
          scene.environment=reflections.texture;
        }finally{filter.dispose();environment.dispose();}
      }
      lightStudio();
      surface.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        lost = true;
        for (const canvas of targets.keys()) queuePreview(canvas);
      });
      surface.addEventListener('webglcontextrestored', () => {
        lightStudio();
        lost = false;
        for (const canvas of targets.keys()) queuePreview(canvas);
      });
    }
  } catch {
    // The same model can be projected onto a 2D canvas on devices without WebGL 2.
  }
  return {car, scene, camera, get renderer() { return lost ? null : renderer; }};
}

function pointOnCanvas(camera, point, width, height) {
  const p = new THREE.Vector3(...point).project(camera);
  return [(p.x + 1) * width / 2, (1 - p.y) * height / 2];
}

function placePins(canvas, camera, width, height, appearance, exploded) {
  const holder = canvas.closest('.car-studio');
  const labels = [];
  for (const pin of holder?.querySelectorAll('[data-part-anchor]') || []) {
    const index=Number(pin.dataset.partAnchor);
    if (!pinOffsets[index]) continue;
    const fixture=carFixtures[appearance.carType]||carFixtures.gt;
    const mounts=assemblyMounts[appearance.carType];
    const spread=exploded&&appearance.spec[index]?1:0;
    const point=[[0,fixture.engine[1]+.45+spread*assemblyOffsets.engine,-fixture.engine[2]],
      [fixture.track+spread*assemblyOffsets.wheel,fixture.axle,-fixture.front],
      [0,fixture.wing[1]+.26*fixture.wingScale[1]+spread*assemblyOffsets.wing,-fixture.wing[2]],
      [mounts.width,.37,-.06],[0,mounts.cabin[1]+.43+spread*.24,-mounts.cabin[2]],
      [-.45,.40+spread*.36,fixture.engine[2]<0?-.30:.65]][index];
    const [x, y] = pointOnCanvas(camera, point, width, height);
    const [horizontal, vertical] = pinOffsets[index];
    const half = pin.offsetWidth / 2, labelHeight = pin.offsetHeight;
    const margin = Math.min(width / 3, half + 5);
    const labelX = THREE.MathUtils.clamp(x + horizontal * width / 100, margin, width - margin);
    const preferredY = y + vertical * height / 100;
    const neighbors = labels.filter(label => Math.abs(label.x - labelX) < label.half + half + 4);
    const candidates = [preferredY, ...neighbors.flatMap(label => [label.top - 4, label.bottom + labelHeight + 4])]
      .filter(bottom => bottom >= labelHeight + 4 && bottom <= height - 4 &&
        neighbors.every(label => bottom <= label.top - 4 || bottom - labelHeight >= label.bottom + 4));
    candidates.sort((a, b) => Math.abs(a - preferredY) - Math.abs(b - preferredY));
    const labelY = candidates[0] ?? THREE.MathUtils.clamp(preferredY, labelHeight + 4, height - 4);
    labels.push({x: labelX, half, bottom: labelY, top: labelY - labelHeight});
    const above = y < labelY - labelHeight / 2;
    const dx = x - labelX, dy = y - (above ? labelY - labelHeight : labelY);
    pin.style.left = labelX / width * 100 + '%';
    pin.style.top = labelY / height * 100 + '%';
    pin.style.setProperty('--leader-length', Math.hypot(dx, dy) + 'px');
    pin.style.setProperty('--leader-angle', -Math.atan2(dx, dy) + 'rad');
    pin.setAttribute('data-anchored', '');
    pin.toggleAttribute('data-leader-above', above);
  }
}

function drawStudioFloor(ctx, width, height, camera, appearance) {
  const floor = ctx.createLinearGradient(0, 0, 0, height);
  floor.addColorStop(0, '#46555d');
  floor.addColorStop(.51, '#99a6aa');
  floor.addColorStop(.78, '#afbabd');
  floor.addColorStop(1, '#96a3a7');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, width, height);
  // A contact shadow grounds the model without adding racing effects or a second camera.
  const [x, y] = pointOnCanvas(camera, [0, .02, 0], width, height);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(camera.position.z>0?-.32:.32);
  ctx.scale(width * .39, height * .18);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, '#111e2c64');
  shadow.addColorStop(.54, '#111e2c3b');
  shadow.addColorStop(1, '#111e2c00');
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  const f=carFixtures[appearance.carType]||carFixtures.gt;
  for(const side of [-1,1])for(const z of [f.front,f.rear]){
    const [u,v]=pointOnCanvas(camera,[side*f.track,.015,-z],width,height);
    ctx.save();ctx.translate(u,v);ctx.scale(width*.049,height*.020);
    const contact=ctx.createRadialGradient(0,0,0,0,0,1);
    contact.addColorStop(0,'#111a22bd');contact.addColorStop(1,'#111a2200');
    ctx.fillStyle=contact;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
}

export function drawModel2d(ctx, model, camera, appearance, width, height) {
  const faces = [];
  const transform = new THREE.Matrix4();
  const projectedView = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const point = new THREE.Vector3();
  const light = new THREE.Vector3(.42, .84, .34).normalize();
  const incident=camera.getWorldDirection(new THREE.Vector3()), reflected=new THREE.Vector3();
  const softbox=new THREE.Vector3(-.62,.68,.39).normalize();
  const orientation = new THREE.Matrix3();
  const finish = new THREE.Color(appearance.color);
  const tone = value => srgb[Math.floor(255 * THREE.MathUtils.clamp(value, 0, 1))];
  model.updateMatrixWorld(true);
  model.traverseVisible(mesh => {
    const geometry = mesh.geometry;
    const surface = geometry?.getAttribute('gtSurface');
    if (!surface) return;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const color = geometry.getAttribute('color');
    const indices = geometry.getIndex();
    const coordinates = new Float32Array(position.count * 3);
    transform.multiplyMatrices(projectedView, mesh.matrixWorld);
    orientation.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(transform);
      coordinates.set([(point.x + 1) * width / 2, (1 - point.y) * height / 2, point.z], i * 3);
    }
    const count = indices?.count || position.count;
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = indices ? [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)] : [i, i + 1, i + 2];
      const x = a * 3, y = b * 3, z = c * 3;
      const angle = (coordinates[y] - coordinates[x]) * (coordinates[z + 1] - coordinates[x + 1]) -
        (coordinates[z] - coordinates[x]) * (coordinates[y + 1] - coordinates[x + 1]);
      if (Math.abs(angle) < .15) continue;
      const material = surface.getZ(a);
      const paint = material < .16;
      point.fromBufferAttribute(normal,a).applyMatrix3(orientation).normalize();
      const glass=geometry.name==='Tinted glazing';
      if(glass&&point.dot(incident)>.03)continue;
      reflected.copy(incident).reflect(point);
      const brightness=.32+.20*(point.y+1)+.59*Math.max(0,point.dot(light));
      const gloss=1-surface.getX(a);
      const band=Math.exp(-((reflected.y-.33)**2)/.013)*(.70+.30*reflected.x);
      const highlight=(.20*band+.46*Math.max(0,reflected.dot(softbox))**12)*gloss**3;
      const base = paint ? finish : {r: color.getX(a), g: color.getY(a), b: color.getZ(a)};
      const rgb = material > .84 ? 'rgb(250,46,49)' : material > .50 ? 'rgb(213,234,243)' :
        'rgb(' + tone(base.r*brightness+highlight*.88) + ',' + tone(base.g*brightness+highlight*.95) + ',' + tone(base.b*brightness+highlight) + ')';
      const opacity=glass?.46+.36*(1-Math.abs(incident.dot(point)))**2:1;
      faces.push({coordinates, x, y, z, depth: coordinates[x + 2] + coordinates[y + 2] + coordinates[z + 2], rgb,opacity});
    }
  });
  faces.sort((a, b) => b.depth - a.depth);
  ctx.lineWidth = .5;
  for (const {coordinates, x, y, z, rgb,opacity} of faces) {
    ctx.beginPath();
    ctx.moveTo(coordinates[x], coordinates[x + 1]);
    ctx.lineTo(coordinates[y], coordinates[y + 1]);
    ctx.lineTo(coordinates[z], coordinates[z + 1]);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = rgb;
    ctx.globalAlpha=opacity;
    ctx.fill();
    if(opacity===1)ctx.stroke();
  }
  ctx.globalAlpha=1;
  // Both liveries use their actual plate and sticker textures in the compatible view.
  model.traverseVisible(mesh=>{
    if(mesh.name!=='GT27 rear number'&&mesh.name!=='Rally door number'&&mesh.name!=='Race sticker')return;
    orientation.getNormalMatrix(mesh.matrixWorld);
    point.fromBufferAttribute(mesh.geometry.attributes.normal,0).applyMatrix3(orientation).normalize();
    if(point.dot(incident)>-.25)return;
    const image=mesh.material.map.image;
    const [[x,y],[rightX,rightY],[downX,downY]]=(mesh.name==='Race sticker'?[0,4,10]:[0,1,2]).map(i=>{
      point.fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(mesh.matrixWorld).project(camera);
      return [(1+point.x)*width/2,(1-point.y)*height/2];
    });
    ctx.save();
    ctx.transform((rightX-x)/image.width,(rightY-y)/image.width,(downX-x)/image.height,(downY-y)/image.height,x,y);
    ctx.drawImage(image,0,0);ctx.restore();
  });
}

export function compatibleRearCar(appearance) {
  const key = [appearance.carType||'gt',appearance.plate,appearance.color,appearance.rawShell,appearance.sticker??0,...appearance.spec,...(appearance.partVariants??[])].join('/');
  if (rearImages.has(key)) return rearImages.get(key);
  const car = rearModel ||= createRaceCar(THREE, {appearance, studio: true});
  car.setAppearance(appearance);
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 160;
  const roof=car.object.userData.roofHeight, halfHeight=Math.max(.8,roof*.63);
  const camera = new THREE.OrthographicCamera(-2*halfHeight, 2*halfHeight, halfHeight, -halfHeight, .01, 16);
  camera.position.set(0, roof+.12, 6.8);
  camera.lookAt(0, roof*.49, 0);
  camera.updateMatrixWorld();
  drawModel2d(canvas.getContext('2d'), car.object, camera, appearance, canvas.width, canvas.height);
  const fixture=carFixtures[appearance.carType]||carFixtures.gt;
  const lights = [-1, 1].map(side => fixture.lights.map(([x, y, z]) =>
    pointOnCanvas(camera, [side * x, y, -z], 1, 1)));
  const [ex,ey,ez]=fixture.exhaust;
  const exhaust=[-1,1].map(side=>pointOnCanvas(camera,[side*ex,ey,-ez],1,1));
  const rear = {canvas, lights,exhaust};
  if (rearImages.size >= 16) rearImages.delete(rearImages.keys().next().value);
  rearImages.set(key, rear);
  return rear;
}

function drawPreview(canvas, appearance) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height || !appearance) return;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) return;
  if (!studio) studio = makeStudio(appearance);
  const {camera, car, scene, renderer} = studio;
  car.setAppearance(appearance);
  const exploded=canvas.hasAttribute('data-exploded');
  car.setAssemblyView(exploded);
  const aspect = width / height;
  const front=!!canvas.closest('.type-card');
  camera.position.set(7.2,exploded?4.8:3.15,front?-8.2:8.2);
  camera.lookAt(0,car.object.userData.roofHeight*.46+(exploded?.31:0),0);
  const lensHeight = Math.max(exploded?3.10:2.60, (exploded?6:5.5) / aspect);
  camera.left = -lensHeight * aspect / 2;
  camera.right = -camera.left;
  camera.top = lensHeight / 2;
  camera.bottom = -camera.top;
  camera.near = .01;
  camera.far = 40;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const density = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(950000 / (width * height)));
  const rw = Math.max(2, Math.round(width * density)), rh = Math.max(2, Math.round(height * density));
  if (canvas.width !== rw || canvas.height !== rh) {
    canvas.width = rw;
    canvas.height = rh;
  }
  drawStudioFloor(ctx, rw, rh, camera, appearance);
  car.update({spec: appearance.spec});
  const firstPose=canvas.hasAttribute('data-fit-slot')&&!canvas.hasAttribute('data-fit-start');
  if(firstPose)canvas.dataset.fitStart=String(performance.now());
  const distance=Math.max(0,1-(performance.now()-Number(canvas.dataset.fitStart))/760);
  const restorePose=distance>0?car.installationPose(Number(canvas.dataset.fitSlot),distance**2):null;
  try{
  let drawn = false;
  if (renderer) {
    renderer.setSize(rw, rh, false);
    try {
      renderer.render(scene, camera);
      if (!renderer.getContext().isContextLost()) {
        ctx.drawImage(renderer.domElement, 0, 0);
        drawn = true;
      }
    } catch {
      // Retain the compatible rendering when an active graphics device resets.
    }
  }
  if (!drawn) drawModel2d(ctx, car.object, camera, appearance, rw, rh);
  canvas.dataset.renderer = drawn ? 'webgl2' : 'canvas2d';
  }finally{restorePose?.();}
  if(firstPose)canvas.dispatchEvent(new Event('assemblyframe'));
  if(restorePose)queuePreview(canvas);
  canvas.dataset.renderedCarType = appearance.carType||'gt';
  canvas.dataset.renderedSticker = String(appearance.sticker??0);
  placePins(canvas, camera, width, height,appearance,exploded);
}

function drawQueuedPreview() {
  frame = 0;
  const canvas = pending.values().next().value;
  if (!canvas) return;
  pending.delete(canvas);
  const entry = targets.get(canvas);
  if (entry?.visible && canvas.isConnected) drawPreview(canvas, entry.appearance);
  if (pending.size&&!frame) frame = requestAnimationFrame(drawQueuedPreview);
}

function queuePreview(canvas) {
  if (!targets.get(canvas)?.visible) return;
  pending.add(canvas);
  if (!frame) frame = requestAnimationFrame(drawQueuedPreview);
}

export function renderCarPreviews(root, appearanceFor) {
  const canvases = new Set(root.querySelectorAll(selector));
  for (const canvas of targets.keys()) {
    if (canvases.has(canvas)) continue;
    resized?.unobserve(canvas);
    intersected?.unobserve(canvas);
    targets.delete(canvas);
    pending.delete(canvas);
  }
  if (!canvases.size) return;
  if (!resized && window.ResizeObserver) {
    resized = new ResizeObserver(entries => {
      for (const {target} of entries) queuePreview(target);
    });
  }
  if (!intersected && window.IntersectionObserver) {
    intersected = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        const entry = targets.get(target);
        if (!entry) continue;
        entry.visible = isIntersecting;
        if (isIntersecting) queuePreview(target);
      }
    });
  }
  for (const canvas of canvases) {
    const appearance = appearanceFor(canvas);
    if (targets.has(canvas)) {
      targets.get(canvas).appearance = appearance;
    } else {
      targets.set(canvas, {appearance, visible: !intersected});
      resized?.observe(canvas);
      intersected?.observe(canvas);
    }
    queuePreview(canvas);
  }
}

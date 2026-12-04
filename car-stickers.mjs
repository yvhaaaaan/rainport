import {drawSticker} from './stickers.mjs';

// Top and bottom heights followed by surface depths in a 5 × 3 grid.
const mounts = {
  gt: {
    side: [0.595, 0.355, 0.917, 0.925, 0.936, 0.951, 0.981, 0.902, 0.912, 0.927, 0.945, 0.982, 0.902, 0.912, 0.924, 0.938, 0.976],
    rear: [0.46, 0.29, -2.239, -2.272, -2.293, -2.294, -2.295, -2.253, -2.334, -2.337, -2.293, -2.294, -2.236, -2.317, -2.3, -2.37, -2.304],
  },
  rally: {
    side: [0.82, 0.57, 0.917, 0.912, 0.912, 0.914, 0.923, 0.927, 0.925, 0.926, 0.94, 0.94, 0.929, 0.938, 0.939, 0.942, 0.944],
    rear: [0.66, 0.48, -1.907, -1.944, -1.964, -1.981, -1.992, -1.929, -1.964, -1.985, -1.993, -1.994, -1.949, -1.985, -2.005, -2.005, -1.994],
  },
  classic: {
    side: [0.74, 0.52, 0.84, 0.845, 0.851, 0.856, 0.861, 0.836, 0.838, 0.842, 0.845, 0.851, 0.834, 0.839, 0.846, 0.852, 0.86],
    rear: [0.59, 0.42, -2.088, -2.122, -2.146, -2.161, -2.17, -2.046, -2.08, -2.103, -2.119, -2.128, -2.056, -2.09, -2.113, -2.128, -2.137],
  },
  prototype: {
    side: [0.399, 0.225, 0.947, 0.931, 0.929, 0.943, 0.958, 0.93, 0.954, 0.964, 0.962, 0.949, 0.887, 0.892, 0.896, 0.9, 0.9],
    rear: [0.532, 0.416, -2.098, -2.139, -2.169, -2.188, -2.188, -2.188, -2.188, -2.188, -2.188, -2.188, -2.183, -1.118, -0.475, -0.5, -0.573],
  },
};

function fitPanel(geometry,profile,side,type) {
  const [top,bottom,...depth]=profile,positions=[],uv=[],indices=[];
  for(let row=0;row<3;row++)for(let col=0;col<5;col++){
    const u=col/4,v=row/2,y=top+(bottom-top)*v;
    const sample=side<0?4-col:col,d=depth[row*5+sample];
    if(side)positions.push(side*d,y,-.025-.615*sample/4);
    else positions.push(type==='prototype'?.68-.32*u:.76-.46*u,y,d);
    uv.push(u,1-v);
    if(row<2&&col<4){
      const i=row*5+col;indices.push(i,i+5,i+1,i+1,i+5,i+6);
    }
  }
  geometry.attributes.position.array.set(positions);geometry.attributes.position.needsUpdate=true;
  geometry.attributes.uv.array.set(uv);geometry.attributes.uv.needsUpdate=true;
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
}

export function createCarStickers(T,ghost) {
  const canvas=document.createElement('canvas');canvas.width=336;canvas.height=162;
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.03,
    opacity:ghost?.43:1,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2});
  const group=new T.Group();
  const panels=[1,-1,0].map(side=>{
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(45),3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(30),2));
    const mesh=new T.Mesh(geometry,material);mesh.name='Race sticker';group.add(mesh);
    return {side,geometry};
  });
  let fitted,design;
  return {group,set(type,id){
    group.visible=Boolean(id);
    if(!id)return;
    if(type!==fitted){
      for(const {geometry,side} of panels)fitPanel(geometry,mounts[type][side?'side':'rear'],side,type);
      fitted=type;
    }
    if(id!==design){drawSticker(canvas,id);texture.needsUpdate=true;design=id;}
  },dispose(){for(const {geometry} of panels)geometry.dispose();material.dispose();texture.dispose();}};
}

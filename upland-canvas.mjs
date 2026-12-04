import * as T from 'three';
import {makeLandmark} from './landmark-mesh.mjs';
import {uplandSites,drawUplandSite} from './upland-landmarks.mjs';
import {crossSection,firsAt,groundAt,hash} from './upland-terrain.mjs';
import {mountainPanorama} from './upland-sky.mjs';

const sprites=new Map(),swatches=new Map();
function fill(ctx,pts,c){ctx.fillStyle=c;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();}
function color(hex,light=1){
  const k=hex+'/'+light;if(swatches.has(k))return swatches.get(k);
  const result='#'+new T.Color(hex).multiplyScalar(light).getHexString();swatches.set(k,result);return result;
}
// The compatibility renderer rasterizes each original 3-D landmark once with the Canvas
// API. It runs on machines with no WebGL context, including the offline HTML build.
function sprite(type,side){
  const key=type+'/'+side;if(sprites.has(key))return sprites.get(key);
  const mesh=makeLandmark(type,null,null,b=>drawUplandSite(type,b)),faces=[];
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  const norm=new T.Vector3(),other=new T.Vector3(),C=new T.Color();
  for(const child of mesh.children){
    const {position:p,color:c}=child.geometry.attributes,indices=child.geometry.index.array;
    for(let i=0;i<indices.length;i+=3){
      const vs=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(p,indices[i+j]));
      const pts=vs.map(({x,y,z})=>[x-z*.29*side,-y-z*.073]);
      pts.forEach(([x,y])=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);});
      norm.crossVectors(other.subVectors(vs[1],vs[0]),vs[2].clone().sub(vs[0])).normalize();
      C.fromBufferAttribute(c,indices[i]).multiplyScalar(.78+.16*Math.abs(norm.y)+.13*Math.abs(norm.x));
      faces.push({pts,depth:vs.reduce((a,v)=>a+v.z+side*v.x*.29,0),paint:'#'+C.getHexString()});
    }child.geometry.dispose();
  }
  const canvas=document.createElement('canvas'),s=Math.min(13,390/(x1-x0),280/(y1-y0));
  canvas.width=Math.ceil((x1-x0)*s+4);canvas.height=Math.ceil((y1-y0)*s+4);
  const ctx=canvas.getContext('2d');ctx.translate(2-x0*s,2-y0*s);ctx.scale(s,s);
  faces.sort((a,b)=>b.depth-a.depth).forEach(f=>fill(ctx,f.pts,f.paint));
  const result={canvas,x:x0-2/s,y:y0-2/s,w:canvas.width/s,h:canvas.height/s};
  sprites.set(key,result);return result;
}
export function inlandCanvasBackdrop(ctx,id,d,heading,w,h,hz,project){
  const pano=mountainPanorama(id),angle=1.16,view=pano.width*angle/(Math.PI*2),mid=pano.width*(.75-heading/(2*Math.PI));
  // The inside of the WebGL dome has its panorama longitude running right to left.
  ctx.save();ctx.translate(w,0);ctx.scale(-1,1);
  const sh=view*h/w,top=pano.height*.5-sh*hz/h;
  for(let j=-2;j<=2;j++)ctx.drawImage(pano,(j*pano.width-mid+view/2)*w/view,-top*h/sh,pano.width*w/view,pano.height*h/sh);
  ctx.restore();ctx.fillStyle=id==='alpine'?'#718178':'#ac8c72';ctx.fillRect(0,hz+1,w,h);
  const first=Math.floor(d/10),dist=id==='alpine'?48:45;
  for(const side of [-1,1]){
    let prev=null;
    for(let i=first+dist;i>=first;i--){
      const z=Math.max(-5,i*10-d),q=project(z),section=crossSection(id,i*10,side);
      const row=section.map(([x,y])=>[q.x+x*61*q.s,q.y-y*q.s*52]);
      if(prev)for(let j=row.length-2;j>=1;j--)fill(ctx,[row[j],row[j+1],prev[j+1],prev[j]],color(section[j+1][2],.89+(i%3)*.035));
      prev=row;
    }
  }
}
function fir(ctx,p,x,y,h,seed){
  const cx=p.x+x*61*p.s,base=p.y-y*52*p.s,H=h*52*p.s,W=H*(.215+seed*.045);
  if(cx+W<0||cx-W>ctx.canvas.width||H<2)return;
  ctx.fillStyle='#665a47';ctx.fillRect(cx-W*.082,base-H*.31,W*.164,H*.31);
  const shape=[];
  for(const side of [-1,1]){
    const pts=[[cx,base-H]];
    for(let k=4;k>=0;k--){
      const y=base-H*(.12+k*.157),w=W*(1-k*.162);
      pts.push([cx+side*w*.78,y-H*.07],[cx+side*w,y],[cx+side*w*.49,y-H*.028]);
    }
    if(side===-1)shape.push(...pts);else shape.push(...pts.reverse());
  }
  fill(ctx,shape,['#37564a','#40604e','#496854'][Math.floor(seed*3)]);
}
function gallery(ctx,d,pos,project){
  const p=(z,x,y)=>{const q=project(z+pos-d);return[q.x+x*61*q.s,q.y-y*52*q.s];};
  for(let z=18;z>=-17;z-=7){
    if(pos+z<d-6)continue;
    for(const s of [-1,1])fill(ctx,[p(z,s*9.48,0),p(z,s*10.07,0),p(z,s*10.07,7.1),p(z,s*9.48,7.1)],'#929c95');
    fill(ctx,[p(z,-10.7,7.17),p(z,10.7,7.17),p(z,10.7,7.82),p(z,-10.7,7.82)],'#89948d');
    const near=Math.max(z-7,d-pos-5);if(near>=z)continue;
    fill(ctx,[p(z,-10.8,7.82),p(z,10.8,7.82),p(near,10.8,7.82),p(near,-10.8,7.82)],'#b1b5ab');
  }
}
export function inlandCanvasObjects(ctx,id,course,d,project){
  const items=[],first=Math.floor(d/11);
  if(id==='alpine')for(let i=first;i<first+42;i++)for(const [pos,x,h,v] of firsAt(i*11)){
    if(pos<d-4)continue;items.push({pos,x,h,v,tree:true});
  }
  for(const [type,pos,x] of uplandSites[id])if(pos>d-26&&pos<d+540)items.push({pos,type,x});
  for(const pos of [24,course.split,course.length])if(pos>=d-4&&pos<d+380)items.push({pos,type:'timing',x:0});
  for(let i=Math.floor(d/16);i<Math.floor(d/16)+23;i++)if(i*16>=d-3)items.push({pos:i*16,type:'marker',x:0});
  items.sort((a,b)=>b.pos-a.pos);
  // A tree on the far wall of a switchback can project onto nearer pavement. Cache
  // the visible road crest by depth and screen column so its trunk disappears there.
  const crests=[],cols=90,width=ctx.canvas.width/cols;
  let crest=new Float32Array(cols).fill(ctx.canvas.height);
  for(let metres=0;metres<=550;metres+=7){
    const q=project(metres),next=crest.slice(),first=Math.max(0,Math.ceil((q.x-q.wide)/width)),last=Math.min(cols-1,Math.floor((q.x+q.wide)/width));
    for(let i=first;i<=last;i++)next[i]=Math.min(next[i],q.y);
    crests.push(next);crest=next;
  }
  for(const {pos,type,x,h,v,tree} of items){
    const q=project(Math.max(-6,pos-d)),scale=q.s*56;
    if(tree){
      const y=groundAt(crossSection(id,pos,Math.sign(x)),x),cx=q.x+x*q.s*61;
      const col=Math.floor(cx/width),depth=Math.min(crests.length-1,Math.max(0,Math.floor((pos-d-7)/7)));
      const clip=col>=0&&col<cols?crests[depth][col]:ctx.canvas.height,base=q.y-y*52*q.s;
      if(clip>=base)fir(ctx,q,x,y,h,v);
      else if(clip>base-h*52*q.s){
        ctx.save();ctx.beginPath();ctx.rect(0,0,ctx.canvas.width,Math.max(0,clip));ctx.clip();
        fir(ctx,q,x,y,h,v);ctx.restore();
      }
      continue;
    }
    if(type==='gallery'){gallery(ctx,d,pos,project);continue;}
    if(pos<d-4)continue;
    if(type==='timing'){
      ctx.fillStyle='#687371';for(const s of [-1,1])ctx.fillRect(q.x+s*8.7*61*q.s,q.y-5.9*scale,.23*scale,5.9*scale);
      ctx.fillStyle=id==='alpine'?'#598480':'#ae7548';ctx.fillRect(q.x-8.7*61*q.s,q.y-6.08*scale,17.4*61*q.s,.34*scale);
      for(let j=0;j<12;j++){ctx.fillStyle=j%2?'#4d5b58':'#e4deca';ctx.fillRect(q.x+(j-6)*.47*scale,q.y-6.23*scale,.47*scale,.52*scale);}continue;
    }
    if(type==='marker'){
      for(const s of [-1,1]){
        const cx=q.x+s*8.23*61*q.s;
        if(id==='alpine'){ctx.fillStyle='#e7e4ca';ctx.fillRect(cx,q.y-scale,scale*.16,scale);ctx.fillStyle='#494e48';ctx.fillRect(cx,q.y-scale*.88,scale*.17,scale*.22);}
        else if((Math.floor(pos/16)%2===0)===(s<0)){ctx.fillStyle='#c1a47f';ctx.fillRect(cx-scale*.42,q.y-scale*.67,scale*.88,scale*.67);}
      }continue;
    }
    const image=sprite(type,Math.sign(x));ctx.drawImage(image.canvas,q.x+x*q.s*61+image.x*scale,q.y+image.y*scale,image.w*scale,image.h*scale);
  }
}

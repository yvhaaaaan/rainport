import * as T from 'three';
import {hash} from './upland-terrain.mjs';

const panoramas=new Map();
// Noise in world metres makes the distant ranges keep the same gullies, snow line and
// aspect when the driver rounds a hairpin. A cylindrical height field, shaded once on
// the CPU, also works in the Canvas renderer and never incurs a per-frame raymarch.
const cells=Float32Array.from({length:65536},(_,i)=>hash(i));
function noise(x,z){
  const a=Math.floor(x),b=Math.floor(z);let u=x-a,v=z-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
  const k=((b&255)<<8)+(a&255),h=((b+1&255)<<8)+(a&255),next=(a+1)&255;
  const c=cells[k],d=cells[h];
  return (c+(cells[(k&65280)+next]-c)*u)*(1-v)+(d+(cells[(h&65280)+next]-d)*u)*v;
}
function tint(a,b,t){return a.map((v,i)=>v+(b[i]-v)*t);}
function ridgePanorama(c,id){
  const alpine=id==='alpine',ctx=c.getContext('2d'),w=c.width,h=c.height,zero=h*.52,px=h/Math.PI;
  const bottom=Math.ceil(zero+62),top=Math.floor(zero-px*.68),image=ctx.getImageData(0,top,w,bottom-top);
  const pixels=image.data,steps=174,start=680,step=41;
  const heights=new Float32Array(w*steps),range=new Float32Array(steps),cos=[],sin=[];
  for(let j=0;j<steps;j++)range[j]=start+j*step;
  const groups=[13,17].map((count,g)=>Array.from({length:count},(_,i)=>{
    const theta=(i+.15+hash(i+g*51)*.59)*2*Math.PI/count,r=g===0?3450+hash(i+19)*750:5260+hash(i+38)*890;
    const high=alpine?(g?1160:955)+hash(i+g*9+4)*(g?1590:1090):(g?590:455)+hash(i+13)*(g?820:520);
    return [Math.cos(theta)*r,Math.sin(theta)*r,high,.76+.28*hash(i+9)];
  }));
  for(let col=0;col<w;col++){
    const theta=col*2*Math.PI/w;cos[col]=Math.cos(theta);sin[col]=Math.sin(theta);
    const near=[];
    for(const chain of groups){const a=Math.floor(col*chain.length/w);
      for(let i=-1;i<=1;i++)near.push(chain[(a+i+chain.length)%chain.length]);
    }
    for(let j=0;j<steps;j++){
      const r=range[j],x=cos[col]*r,z=sin[col]*r;
      let elev=-270;
      for(const [cx,cz,high,slope] of near){
        const dx=x-cx,dz=z-cz;
        elev=Math.max(elev,high-Math.hypot(dx,dz)*slope*(alpine?1:.78));
      }
      const folds=(noise(x*.0022,z*.0022)-.50)*290+(noise(x*.006,z*.006)-.5)*122+
        (noise(x*.019,z*.019)-.5)*43+(noise(x*.061,z*.061)-.5)*16;
      const bedrock=alpine?elev+folds:Math.round((elev+folds*.65)/38)*23+(elev+folds*.65)*.4;
      heights[col*steps+j]=bedrock- (alpine?193:122);
    }
  }
  for(let col=0;col<w;col++){
    const sx=cos[col],sz=sin[col];let horizon=bottom;
    for(let j=0;j<steps-1;j++){
      const r=range[j],y=heights[col*steps+j],row=Math.max(top,Math.round(zero-px*Math.atan2(y,r)));
      if(row>=horizon)continue;
      const zSlope=(heights[col*steps+j+1]-y)/step;
      const xSlope=(heights[((col+1)%w)*steps+j]-heights[((col+w-1)%w)*steps+j])/(2*r*2*Math.PI/w);
      const nx=-zSlope*sx+xSlope*sz,nz=-zSlope*sz-xSlope*sx;
      const sun=(.34+nx*.69+nz*.49)/Math.hypot(nx,1,nz),lit=Math.max(0,Math.min(1,(sun+.19)/1.22));
      const x=sx*r,z=sz*r,variation=noise(x*.031,z*.031);
      const haze=.10+.42*(r/8000),altitude=y+(noise(x*.003,z*.003)-.5)*180;
      let rgb;
      if(alpine){
        const snow=altitude-680+sun*155-Math.min(2.2,Math.hypot(nx,nz))*148+(variation-.5)*133;
        const rock=tint([69,87,98],[148,147,133],lit);
        if(altitude<330)rgb=tint([61,82,83],[110,128,108],lit);
        else rgb=rock;
        if(snow>0)rgb=tint(rgb,tint([143,169,188],[241,239,221],lit),Math.min(1,snow/62));
        rgb=tint(rgb,[153,178,190],haze);
      }else{
        const stone=tint([113,79,67],[198,149,105],lit);
        if(Math.floor((altitude+variation*15)/44)%4===0)for(let i=0;i<3;i++)stone[i]*=.91;
        rgb=tint(stone,[216,182,144],haze);
      }
      const grain=(variation-.5)*9;
      for(let v=row;v<horizon;v++){const k=((v-top)*w+col)*4;
        pixels[k]=rgb[0]+grain;pixels[k+1]=rgb[1]+grain;pixels[k+2]=rgb[2]+grain;pixels[k+3]=255;}
      horizon=row;
    }
  }
  ctx.putImageData(image,0,top);
}
export function mountainPanorama(id){
  if(panoramas.has(id))return panoramas.get(id);
  const alpine=id==='alpine',c=document.createElement('canvas'),w=c.width=2048,h=c.height=1024,ctx=c.getContext('2d');
  const grad=ctx.createLinearGradient(0,142,0,555);
  for(const [f,col] of (alpine?[[0,'#47729d'],[.60,'#8daec9'],[.94,'#d6dfdf'],[1,'#b0c1bd']]:
    [[0,'#6f90a9'],[.48,'#a8b6b8'],[.83,'#dfc5a4'],[1,'#edcba5']]))grad.addColorStop(f,col);
  ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
  const top=205,cloudBase=492,img=ctx.getImageData(0,top,w,cloudBase-top);
  for(let y=top;y<cloudBase;y++)for(let x=0;x<w;x++){
    const alt=(cloudBase-y)/(cloudBase-top),theta=x/w*Math.PI*2,rad=1.2+2.7/(alt+.27);
    const sx=Math.cos(theta)*rad,sz=Math.sin(theta)*rad;
    const cloud=.48*noise(sx,sz)+.26*noise(sx*2.4,sz*2.4)+.16*noise(sx*5,sz*5)+.10*noise(sx*12,sz*12);
    const amount=Math.min(.78,Math.max(0,(cloud-.46)*2.4))*Math.min(1,alt*9);
    const k=((y-top)*w+x)*4;
    for(let i=0;i<3;i++)img.data[k+i]+=([243,238,223][i]-img.data[k+i])*amount;
  }
  ctx.putImageData(img,0,top);
  const sunX=w*.68,sunY=alpine?359:418,r=alpine?38:56;
  const sun=ctx.createRadialGradient(sunX,sunY,1,sunX,sunY,r);
  sun.addColorStop(0,'#fff9dd');sun.addColorStop(.075,'#fff4d6');sun.addColorStop(.095,'#fff0c875');sun.addColorStop(1,'#ffe6be00');
  ctx.fillStyle=sun;ctx.fillRect(sunX-r,sunY-r,2*r,2*r);
  ridgePanorama(c,id);panoramas.set(id,c);return c;
}
export function uplandSky(scene,id){
  const map=new T.CanvasTexture(mountainPanorama(id));map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;
  const dome=new T.Mesh(new T.SphereGeometry(812,96,48),new T.MeshBasicMaterial({map,side:T.BackSide,depthWrite:false,fog:false}));
  dome.renderOrder=9;scene.add(dome);return dome;
}

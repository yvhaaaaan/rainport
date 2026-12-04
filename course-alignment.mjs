import {courseById,courseCurve} from './courses.mjs';

const alignments=new Map();
export function alignmentFor(id) {
  const course=courseById(id);
  if(alignments.has(course.id))return alignments.get(course.id);
  const size=course.length+256,x=new Float32Array(size),z=new Float32Array(size),heading=new Float32Array(size);
  for(let i=1;i<size;i++){
    const a=heading[i-1]+courseCurve(i-.5,course.id)*.0039;
    heading[i]=a;x[i]=x[i-1]+Math.sin(a);z[i]=z[i-1]-Math.cos(a);
  }
  function station(d,out={}){
    if(d<0){out.x=0;out.z=-d;out.a=0;out.y=0;return out;}
    const i=Math.min(Math.floor(d),size-2),f=d-i;
    out.x=x[i]+(x[i+1]-x[i])*f;out.z=z[i]+(z[i+1]-z[i])*f;
    out.a=heading[i]+(heading[i+1]-heading[i])*Math.min(1,f);
    if(course.id==='quarry')out.y=3.9*Math.sin(d/191)+2.1*Math.sin(d/95);
    else if(course.id==='alpine')out.y=12*Math.sin(d/310)+4.1*Math.sin(d/129)+1.8*Math.sin(d/67);
    else out.y=.55*Math.sin(d/175)+.32*Math.sin(d/74);
    return out;
  }
  alignments.set(course.id,station);return station;
}

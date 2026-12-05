// Distances and sector lines use metres along the road centreline.
export const COURSES={
 rainport:{id:'rainport',name:'雨港',length:3780,split:1820,sectors:['港区湿弯','沿岸直道'],
  description:'穿过港区的潮湿弯道，在跨海桥后的沿岸直道全力加速。',poolVersion:4,
  pools:[[1,3,5,4,0],[4,2,6,0],[4,2,6,0],[4,2,6,0]]},
 quarry:{id:'quarry',name:'赤岩采石场',length:3240,split:1460,sectors:['采坑回头弯','赤岩出坑坡'],
  description:'沿采石台阶切入长回头弯，再从碎石场的宽弧和运输直道驶出。',poolVersion:5,
  pools:[[1,3,0],[2,3,0],[2,3,0],[2,3,0]]},
 alpine:{id:'alpine',name:'云岭山道',length:4360,split:2260,sectors:['云杉连续弯','山脊下坡'],
  description:'在云杉林中衔接左右弯，过山脊后沿长弧下坡，在山口找准出弯位置。',poolVersion:6,
  pools:[[4,5,0],[4,6,0],[4,6,0],[4,6,0]]},
};

export const validCourseId=id=>typeof id==='string'&&Object.hasOwn(COURSES,id);
export const courseById=id=>validCourseId(id)?COURSES[id]:COURSES.rainport;
export const racePoolVersion=(id,network)=>courseById(id).poolVersion+
 (network.stickerCasePool?9:network.paintCasePool?6:network.fullAssembly?3:network.framePools?0:-3);

// Each bend has a cosine entry and exit surrounding a constant-radius apex.
// The first quarry switchback runs around the pit wall. Alpine links the esses
// with short tangents and opens into two longer, less severe ridge bends.
const corners={
 quarry:[
  [90,300,.66,65],[350,900,-1.43,95],[945,1240,.96,72],[1285,1500,-.86,64],
  [1640,2050,.67,100],[2230,2535,-.81,80],[2700,2940,.48,85],
 ],
 alpine:[
  [75,340,.71,85],[345,610,-.98,80],[615,880,1.08,85],[885,1180,-1.02,95],
  [1210,1620,.77,110],[1650,1935,-1.06,84],[1970,2255,.86,92],
  [2320,2870,-.64,145],[2930,3380,.82,120],[3470,3765,-1.01,90],
  [3820,4110,.59,105],
 ],
};

export function courseCurve(d,id){
 const turns=id==='quarry'?corners.quarry:id==='alpine'?corners.alpine:null;
 if(!turns){
  const split=COURSES.rainport.split;
  return d<split?(.78*Math.sin(d/156)+.22*Math.sin(d/70))*Math.max(0,Math.min(1,d/160,(split-d)/140)):0;
 }
 for(const [start,end,turn,transition] of turns){
  if(d<start)return 0;
  if(d<=end){
   const fraction=Math.min(d-start,end-d,transition)/transition;
   return turn*(.5-.5*Math.cos(Math.PI*fraction));
  }
 }
 return 0;
}

export function surfaceWetness(d,id){
 const course=courseById(id);
 const first=Math.min(1,Math.max(0,(course.split+55-d)/110));
 if(course.id==='quarry')return .06+.18*first;
 if(course.id==='alpine')return .16+.58*first;
 return first;
}

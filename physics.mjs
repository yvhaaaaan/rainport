import {racerProfiles} from './racer-profiles.mjs';
import {isCarType} from './car-types.mjs';
import {courseRacerProfiles} from './course-racer-profiles.mjs';
import {COURSES,courseById,courseCurve,surfaceWetness,validCourseId} from './courses.mjs';
import {partVariant} from './part-styles.mjs';
import {HARDWARE_MODELS,hardwareSlot,ADDITIONAL_DROPS} from './assembly.mjs';
const {length:L,split:CUT,pools}=COURSES.rainport,DT=.05;
const models=HARDWARE_MODELS;
const rarity=['普通','精良','稀有','传奇'];
const odds=[[0,2000,5000,2850,150],[1000,4500,3400,1050,50],[3000,5500,1200,290,10],[5500,4000,400,98,2]];
const slot=hardwareSlot;
const curve=courseCurve;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const botNames=['云岬','沙鸥','余烬','许澜','浅滩','冬青','汐音'];
const botSampleSeconds=2;
function vehicle(spec){
 return {spec:[...spec],d:0,x:0,v:0,t:0,keys:[0,0,0],sectors:[],trace:[[0,0,0,0]],done:false};
}
// Historical replay schedules use the original physics and starting grid.
function simulateLegacyRival(i,seed){
 const speedClass=(i+seed)%botNames.length;
 const r=vehicle([1,3,5]);
 const cruise=48.2-speedClass*.91;
 const braking=7.5+((seed+i*17)%13)*.22+speedClass*.38;
 const reaction=.25+((seed*3+i*7)%13)*.045;
 const distances=[0];
 while(!r.done){
  const target=cruise-braking*Math.abs(curve(r.d+20));
  r.keys=botPilot(r);
  r.keys[0]=Number(r.t>=reaction&&r.v<target);
  r.keys[1]=Number(r.v>target+1.1);
  tick(r);
  if(Math.round(r.t/DT)%(botSampleSeconds/DT)===0&&!r.done)distances.push(Math.round(r.d));
 }
 distances.push(L);
 return [...splitTimes(r),distances];
}
const legacyLanes=[-.68,.39,-.12,.68,-.4,.1,.83];
const trackHalfWidth=6.8;
const shifts=[0,11.8,20.1,28.9,37.4,45.8];
function roadCar(spec){
 return {...vehicle(spec),physicsVersion:2,steer:0,lateralV:0,yaw:0,slip:0,rumble:0,
  impact:0,accel:0,throttle:0,brake:0,gear:1,rpm:1150};
}
function simulateRival(i,seed){
 const r=roadCar([1,3,5]), side=i%2===0?-1:1, speedClass=(i+seed)%7;
 const cruise=47.7-speedClass*.9;
 const reaction=.42+((seed+i*13)%10)*.035;
 const startLane=side*(.48+(i%3)*.035);
 r.x=startLane;r.d=6+i*5.4;
 const distances=[r.d], lanes=[Math.round(r.x*100)];
 while(!r.done&&r.t<240){
  // Staggered rows merge into separate racing lines through the first bends.
  const bend=curve(r.d+25);
  const merge=clamp((r.d-60)/220,0,1);
  const lane=startLane+merge*(.17*bend+.08*Math.sin(r.d/145+i)-side*.055);
  const target=cruise-(8+speedClass*.43)*Math.abs(bend);
  r.keys=botPilot(r,lane);
  r.keys[0]=Number(r.t>=reaction&&r.v<target);
  r.keys[1]=Number(r.v>target+1.35);
  tick(r);
  if(Math.round(r.t/DT)%(botSampleSeconds/DT)===0&&!r.done){
   distances.push(+r.d.toFixed(1));lanes.push(Math.round(r.x*100));
  }
 }
 distances.push(L);lanes.push(Math.round(r.x*100));
 return [...splitTimes(r),distances,lanes];
}
export const NITRO_CAPACITY_MS=5000;
export const NITRO_COOLDOWN_MS=12000, NITRO_BURST_MS=3000;
export const CURRENT_PHYSICS_VERSION=10;
export function validCarType(type,version=CURRENT_PHYSICS_VERSION){
 if(version===4)return type==='gt';
 if(version===5)return type==='gt'||type==='rally';
 return Number.isInteger(version)&&version>=6&&version<=CURRENT_PHYSICS_VERSION&&isCarType(type);
}
function newRun(ms,id,driver,config,spec,version=CURRENT_PHYSICS_VERSION,carType='gt',courseId='rainport',grades=[0,0,0,0]){
 if(!validCourseId(courseId)||(version<7&&courseId!=='rainport'))throw Error('赛道无效');
 const seed=parseInt(id.slice(-4),16)||0;
 const setup=version===1?simulateLegacyRival:version===2?simulateRival:newRival;
 const bots=botNames.map((_,i)=>setup(i,seed,courseId));
 const car=version===1?vehicle(spec):version===2?roadCar(spec):dynamicCar(spec);
 if(version===4)car.physicsVersion=4;
 if(version>=5){
  if(!validCarType(carType,version))throw Error('车型无效');
  Object.assign(car,{physicsVersion:version,carType,keys:[0,0,0,0],nitroMs:NITRO_CAPACITY_MS,nitroActive:false});
  car.trace=[[0,0,0,0,0,0,0,0,0,[],NITRO_CAPACITY_MS,0]];
 }
 if(version>=8){
  car.grades=[...grades];car.tune=buildTune(spec,grades,version>=9?config:undefined);
  Object.assign(car,{nitroMs:0,nitroCooldownMs:car.tune.cooldownMs??NITRO_COOLDOWN_MS,nitroBurstMs:0,nitroPressed:false});
  car.trace[0][10]=0;
 }
 if(version>=7)car.courseId=courseId;
 return {...car,ms,id,driver,config:[...config],bots,rivalDelay:bots.map(()=>0),inputs:[]};
}
function botD(t,[a,b,distances],courseId){
 if(t>=a+b)return distances?.at(-1)??courseById(courseId).length;
 if(!distances){
  const {split,length}=courseById(courseId);
  return t<a?split*t/a:split+(length-split)*(t-a)/b;
 }
 const i=Math.min(Math.floor(Math.max(0,t)/botSampleSeconds),distances.length-2);
 const end=i===distances.length-2?a+b:(i+1)*botSampleSeconds;
 const fraction=clamp((t-i*botSampleSeconds)/(end-i*botSampleSeconds),0,1);
 return distances[i]+(distances[i+1]-distances[i])*fraction;
}
function botX(t,[a,b,distances,lanes],i){
 if(!lanes)return legacyLanes[i];
 if(t>=a+b)return lanes.at(-1)/100;
 const n=Math.min(Math.floor(Math.max(0,t)/botSampleSeconds),lanes.length-2);
 const end=n===lanes.length-2?a+b:(n+1)*botSampleSeconds;
 const mix=clamp((t-n*botSampleSeconds)/(end-n*botSampleSeconds),0,1);
 return (lanes[n]+(lanes[n+1]-lanes[n])*mix)/100;
}
function legacyTick(r){
 if(r.done||r.t>=240)return;
 const [engine,tire,wing]=r.spec,[gas,brake,steer]=r.keys;
 const k=curve(r.d),grip=(tire===4?1.24:1)*(wing===6?1.3:1);
 const vmax=48.3+(engine===2?6.1:0)-(wing===6?2.5:0);
 const safe=vmax/(1+Math.abs(k)*.55/grip)+(wing===6?Math.abs(k)*4.8:0);
 const steeringRate=Math.min(1,r.v/5)*(.45+Math.min(r.v,55)*.024);
 r.x=clamp(r.x+(steer*steeringRate-k*(r.v/45)**2*.61/grip)*DT,-1.36,1.36);
 const acc=gas*(10.9-5.7*r.v/vmax)-brake*20-1-(r.v/vmax)**2*3.4-Math.max(0,r.v-safe)*.51-Math.max(0,Math.abs(r.x)-.91)*(10+r.v*.32);
 r.v=clamp(r.v+acc*DT,0,vmax);
 const last=r.d;r.d=Math.min(L,r.d+r.v*DT);
 for(const cut of [CUT,L])if(last<cut&&r.d>=cut)r.sectors.push(+(r.t+(cut-last)/r.v).toFixed(3));
 r.t=+(r.t+DT).toFixed(3);r.done=r.d>=L;
 if(r.done||Math.round(r.t/DT)%5===0)r.trace.push([r.t,+r.d.toFixed(2),+r.x.toFixed(3),+r.v.toFixed(2)]);
}
function approach(v,target,step){return v+clamp(target-v,-step,step)}
function traffic(r,nextX,dt=DT){
 // Cars share the same longitudinal clock used by classification and rendering.
 // Following a slower car clips closing speed; a following AI loses the same
 // distance as a small time delay when the player occupies its lane.
 const {length}=courseById(r.courseId);
 for(let i=0;i<(r.bots?.length||0);i++){
  const b=r.bots[i], clock=Math.max(0,r.t-r.rivalDelay[i]), position=botD(clock,b,r.courseId);
  const gap=position-r.d;
  if(Math.abs(gap)>9||position>=length)continue;
  const bx=botX(clock,b,i),offset=nextX-bx;
  if(Math.abs(offset)>.292)continue;
  const bv=(botD(clock+dt,b,r.courseId)-position)/dt;
  if(gap>=3.5&&gap+(bv-r.v)*dt<4.65){
   const closing=Math.max(0,r.v-bv);
   r.v=Math.min(r.v,bv+Math.max(0,gap-4.65)/dt);
   r.impact=Math.max(r.impact,clamp(closing/11,0,1));
  }else if(gap<=-3.5&&-gap+(r.v-bv)*dt<4.65&&bv>r.v){
   r.rivalDelay[i]+=Math.min(dt,Math.max(0,(4.65+gap+(bv-r.v)*dt)/Math.max(1,bv)));
  }else if(Math.abs(gap)<3.55){
   const direction=Math.sign(offset)||((i%2)*2-1);
   if(r.lateralV*direction<0){
    r.impact=Math.max(r.impact,Math.min(.72,Math.abs(r.lateralV)*.65));
    r.v*=1-.014*r.impact;
    r.lateralV=direction*.075;
   }
   nextX=bx+direction*.292;
  }
 }
 return nextX;
}
// Existing API callers step by 50 ms. Live v4 controls use the same 10 ms
// integration grid for input, prediction, contact and the referee.
export const inputStep=r=>r.physicsVersion>=4?.01:DT;
function tick(r,dt=DT){
 if(r.physicsVersion>=4){
  for(let i=0;i<Math.round(dt/.01)&&!r.done;i++)dynamicTick(r,.01,1);
  return;
 }
 if(r.physicsVersion===3){dynamicTick(r);return}
 if(r.physicsVersion!==2){legacyTick(r);return}
 if(r.done||r.t>=240)return;
 const [engine,tire,wing]=r.spec,[gas,braking,steering]=r.keys;
 const v0=r.v,bend=curve(r.d),grip=(tire===4?1.24:1)*(wing===6?1.3:1);
 const top=48.3+(engine===2?6.1:0)-(wing===6?2.5:0);
 const safe=top/(1+Math.abs(bend)*.55/grip)+(wing===6?Math.abs(bend)*4.8:0);
 r.throttle=approach(r.throttle,gas,DT*(gas?4:8));
 r.brake=approach(r.brake,braking,DT*(braking?6:9));
 r.steer=approach(r.steer,steering,DT*(steering?3.5:5.5));
 const excess=Math.max(0,r.v-safe);
 const turning=Math.min(1,r.v/5)*(.45+Math.min(r.v,55)*.024);
 const drift=bend*(r.v/45)**2*.61/grip;
 const steeringGrip=1/(1+excess*.037/grip);
 const demand=turning*r.steer*steeringGrip-drift;
 r.lateralV+=(demand-r.lateralV)*(1-Math.exp(-DT*(6+grip)));
 r.slip=clamp(excess/(15*grip)+Math.abs(demand-r.lateralV)*.23,0,1);
 r.rumble=clamp((Math.abs(r.x)-.87)/.14,0,1)*Math.min(1,r.v/12);
 r.impact=Math.max(0,r.impact-DT*2.7);
 const resistance=.76+3.6*(r.v/top)**2;
 const traction=r.throttle*(10.9-5.7*r.v/top)-r.brake*20-resistance;
 const shoulder=Math.max(0,Math.abs(r.x)-.90)*(15+r.v*.68);
 r.v=clamp(r.v+(traction-excess*.51-shoulder)*DT,0,top);
 let nextX=traffic(r,r.x+r.lateralV*DT);
 if(Math.abs(nextX)>1.18){
  if(Math.abs(r.lateralV)>.15&&Math.abs(r.x)<1.1799){
   r.impact=Math.max(r.impact,Math.min(1,Math.abs(r.lateralV)*.85));
   r.v*=1-.085*r.impact;
  }
  nextX=Math.sign(nextX)*1.18;
  r.lateralV=0;
 }
 r.x=nextX;
 r.accel=(r.v-v0)/DT;
 const targetYaw=Math.atan2(r.lateralV*trackHalfWidth,Math.max(5,r.v))+r.steer*.028*Math.min(1,r.v/8);
 r.yaw+=(targetYaw-r.yaw)*(1-Math.exp(-7*DT));
 if(r.gear<6&&r.v>shifts[r.gear]*top/48.3)r.gear++;
 if(r.gear>1&&r.v<(shifts[r.gear-1]-2.3)*top/48.3)r.gear--;
 const shiftSpeed=(shifts[r.gear]||54)*top/48.3;
 r.rpm=Math.round(clamp(1050+r.v/shiftSpeed*5600+r.throttle*350,1050,7200));
 const before=r.d;
 r.d=Math.min(L,r.d+r.v*DT);
 for(const line of [CUT,L])if(before<line&&line<=r.d){
  r.sectors.push(+(r.t+(line-before)/r.v).toFixed(3));
 }
 r.t=+(r.t+DT).toFixed(3);r.done=r.d>=L;
 if(r.done||Math.round(r.t/DT)%5===0){
  const point=[r.t,+r.d.toFixed(2),+r.x.toFixed(3),+r.v.toFixed(2),
   +r.yaw.toFixed(3),+r.steer.toFixed(3),+r.slip.toFixed(2),+r.rumble.toFixed(2),+r.impact.toFixed(2)];
  if(r.rivalDelay?.some(seconds=>seconds>0))point.push(r.rivalDelay.map(seconds=>+seconds.toFixed(3)));
  r.trace.push(point);
 }
}

// Gravity, metre, second. Positive steering, lateral velocity and yaw turn right.
// The Frenet reference uses exactly the horizontal alignment of the rendered road.
const raceCar={mass:1260,inertia:1880,frontArm:1.18,rearArm:1.44,cg:.46,gravity:9.81,
 driveFront:.38,driveRear:.62,wetBonus:0,aero:1,braking:1.08,frontStiffness:72000,rearStiffness:96000};
// Shorter gearing and a lighter body help the rally car change direction on wet bends.
const chassisDynamics={
 gt:raceCar,
 rally:{...raceCar,mass:1150,inertia:1510,driveFront:.49,driveRear:.51,wetBonus:.085},
 classic:{...raceCar,mass:1130,inertia:1820,cg:.51,driveFront:0,driveRear:1,aero:.54,
  braking:1.00,frontStiffness:68000,rearStiffness:81000},
 prototype:{...raceCar,mass:985,inertia:1390,cg:.32,aero:4.3,braking:1.40,frontStiffness:93000,rearStiffness:116000}
};
// Baseline part specifications are retained for races recorded before version 8.
export const partDynamics={
  1:{peakTorque:282}, 2:{peakTorque:334},
  3:{wetFriction:.70}, 4:{wetFriction:.86},
  5:{downforce:.53,drag:.52}, 6:{downforce:2.15,drag:.99}
};
export function gradedPart(model,edition=0){
 const base=partDynamics[model],g=edition;
 if(model===0)return {weightReduction:.025*g};
 if(model<=2)return {peakTorque:Math.round(base.peakTorque*(1.25+.15*g))};
 if(model<=4)return {wetFriction:base.wetFriction+.037*g,dryFriction:1.01+.033*g};
 return {downforce:base.downforce*(1+.12*g),drag:base.drag*(.83-.042*g)};
}

// Each manufactured design trades one characteristic for another at the same grade.
// The base specifications above remain the source of truth for older replays.
const engineDesigns=[[],[[1.06,-3],[1.00,0],[.96,5]],[[1.08,-5],[1.00,3],[.93,7]]];
const tireDesigns=[[[.02,-.02],[.00,.015],[-.025,.04]],[[.035,-.025],[-.015,.025],[.01,.00]]];
const wingDesigns=[[[.88,.85],[1.05,1.00],[1.20,1.13]],[[1.10,1.08],[1.02,.95],[1.18,1.14]]];
export function tunedPart(model,edition,variant){
 if(model>=7)return assemblyPart(model,edition,variant??0);
 const base=gradedPart(model,edition);
 if(model===0||variant===undefined)return base;
 if(model<=2){
  const [torque,speed]=engineDesigns[model][variant];
  return {peakTorque:Math.round(base.peakTorque*torque),speedAdjustment:speed};
 }
 if(model<=4){
  const [wet,dry]=tireDesigns[model-3][variant];
  return {wetFriction:base.wetFriction+wet,dryFriction:base.dryFriction+dry};
 }
 const [downforce,drag]=wingDesigns[model-5][variant];
 return {downforce:base.downforce*downforce,drag:base.drag*drag};
}
function assemblyPart(model,grade,style){
 if(model<=8)return {massDelta:(model===7?4:-20)-4*grade+style*3,shellDrag:(model===7?.08:-.065)-.013*grade+style*.025};
 if(model<=10)return {massDelta:(model===9?8:-14)-3*grade+style*2,cgDelta:(model===9?.012:-.025)-.004*grade+style*.005};
 const short=model===11;
 return {speedDelta:(short?-4:8)+3*grade+[0,1,4][style],power:(short?1.095:1.03)+grade*.017+[0,0,.025][style],
  shift:(short?.78:.93)-grade*.055+[0,.01,-.09][style],boost:(short?10000:12200)+grade*320+[0,0,420][style],
  cooldownMs:(short?10200:13000)-grade*600+[0,-1150,350][style],burstMs:(short?2600:3450)+grade*100+[0,250,-150][style]};
}
export function buildTune(spec,grades=[0,0,0,0],config){
 const [frame,engine,tire,wing]=grades;
 const engineSpec=tunedPart(spec[0],engine,config?.[1]?partVariant(config[1]):undefined);
 const tireSpec=tunedPart(spec[1],tire,config?.[2]?partVariant(config[2]):undefined);
 const wingSpec=tunedPart(spec[2],wing,config?.[3]?partVariant(config[3]):undefined);
 const baseTop=(spec[0]===2?220:198)+7*engine+2*frame+wing-(spec[2]===6?3:0)+(engineSpec.speedAdjustment??0);
 if(spec.length>3){
  const component=i=>spec[i]?assemblyPart(spec[i],grades[i+1]??0,partVariant(config?.[i+1])):{};
  const shell=component(3),cab=component(4),accel=component(5),style=partVariant(config?.[2]);
  const topKmh=baseTop+(accel.speedDelta??0),gearing=6200*(2*Math.PI*.326)*3.6/(60*.90*topKmh);
  return {topKmh,gearing,...gradedPart(0,frame),...engineSpec,...tireSpec,...wingSpec,...accel,
   massDelta:(shell.massDelta??0)+(cab.massDelta??0),cgDelta:cab.cgDelta??0,drag:wingSpec.drag+(shell.shellDrag??0),
   steering:(spec[1]===4?1.07:1.0)+.016*tire+style*.023,braking:(spec[1]===4?.96:1.045)+.023*tire+style*.025,
   stiffness:(spec[1]===4?.94:1.04)+.025*tire+style*.018};
 }
 const topKmh=baseTop;
 const gearing=6200*(2*Math.PI*.326)*3.6/(60*.90*topKmh);
 return {topKmh,gearing,...gradedPart(0,frame),...engineSpec,...tireSpec,...wingSpec};
}
const roadChassis={
 gt:{...raceCar,mass:1210,inertia:1620,aero:3.0,cg:.38,braking:1.22,frontStiffness:87500,rearStiffness:109000},
 rally:{...chassisDynamics.rally,aero:2.8,cg:.37,braking:1.22,frontStiffness:87000,rearStiffness:108000},
 classic:{...chassisDynamics.classic,inertia:1580,cg:.39,driveFront:.10,driveRear:.90,aero:2.85,braking:1.20,frontStiffness:85500,rearStiffness:110000},
 prototype:chassisDynamics.prototype
};
export function setupMeasurements(tune,carType){
 const chassis=roadChassis[carType];
 const speedSq=(100/3.6)**2;
 return {mass:chassis.mass*(1-tune.weightReduction)+(tune.massDelta??0),peakTorque:tune.peakTorque,topKmh:tune.topKmh,
  wetFriction:tune.wetFriction+chassis.wetBonus,dryFriction:tune.dryFriction,
  downforce:tune.downforce*chassis.aero*speedSq,drag:tune.drag*speedSq,cg:chassis.cg+(tune.cgDelta??0),
  brakeFactor:(tune.braking??1)*chassis.braking,steering:tune.steering??1,shiftMs:.16*(tune.shift??1)*1000,
  burst:(tune.burstMs??NITRO_BURST_MS)/1000,cooldown:(tune.cooldownMs??NITRO_COOLDOWN_MS)/1000,boost:tune.boost??9500};
}
const curvature=(d,courseId)=>.0039*curve(d,courseId);
const wheelbase=raceCar.frontArm+raceCar.rearArm;
const wheelLimit=v=>.54/(1+(v/11.4)**1.8);
const ratio=[0,3.20,2.16,1.60,1.29,1.08,.90];
const finalDrive=(spec,carType)=>(spec[0]===2?4.30:4.86)*(carType==='rally'?1.065:1);
const wheelRpm=(v,g,spec,carType,gearing=finalDrive(spec,carType))=>v/(2*Math.PI*.326)*60*ratio[g]*gearing;
function dynamicCar(spec){
 return {...roadCar(spec),physicsVersion:3,groundSpeed:0,bodySideSpeed:0,yawRate:0,
  frontSlipAngle:0,rearSlipAngle:0,lateralAccel:0,longitudinalAccel:0,shiftTime:0,previousAx:0};
}
function pilotTargets(r,lane){
 const preview=.45*r.v;
 const k=curvature(r.d+preview,r.courseId);
 const laneError=(lane-r.x)*trackHalfWidth;
 const v=Math.max(5,r.v), look=4.5+v*.56;
 const desiredYaw=Math.atan2(laneError,look);
 const kGoal=k+2*(desiredYaw-r.yaw-r.bodySideSpeed/v)/look;
 const desiredWheel=wheelbase*kGoal+.0038*v*v*kGoal-.048*(r.yawRate-v*kGoal);
 const grip=(r.spec[1]===4?.65:.52)+(r.carType==='rally'?.075:0);
 let speed=r.spec[0]===2?57:52;
 for(const ahead of [0,14,30,54,82]){
  const bend=Math.abs(curvature(r.d+ahead,r.courseId));
  if(bend<.0001)continue;
  const cornerSpeedSq=(grip*9.81*(r.spec[2]===6?1.27:1)) / bend;
  speed=Math.min(speed, Math.sqrt(cornerSpeedSq+2*4.5*ahead));
 }
 return {steer:clamp(desiredWheel/wheelLimit(r.v),-1,1),speed};
}
function dynamicSubstep(r,h){
 const tune=r.tune;
 const chassis=tune?roadChassis[r.carType]:r.physicsVersion>=5?chassisDynamics[r.carType]:raceCar;
 const mass=chassis.mass*(1-(tune?.weightReduction??0))+(tune?.massDelta??0);
 const {inertia,frontArm,rearArm,gravity}=chassis;
 const cg=chassis.cg+(tune?.cgDelta??0);
 const [engine,tire,wing]=r.spec;
 const u=r.v,side=r.bodySideSpeed;
 const wet=surfaceWetness(r.d,r.courseId);
 const kerb=clamp((Math.abs(r.x)*trackHalfWidth-5.83)/.77,0,1);
 const wingSpec=tune??partDynamics[wing===6?6:5];
 const wetGrip=(tune??partDynamics[tire===4?4:3]).wetFriction+chassis.wetBonus;
 const dryGrip=tune?.dryFriction??.99;
 const mu=(dryGrip+wet*(wetGrip-dryGrip))*(1-.26*kerb);
 const downforce=wingSpec.downforce*chassis.aero*u*u;
 const fz=mass*gravity+downforce;
 const frontLoad=clamp(fz*rearArm/wheelbase-mass*cg*r.previousAx/wheelbase,.25*fz,.78*fz);
 const rearLoad=fz-frontLoad;
 const steerAngle=r.steer*wheelLimit(u);
 const cos=Math.cos(steerAngle),sin=Math.sin(steerAngle);
 const atSpeed=Math.max(u,3.0);
 const frontSlip=steerAngle-Math.atan2(side+frontArm*r.yawRate,atSpeed);
 const rearSlip=-Math.atan2(side-rearArm*r.yawRate,atSpeed);
 const rpm=Math.max(1000,wheelRpm(u,r.gear,r.spec,r.carType,tune?.gearing));
 const torque=(tune??partDynamics[engine===2?2:1]).peakTorque*(.77+.23*Math.exp(-((rpm-4550)**2)/6200000));
 // ECU smoothly reduces engine torque near the rev limiter.
 const gas=r.physicsVersion>=4&&r.keys[1]?0:r.throttle;
 let output=torque*ratio[r.gear]*(tune?.gearing??finalDrive(r.spec,r.carType))*.9/.326*
  clamp((6380-rpm)/380,0,1)*gas*(r.shiftTime>0?.18:1)*(tune?.power??1);
 if(tune){
  const pressed=Boolean(r.keys[3]),dt=Math.round(h*1000);
  const burst=tune.burstMs??NITRO_BURST_MS,cooldown=tune.cooldownMs??NITRO_COOLDOWN_MS;
  if(!r.nitroBurstMs&&r.nitroCooldownMs>0)r.nitroCooldownMs=Math.max(0,r.nitroCooldownMs-dt);
  const activated=r.nitroTap||(pressed&&!r.nitroPressed);
  r.nitroTap=false;
  if(activated&&!r.keys[1]&&!r.nitroCooldownMs&&!r.nitroBurstMs)r.nitroBurstMs=burst;
  r.nitroPressed=pressed;
  r.nitroActive=r.nitroBurstMs>0&&!r.keys[1];
  if(r.nitroBurstMs){
   if(r.nitroActive)output+=(tune.boost??9500)*clamp((tune.topKmh/3.6+12-u)/2,0,1);
   r.nitroBurstMs=r.keys[1]?0:Math.max(0,r.nitroBurstMs-dt);
   if(!r.nitroBurstMs)r.nitroCooldownMs=cooldown;
  }
  r.nitroMs=r.nitroBurstMs?Math.round(NITRO_CAPACITY_MS*r.nitroBurstMs/burst):Math.round(NITRO_CAPACITY_MS*(1-r.nitroCooldownMs/cooldown));
 }else if(r.physicsVersion>=5){
  // v5 integrates one 10 ms step at a time. Only applied boost spends its tank.
  r.nitroActive=r.keys[3]===1&&!r.keys[1]&&r.nitroMs>=10;
  if(r.nitroActive){
   r.nitroMs-=10;
   const boostedLimit=6380/wheelRpm(1,6,r.spec,r.carType)+6;
   output+=3100*clamp((boostedLimit-u)/2,0,1);
  }
 }
 const brakeForce=r.brake*mass*chassis.braking*gravity*(tune?.braking??1);
 const frontCap=mu*frontLoad, rearCap=mu*rearLoad;
 // The GT's front/rear drive split and ABS bias share an axle friction circle.
 const rawFront=clamp(output*chassis.driveFront-brakeForce*.61,-frontCap,frontCap);
 const rawRear=clamp(output*chassis.driveRear-brakeForce*.39,-rearCap,rearCap);
 const motionSpeed=Math.max(u,Math.abs(side));
 const rolling=clamp(motionSpeed/3,0,1);
 const frontDemand=rolling*frontCap*Math.tanh(chassis.frontStiffness*frontSlip/frontCap*(tune?.stiffness??1));
 const rearDemand=rolling*rearCap*Math.tanh(chassis.rearStiffness*rearSlip/rearCap*(tune?.stiffness??1));
 const frontScale=1/Math.max(1,Math.hypot(rawFront,frontDemand)/frontCap);
 const rearScale=1/Math.max(1,Math.hypot(rawRear,rearDemand)/rearCap);
 const frontFy=frontDemand*frontScale,rearFy=rearDemand*rearScale;
 const frontFx=rawFront*frontScale,rearFx=rawRear*rearScale;
 const bodyFrontY=frontFy*cos+frontFx*sin;
 const drag=wingSpec.drag*u*u;
 const roll=mass*gravity*(.014+kerb*.082)*Math.min(1,u);
 const engineBrake=(1-r.throttle)*Math.min(680,u*18);
 // A yaw-stability brake acts only when the rear axle departs its linear range.
 const requestedRate=clamp(u*Math.tan(steerAngle)/(wheelbase+.0022*u*u),-mu*gravity/atSpeed,mu*gravity/atSpeed);
 const intervention=clamp((Math.abs(rearSlip)-.038)/.10,0,1);
 const yawBrake=clamp((requestedRate-r.yawRate)*inertia*8,-2300,2300)*intervention;
 const fx=frontFx*cos-frontFy*sin+rearFx-drag-roll-engineBrake-Math.abs(yawBrake)/.80;
 const bodyAx=fx/mass;
 const ay=(bodyFrontY+rearFy)/mass;
 const moment=(frontArm*bodyFrontY-rearArm*rearFy+yawBrake)/inertia;
 const low=clamp((motionSpeed-2)/3,0,1);
 const slowRate=u*Math.tan(steerAngle)/wheelbase;
 r.yawRate+=h*(moment*low+(slowRate-r.yawRate)*15*(1-low));
 r.bodySideSpeed+=h*((ay-u*r.yawRate)*low+(slowRate*rearArm-side)*15*(1-low));
 r.v=Math.max(0,u+h*(bodyAx+side*r.yawRate));
 if(r.v<.045&&Math.abs(r.bodySideSpeed)<.08&&r.throttle<.05&&!r.nitroActive){r.v=0;r.bodySideSpeed=0;r.yawRate=0;}
 const k=curvature(r.d,r.courseId);
 const cy=Math.cos(r.yaw),sy=Math.sin(r.yaw);
 const along=Math.max(0,(r.v*cy-r.bodySideSpeed*sy)/(1-k*r.x*trackHalfWidth));
 r.yaw+=h*(r.yawRate-k*along);
 r.yaw=Math.atan2(Math.sin(r.yaw),Math.cos(r.yaw));
 let cross=r.v*sy+r.bodySideSpeed*cy;
 let nextX=r.x+cross*h/trackHalfWidth;
 const clearance=Math.abs(cy)*.93+Math.abs(sy)*2.20;
 const limit=(7.88-clearance)/trackHalfWidth;
 if(Math.abs(nextX)>limit){
  const sign=Math.sign(nextX);
  nextX=sign*limit;
  // Use contact-point effective mass. A glancing front-corner impact rotates
  // the car toward the rail and keeps the velocity parallel to the barrier.
  const tangentArm=sign*(Math.sign(sy)*2.20*cy-Math.sign(cy)*.93*sy);
  const into=sign*(cross+tangentArm*(r.yawRate-k*along));
  if(into>0){
   const impulse=1.04*into/(1/mass+tangentArm*tangentArm/inertia);
   cross-=sign*impulse/mass;
   const tangent=Math.max(0,r.v*cy-r.bodySideSpeed*sy-.52*impulse/mass);
   r.v=Math.max(0,tangent*cy+cross*sy);
   r.bodySideSpeed=-tangent*sy+cross*cy;
   r.yawRate-=sign*tangentArm*impulse/inertia;
   r.impact=Math.max(r.impact,Math.min(1,into/5));
  }
 }
 r.lateralV=cross/trackHalfWidth;
 r.x=nextX;r.d+=along*h;
 r.previousAx+=(bodyAx-r.previousAx)*(1-Math.exp(-h*13));
 r.frontSlipAngle=frontSlip;r.rearSlipAngle=rearSlip;r.lateralAccel=ay;
 r.longitudinalAccel=bodyAx;r.rumble=kerb*Math.min(1,u/10);
 r.slip=clamp((Math.max(Math.abs(frontSlip),Math.abs(rearSlip))-.042)/.18,0,1)*Math.min(1,u/6);
}
function steerInput(r,key,h){
 if(!(r.physicsVersion>=4))return approach(r.steer,key,h*(key?2.7:4.1));
 const steeringGain=r.tune?({gt:.98,rally:1.03,classic:.96,prototype:1}[r.carType]):r.carType==='classic'?.62+.32*Math.abs(r.steer):r.carType==='rally'?1.23:1;
 const turnRate=(3.6+clamp(1-r.v/30,0,1))*steeringGain*(r.tune?.steering??1);
 if(key===0)return approach(r.steer,0,7.5*h);
 // A countersteer traverses the old lock quickly, then meters the new lock.
 // Preserve the tyre forces and yaw inertia when the driver reverses direction.
 if(r.steer*key<0){
  const unwind=Math.abs(r.steer)/10;
  if(unwind>=h)return approach(r.steer,0,10*h);
  return approach(0,key,turnRate*(h-unwind));
 }
 return approach(r.steer,key,turnRate*h);
}
function dynamicTick(r,dt=DT,substeps=5){
 if(r.done||r.t>=240)return;
 const before=r.d,v0=r.v;
 r.impact=Math.max(0,r.impact-dt*2.25);
 r.shiftTime=Math.max(0,r.shiftTime-dt);
 const rpm=wheelRpm(r.v,r.gear,r.spec,r.carType,r.tune?.gearing);
 if(r.shiftTime===0){
  if(r.gear<6&&rpm>5960){r.gear++;r.shiftTime=.16*(r.tune?.shift??1)}
  else if(r.gear>1&&rpm<3250){r.gear--;r.shiftTime=.12*(r.tune?.shift??1)}
 }
 for(let i=0;i<substeps;i++){
  const h=dt/substeps;
  const braking=r.keys[1],v4=r.physicsVersion>=4;
  const gas=v4&&braking?0:r.keys[0];
  r.throttle=approach(r.throttle,gas,h*(gas?4.6:v4&&braking?22:8));
  r.brake=approach(r.brake,braking,h*(v4?(braking?13:14):(braking?8:10)));
  r.steer=steerInput(r,r.keys[2],h);
  dynamicSubstep(r,h);
 }
 // Traffic response is evaluated against the same pre-step race clock as botD.
 const advance=r.d-before,unimpeded=r.v;r.d=before;
 const lane=traffic(r,r.x,dt);
 if(lane!==r.x){r.x=lane;r.bodySideSpeed=r.lateralV*trackHalfWidth-r.v*Math.sin(r.yaw);}
 const distanceAdvanced=advance*(unimpeded>.01?Math.min(1,r.v/unimpeded):1);
 const {length,split}=courseById(r.courseId);
 r.d=Math.min(length,before+distanceAdvanced);
 r.accel=(r.v-v0)/dt;
 r.groundSpeed=Math.hypot(r.v,r.bodySideSpeed);
 r.rpm=Math.round(Math.max(1020+r.throttle*280,wheelRpm(r.v,r.gear,r.spec,r.carType,r.tune?.gearing)));
 for(const line of [split,length])if(before<line&&line<=r.d)r.sectors.push(+(r.t+dt*(line-before)/distanceAdvanced).toFixed(3));
 r.t=+(r.t+dt).toFixed(3);r.done=r.d>=length;
 if((r.driver||r.config)&&(r.done||Math.round(r.t*1000)%250===0)){
  const p=[r.t,+r.d.toFixed(2),+r.x.toFixed(3),+r.v.toFixed(2),+r.yaw.toFixed(4),
    +r.steer.toFixed(3),+r.slip.toFixed(2),+r.rumble.toFixed(2),+r.impact.toFixed(2)];
  if(r.rivalDelay?.some(s=>s>0))p.push(r.rivalDelay.map(s=>+s.toFixed(3)));
  if(r.physicsVersion>=5){if(p.length===9)p.push([]);p.push(r.nitroMs,Number(r.nitroActive))}
  r.trace.push(p);
 }
}
// These immutable schedules were driven with the same 100 Hz car model at build time.
function newRival(i,seed,courseId){
 const profiles=courseId==='rainport'?racerProfiles:courseRacerProfiles[courseId];
 return profiles[i*7+(seed+i)%7];
}
function computeRivalProfile(i,group,courseId='rainport'){
 const r=dynamicCar([1,3,5]),initial=(i%2===0?-1:1)*(.50+(i%3)*.03);
 if(courseId!=='rainport')Object.assign(r,{physicsVersion:7,courseId,carType:'gt',nitroMs:NITRO_CAPACITY_MS});
 r.x=initial;r.d=6+i*5.4;
 const distances=[r.d],lanes=[Math.round(initial*100)];
 while(!r.done&&r.t<240){
  const pilot=pilotTargets(r,initial+.09*curve(r.d+25,courseId));
  const speed=Math.min(46.2-group*.68,pilot.speed*(.91-group*.010));
  r.keys=[Number(r.t>.57&&r.v<speed),Number(r.v>speed+.9),pilot.steer];
  tick(r);
  if(Math.round(r.t/DT)%(botSampleSeconds/DT)===0&&!r.done){
   distances.push(+r.d.toFixed(1));lanes.push(Math.round(r.x*100));
  }
 }
 if(!r.done)throw Error('对手未在限时内完赛 '+courseId);
 distances.push(courseById(courseId).length);lanes.push(Math.round(r.x*100));
 return [...splitTimes(r),distances,lanes];
}
function sample(r,ms){const until=Math.min(240,(ms-r.ms)/1000),dt=inputStep(r);while(!r.done&&r.t+dt<=until+1e-7)tick(r,dt);return r}
export function normalizeControls(r,keys){
 if(!Array.isArray(keys)||![0,1].includes(keys[0])||![0,1].includes(keys[1])||![-1,0,1].includes(keys[2]))throw Error('驾驶输入无效');
 if(r.physicsVersion>=5){
  if(keys.length===3)return [...keys,0]; // Earlier single-player clients have no boost key.
  if(keys.length===4&&[0,1].includes(keys[3]))return [...keys];
 }else if(keys.length===3)return [...keys];
 throw Error('驾驶输入无效');
}
function input(r,keys,ms){
 const next=normalizeControls(r,keys);sample(r,ms);
 if(r.keys.join()!==next.join()&&!r.done){r.inputs.push([r.t,...next]);r.keys=next}
}
function standings(r){const times=r.bots.map((s,i)=>({name:botNames[i],time:+(s[0]+s[1]+(r.rivalDelay?.[i]||0)).toFixed(3)}));if(r.done)times.push({name:r.driver,time:r.sectors[1]});return times.sort((a,b)=>a.time-b.time)}
function rank(r){return r.done?standings(r).findIndex(s=>s.name===r.driver)+1:1+r.bots.filter((s,i)=>botD(Math.max(0,r.t-(r.rivalDelay?.[i]||0)),s,r.courseId)>r.d).length}
function botPilot(r,targetLane=0){
 if(r.physicsVersion>=3){
  // A returned network frame still has its previous keys held until the next
  // input arrives. Forecast this interval at the same fixed step as the race.
  const lag=(Date.now()-r.ms)/1000-r.t;
  const delay=lag>0&&lag<.45?lag:0;
  let predicted=r;
  if(delay>=DT){
   predicted={...r,bots:[],driver:'',config:null,sectors:[],trace:[]};
   for(let t=DT;t<=delay+1e-7;t+=DT)tick(predicted);
  }
  const desired=pilotTargets(predicted,targetLane);
  let steer=0,best=Infinity;
  for(const key of [0,-1,1]){
   const reached=steerInput(predicted,key,Math.max(DT,delay));
   const error=Math.abs(reached-desired.steer);
   if(error<best){best=error;steer=key}
  }
  return [Number(predicted.v<desired.speed+.35),Number(predicted.v>desired.speed+1.35),steer];
 }
 const k=curve(r.d);
 const correction=k*(r.v/45)**2*.61/(r.spec[1]===4?1.24:1)
  +(targetLane-r.x)*4-(r.lateralV||0)*.95;
 return [1,0,correction>.18?1:correction<-.18?-1:0];
}
function ghostAt(trace,t){
 if(!trace?.length)return null;
 let i=0,j=trace.length-1;
 while(i+1<j){const m=(i+j)>>1;if(trace[m][0]<=t)i=m;else j=m}
 const a=trace[i],b=trace[j],f=clamp((t-a[0])/(b[0]-a[0]||1),0,1);
 const lerp=(n)=>(a[n]||0)+((b[n]||0)-(a[n]||0))*f;
 return {d:lerp(1),x:lerp(2),v:lerp(3),yaw:lerp(4),steer:lerp(5)};
}
function splitTimes(r){return [r.sectors[0],+(r.sectors[1]-r.sectors[0]).toFixed(3)]}
export const oddsForRank=rank=>odds[rank===1?0:rank<=3?1:rank<=5?2:3];
export const PAINT_CASE_MODEL=13;
export const STICKER_CASE_MODEL=14;
export function rewardPool(courseId,edition,poolVersion=courseById(courseId).poolVersion){
 const pool=courseById(courseId).pools[edition];
 if(poolVersion>=10&&edition===0){
  const common=[...pool,...ADDITIONAL_DROPS,PAINT_CASE_MODEL];
  if(poolVersion>=13)common.push(STICKER_CASE_MODEL);
  return common;
 }
 if(poolVersion>=7)return [...pool,...ADDITIONAL_DROPS];
 return poolVersion<=3?pool.slice(0,-1):pool;
}
function drop(rank,roll,pick,courseId,poolVersion=courseById(courseId).poolVersion){
 const row=oddsForRank(rank);
 let e=-1;
 for(const p of row){if(roll<p)break;roll-=p;e++}
 if(e<0)return null;
 const pool=rewardPool(courseId,e,poolVersion);
 return {edition:e,model:pool[Number(BigInt(pick)%BigInt(pool.length))]};
}

export {L,CUT,DT,computeRivalProfile,models,rarity,odds,pools,slot,curve,curvature,raceCar,clamp,newRun,botD,botX,tick,sample,input,standings,rank,botPilot,ghostAt,splitTimes,drop};

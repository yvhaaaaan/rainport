import {normalizeCarType} from './car-types.mjs';
import {classicFixture} from './classic-bodywork.mjs';
import {prototypeFixture} from './prototype-bodywork.mjs';
import {partVariant} from './part-styles.mjs';
import {stickerDesigns} from './stickers.mjs';
import {paintFinishes} from './paint-finishes.mjs';

// A chassis keeps its livery when it changes owners. A borrowed car has its own
// fleet colour and shares the same body and standard hardware.
const chassisColors=[0x258d82,0x4779b4,0xb24f49,0x7461a0,0x467fa9,0x9b843e];
const borrowedColor=0xed733d;
const standardParts=[1,3,5];
export const assemblyOffsets={engine:.92,wheel:.42,wing:.52};

function carAppearance(config,spec=standardParts,carType='gt',paint=0,sticker=0){
 const serial=Number(config?.[0]);
 const chassisId=Number.isSafeInteger(serial)&&serial>0?serial:0;
 const shell=spec[3],rawShell=spec.length>3&&!paint;
 const finish=rawShell?(shell===8?0x636c74:0xaeb2ad):paintFinishes[paint]?.color;
 return {chassisId,rawShell,sticker:stickerDesigns[sticker]?sticker:0,color:finish??(chassisId?chassisColors[(chassisId-1)%chassisColors.length]:borrowedColor),
  plate:chassisId?'#'+String(chassisId).padStart(3,'0'):'借用',spec,carType:normalizeCarType(carType),
  partVariants:spec.map((_,index)=>partVariant(config?.[index+1]))};
}

// Coordinates are in the chassis frame: metres, positive Z towards the nose.
// Preview, taillight illumination and wheel mounts use the same tooling points.
const carFixtures={
 classic:classicFixture,prototype:prototypeFixture,
 gt:{front:1.36,rear:-1.40,track:.898,axle:.353,radius:.353,wing:[0,.68,-1.94],wingScale:[1,1,1],
   engine:[0,.28,-1.30],plate:[0,.419,-2.355],lamp:[.54,.534,-2.351],exhaust:[.42,.235,-2.32],
   lights:[[.17,.523,-2.349],[.67,.503,-2.352],[.943,.536,-2.203]]},
 rally:{front:1.238,rear:-1.215,track:.868,axle:.354,radius:.354,wing:[0,1.409,-1.16],wingScale:[.82,.48,.73],
   engine:[0,.331,1.12],plate:[0,.534,-1.995],lamp:[.71,.753,-1.906],exhaust:[.573,.326,-2.025],
   doorNumber:[[.92589,.77944,.41089],[.91522,.77938,.07096],[.94221,.54903,.41081],[.92469,.54902,.07093]],
   lights:[[.85,.75,-1.82],[.68,.759,-1.913],[.47,.75,-1.951],[.24,.741,-1.97]]}
};

// AI drivers follow recorded laps. Their livery is fixed to the grid seat in
// new races so all clients, the replay and the compatible renderer agree.
const gridCars=[['classic',0xcd9d54],['prototype',0x578bb3],['rally',0xa94e47]]
 .map(([type,color],i)=>({...carAppearance(null,standardParts,type),color,plate:'RP '+(i+11)}));
function fleetAppearance(seat,version){
 return version>=6?gridCars[seat]??null:null;
}

function opponentAppearance(driver,color){
 if(driver?.appearance)return driver.appearance;
 if(driver?.config)return carAppearance(driver.config,driver.spec,driver.carType,driver.paint,driver.sticker);
 const type=normalizeCarType(driver?.carType);
 if(type!=='gt'){
  return {...carAppearance(null,driver.spec,type),color,plate:driver.name||'RAINPORT'};
 }
 return null;
}
export {carAppearance,carFixtures,opponentAppearance,fleetAppearance};

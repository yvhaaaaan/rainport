import {partRenders} from './part-renders.mjs';
import {partVariant} from './part-styles.mjs';
import {CAR_TYPES,normalizeCarType} from './car-types.mjs';

export function partThumbnail(model,variant,type='gt'){
  if(model===0)return partRenders[0][CAR_TYPES.indexOf(normalizeCarType(type))]??partRenders[0][0];
  return partRenders[model]?.[variant]??'';
}
export function rewardArt(model,serial){
  return partThumbnail(model,partVariant(serial));
}

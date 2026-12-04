import {partRenders} from './part-renders.mjs';
import {partVariant} from './part-styles.mjs';

export function partThumbnail(model,variant){
  return partRenders[model]?.[variant]??'';
}
export function rewardArt(model,serial){
  return partThumbnail(model,partVariant(serial));
}

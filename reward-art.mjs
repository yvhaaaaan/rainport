import {partRenders} from './part-renders.mjs';
import {partVariant} from './part-styles.mjs';

const frameArt='data:image/svg+xml;charset=utf-8,'+encodeURIComponent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 240 130\"><g transform=\"translate(118 65) rotate(-18) skewX(14)\"><path d=\"M-91-32H-54L-38-24H31L52-32H88L96-23V23L88 32H52L31 24H-38L-54 32H-91L-98 23V-23Z\" fill=\"#29363d\" stroke=\"#b3c4c4\" stroke-width=\"5\"/><g fill=\"none\" stroke=\"#8b9fa3\" stroke-width=\"5\"><path d=\"M-82-26v52m39-46v40m81-40v40m40-46v52M-82-23l39 43m0-40-39 43m45-41 70 36m0-36-70 36m79-41 35 46m0-46-35 46\"/></g><path d=\"M-86-30h27m116 0h25m-169 59h27m116 0h25\" fill=\"none\" stroke=\"#ea9b59\" stroke-width=\"6\"/></g></svg>");
export function partThumbnail(model,variant){
  if(model===0)return frameArt;
  return partRenders[model]?.[variant]??'';
}
export function rewardArt(model,serial){
  return partThumbnail(model,partVariant(serial));
}

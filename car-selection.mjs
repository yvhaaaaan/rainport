import {CAR_TYPES,isCarType,normalizeCarType} from './car-types.mjs';
import {frameName} from './frame-designs.mjs';

const models={
  gt:{name:'潮汐 GT',handling:'低矮宽体 · 擅长长直道'},
  rally:{name:'雨港拉力车',handling:'紧凑掀背 · 湿弯抓地强'},
  classic:{name:'港湾经典',handling:'经典轿跑 · 渐进转向'},
  prototype:{name:'港风原型',handling:'开放座舱 · 擅长高速弯'}
};

export function carTypeName(type){
  return models[normalizeCarType(type)].name;
}

// A race setup belongs to the driver's browser, independently for each chassis.
const preferences=new Map();
export function preferredCarType(driver,chassis){
  const key=driver+':type:'+chassis;
  if(!preferences.has(key)){
    let stored;
    try{stored=sessionStorage.getItem(key)}catch{}
    preferences.set(key,normalizeCarType(stored));
  }
  return preferences.get(key);
}

export function rememberCarType(driver,chassis,type){
  if(!isCarType(type))return;
  const key=driver+':type:'+chassis;
  preferences.set(key,type);
  try{sessionStorage.setItem(key,type)}catch{}
}

export function carTypePicker(group,chassis,parts,selected,locked=false){
  const cards=(locked?[selected]:CAR_TYPES).map(id=>{
    const {name,handling}=models[id];
    return '<label class="type-choice"><input type="radio" name="'+group+'" value="'+id+'"'+
    (id===selected?' checked':'')+'><span class="type-card">'+
    '<canvas class="car-preview" data-car-preview="'+chassis+'" data-parts="'+parts.join(',')+
    '" data-car-type="'+id+'" aria-hidden="true"></canvas><strong>'+name+'</strong>'+
    '<small class="type-frame">'+frameName(id)+'</small><small>'+handling+'</small></span></label>';
  }).join('');
  return '<fieldset class="type-picker"'+(locked?' disabled':'')+'><legend>本场车型</legend>'+
    '<div class="type-cards">'+cards+'</div></fieldset>';
}

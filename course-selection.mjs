import {COURSES,courseById} from './courses.mjs';
import {models,rarity,rewardPool,PAINT_CASE_MODEL,STICKER_CASE_MODEL} from './physics.mjs';

const focus={rainport:'综合配件',quarry:'引擎与公路胎',alpine:'雨胎与尾翼'};
export const courseDistance=metres=>(metres/1000).toFixed(2)+' km';

export function preferredCourse(key,available){
  let saved;
  try{saved=sessionStorage.getItem('rp-course:'+key)}catch{}
  return available.includes(saved)?saved:available[0];
}
export function rememberCourse(key,id){
  try{sessionStorage.setItem('rp-course:'+key,id)}catch{}
}
export function coursePicker(available,selected,locked=false){
  const options=available.filter(id=>Object.hasOwn(COURSES,id)).map(id=>{
    const course=COURSES[id];
    return '<label class="course-option"><input type="radio" name="course" value="'+id+'"'+
      (id===selected?' checked':'')+'><span><strong>'+course.name+'</strong><small>'+
      courseDistance(course.length)+' · '+focus[id]+'</small></span></label>';
  }).join('');
  return '<fieldset class="course-picker"'+(locked?' disabled':'')+'><legend>'+(locked?'本场地图（已锁定）':'选择地图')+'</legend>'+
    '<div class="course-options">'+options+'</div></fieldset>';
}
export function coursePoolRows(id,withFrames=true,fullAssembly=false,version=courseById(id).poolVersion+(fullAssembly?3:withFrames?0:-3)){
  return rarity.map((name,i)=>'<div class="row"><b>'+name+'</b><span>'+
    rewardPool(id,i,version).map(m=>m===STICKER_CASE_MODEL?'贴纸宝箱':m===PAINT_CASE_MODEL?'普通车漆宝箱':m===0?'H01 潮汐车架':models[m]).join(' / ')+'</span></div>').join('');
}

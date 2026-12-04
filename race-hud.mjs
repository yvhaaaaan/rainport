import {botD,clamp,NITRO_CAPACITY_MS} from './physics.mjs';
import {courseById} from './courses.mjs';
import {bindCourseGuide} from './course-guide.mjs';

export function cockpitMarkup(actions,hasNitro=false,courseId) {
  const course=courseById(courseId);
  return `<section class="raceview" aria-label="${course.name}">
    <canvas class="race-world" aria-label="${course.name}追尾视角"></canvas>
    <div class="timing-board"><span class="hud-title"><span id="race-course">${course.name}</span> <i>/</i> <span id="race-car">冲刺赛</span></span>
      <div class="race-position"><strong id="position">P8</strong><small>/ 8</small></div>
      <span id="sector">S1　${course.sectors[0]}</span>
      <div class="turn-guide" hidden><i aria-hidden="true"></i><div><strong></strong><small></small></div></div>
    </div>
    <div class="race-actions">${actions}</div>
    <div id="startlights" role="status"></div>
    <div class="split-clock"><small>单圈用时</small><b id="raceclock">0:00.000</b><span id="delta"></span></div>
    <div class="race-dash"><div class="rev-lights" aria-hidden="true"></div>
      <div class="dash-readout"><div class="speed-face"><strong id="speed">0</strong><small>km/h</small></div>
      <div class="gear-face"><b id="gear">1</b><small>挡位</small></div></div>
      ${hasNitro?'<div class="nitro-gauge"><label for="nitro-charge">氮气 <b id="nitro-time">充能中</b></label><meter id="nitro-charge" min="0" max="'+NITRO_CAPACITY_MS+'" value="0"></meter></div>':''}
    </div>
    <div class="course-strip" aria-label="赛道进度"><div class="wet-length"></div><div class="sector-divider"></div>
      ${Array.from({length:7},()=>'<i class="rival-dot"></i>').join('')}<b class="player-dot"></b></div>
    <div class="pedals">
      <div class="drive-pad steer-pad" role="group" aria-label="转向">
        <button type="button" data-key="a" aria-label="左转" aria-pressed="false"><kbd>A</kbd><i aria-hidden="true"></i></button>
        <button type="button" data-key="d" aria-label="右转" aria-pressed="false"><kbd>D</kbd><i aria-hidden="true"></i></button>
      </div>
      <div class="drive-pad throttle-pad" role="group" aria-label="踏板">
        <button type="button" data-key="s" aria-label="刹车" aria-pressed="false"><kbd>S</kbd>刹车</button>
        <button type="button" data-key="w" aria-label="油门" aria-pressed="false"><kbd>W</kbd>油门</button>
        ${hasNitro?'<button type="button" data-key="n" aria-label="氮气加速" aria-pressed="false"><kbd>空格</kbd>氮气</button>':''}
      </div>
    </div>
  </section>`;
}

export function readInstruments(view,clock) {
  const at = id=>view.querySelector('#'+id);
  const speed=at('speed'),position=at('position'),sector=at('sector'),timer=at('raceclock');
  const gear=at('gear'),delta=at('delta'),lights=at('startlights'),revs=view.querySelector('.rev-lights');
  const nitro=at('nitro-charge'),nitroTime=at('nitro-time');
  const opponents=view.querySelectorAll('.rival-dot'),player=view.querySelector('.player-dot');
  const courseName=at('race-course'),canvas=view.querySelector('.race-world');
  const firstSector=view.querySelector('.wet-length'),divider=view.querySelector('.sector-divider');
  const launchHint=window.matchMedia('(pointer:coarse)').matches?'按住油门起步，左手控制方向':'W / ↑ 加速 · S / ↓ 刹车 · 空格氮气';
  const guide=bindCourseGuide(view.querySelector('.turn-guide'));
  let last=-1,previousCue='',shownCourse;
  function update(r,place,gap,secondsToStart) {
    const course=courseById(r.courseId);
    if(course!==shownCourse){
      shownCourse=course;
      courseName.textContent=course.name;
      view.setAttribute('aria-label',course.name);
      canvas.setAttribute('aria-label',course.name+'追尾视角');
      firstSector.style.width=divider.style.left=(100*course.split/course.length)+'%';
    }
    const cue=secondsToStart>0?String(Math.ceil(secondsToStart)):r.t<1.05?'出发':'';
    if(cue!==previousCue){
      lights.textContent=cue;lights.className=cue==='出发'?'go':cue?'red':'';
      previousCue=cue;
    }
    // HUD instruments update at 16 Hz; car motion follows the display refresh rate.
    const stamp=performance.now();
    if(stamp-last<60)return cue;
    last=stamp;
    speed.textContent=Math.round(Math.hypot(r.v,r.bodySideSpeed||0)*3.6);
    if(nitro){
      nitro.value=r.nitroMs??NITRO_CAPACITY_MS;
      nitroTime.textContent=r.nitroCooldownMs===undefined?(nitro.value/1000).toFixed(1)+' s':
       r.nitroBurstMs>0?'喷射 '+(r.nitroBurstMs/1000).toFixed(1)+' s':r.nitroCooldownMs>0?'充能 '+(r.nitroCooldownMs/1000).toFixed(1)+' s':'就绪 · 空格';
      view.classList.toggle('is-boosting',!!r.nitroActive);
    }
    position.textContent='P'+place;
    timer.textContent=clock(r.t);
    const s=r.d<course.split?0:1;
    sector.textContent='S'+(s+1)+'　'+course.sectors[s];
    guide(r,secondsToStart);
    gear.textContent=r.gear||Math.min(6,Math.max(1,Math.ceil(r.v/10)));
    revs.style.setProperty('--fill',Math.round(clamp(((r.rpm||1100)-1000)/5700,0,1)*100)+'%');
    delta.textContent=gap===null?(r.d<12?launchHint:'剩余 '+((course.length-r.d)/1000).toFixed(2)+' km'):'幽灵 '+(gap>0?'+':'')+gap.toFixed(2)+' s';
    delta.className=gap!==null&&gap<0?'ahead':'';
    player.style.left=clamp(r.d/course.length*100,0,100)+'%';
    opponents.forEach((dot,i)=>{
      const distance=r.opponents?r.opponents[i].d:botD(Math.max(0,r.t-(r.rivalDelay?.[i]||0)),r.bots[i],course.id);
      dot.style.left=clamp(distance/course.length*100,0,100)+'%';
    });
    return cue;
  }
  return update;
}

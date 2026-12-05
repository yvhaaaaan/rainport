import {drop,models,rarity,PAINT_CASE_MODEL,STICKER_CASE_MODEL} from './physics.mjs';
import {partThumbnail} from './reward-art.mjs';
import {partStyles,partVariant} from './part-styles.mjs';
import {stickerDesigns,stickerCrateArt} from './stickers.mjs';
import {paintFinishes} from './paint-finishes.mjs';
import {caseArt} from './reward-case-art.mjs';

// The neighbouring cards illustrate the published pool. Their sequence is repeatable
// for a given race. Only the settled asset supplied by the caller occupies the stop.
function makeStrip(race, part, stopIndex, length,boxes) {
  let seed = 2166136261;
  for (const char of `${race.id}/${race.address || race.driver}/${race.odds}/${race.pool}`) {
    seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  }
  function next() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  return Array.from({length}, (_, i) => {
    if(i===stopIndex)return {part,box:race.stickerCase>=2,supply:boxes.find(s=>s.kind===3)??boxes.find(s=>s.kind===2)??boxes[0]};
    if(race.boxedFinish&&race.pool<10&&i%4===0)return {supply:{kind:next()<.05?2:1}};
    const sample=drop(race.rank,Math.floor(next()*10000),Math.floor(next()*12000),race.courseId,race.pool);
    if(sample?.model===PAINT_CASE_MODEL)return {supply:{kind:1}};
    if(sample?.model===STICKER_CASE_MODEL)return {supply:{kind:2}};
    if(race.pool>=10&&race.pool<=12&&next()<.05)return {supply:{kind:2}};
    return {part:sample?{...sample,previewVariant:i%3}:null,box:!!race.stickerCase&&next()<(race.stickerCaseRate??50)/100};
  });
}

function makeCard({part,box,supply}) {
  const card = document.createElement('div');
  card.className = 'reward-card';
  card.dataset.model = part?.model ?? 0;
  card.dataset.edition = supply?.kind===1||supply?.kind===2?0:part?.edition??-1;
  const type = document.createElement('span');
  type.className = 'reward-rarity';
  type.textContent = part ? rarity[part.edition] : '无部件';
  const name = document.createElement('strong');
  if(supply){
    const icon=document.createElement('img');
    icon.src=caseArt;icon.alt='';icon.className='supply-kind-'+supply.kind;
    card.classList.add('reel-supply','kind-'+supply.kind);
    type.textContent=supply.kind===3?'红色品质':'普通配置';
    name.textContent=['','车漆宝箱','贴纸宝箱','港风原型 · 整车宝箱'][supply.kind];
    card.append(type,icon,name);return card;
  }
  name.textContent = part ? models[part.model] : '本场未掉落';
  let visual;
  if (part) {
    visual = document.createElement('img');
    const variant=part.previewVariant??partVariant(part.id);
    visual.src = partThumbnail(part.model,variant);
    type.textContent+=part.model?' · '+partStyles[part.model][variant]:' · 车架';
    visual.alt = '';
    visual.draggable = false;
  } else if(box){
    visual=document.createElement('span');visual.className='reel-case-art';visual.innerHTML=stickerCrateArt;
    type.textContent='完赛奖励';name.textContent='贴纸宝箱';
  } else {
    visual = document.createElement('span');
    visual.className = 'reward-empty-icon';
  }
  card.append(type, visual, name);
  if(box){
    card.classList.add('case-card');
    if(part){const badge=document.createElement('small');badge.className='case-extra';badge.textContent='+ 贴纸宝箱';card.append(badge);}
  }
  return card;
}

export function mountRewardReel(host, {race,part,boxes=[],onReveal,sound}) {
  const firstIndex = 5, stopIndex = 27, durationMs = 4050;
  const panel = document.createElement('section');
  panel.className = 'reward-reel';
  panel.dataset.phase = 'rolling';
  panel.setAttribute('aria-label', '赛后奖箱');
  panel.innerHTML = '<div class="reward-top"><h3 class="reward-caption" role="status">正在开箱</h3>' +
    '</div><div class="reward-frame" aria-hidden="true">' +
    '<div class="reward-window"><div class="reward-strip"></div></div><div class="reward-pointer"></div></div>' +
    '<div class="reward-bottom"><button class="reward-skip ghost" type="button">跳过动画</button></div>';
  const viewport = panel.querySelector('.reward-window');
  const strip = panel.querySelector('.reward-strip');
  const skip = panel.querySelector('.reward-skip');
  const cards = makeStrip(race,part,stopIndex,stopIndex+9,boxes).map(makeCard);
  strip.append(...cards);
  host.replaceChildren(panel);

  let progress = 0, firstCenter = 0, lastCenter = 0, frame = 0, hold = 0;
  let active = true, lastTick = firstIndex;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const started = performance.now();
  function paint() {
    const center = firstCenter + (lastCenter - firstCenter) * progress;
    strip.style.transform = `translate3d(${-center}px, 0, 0)`;
  }
  function measure() {
    // The strip begins at the fixed pointer. Measure only on mount and resize.
    const centerOf = card => card.offsetLeft + card.offsetWidth / 2;
    firstCenter = centerOf(cards[firstIndex]);
    lastCenter = centerOf(cards[stopIndex]);
    paint();
  }
  const resize = new ResizeObserver(measure);
  resize.observe(viewport);
  function dispose() {
    active = false;
    cancelAnimationFrame(frame);
    clearTimeout(hold);
    resize.disconnect();
    skip.removeEventListener('click', reveal);
    reduced.removeEventListener('change', handlePreference);
    document.removeEventListener('visibilitychange', handleVisibility);
  }
  function reveal() {
    if (!active) return;
    dispose();
    if (panel.isConnected) onReveal();
  }
  function handleVisibility() {
    if (document.hidden) reveal();
  }
  function handlePreference(event) {
    if (event.matches) reveal();
  }
  function step(now) {
    if (!active) return;
    if (!panel.isConnected) { dispose(); return; }
    const elapsed = Math.min(1, (now - started) / durationMs);
    progress = 1 - (1 - elapsed) ** 2.65;
    paint();
    const index = Math.round(firstIndex + (stopIndex - firstIndex) * progress);
    if (index !== lastTick) {
      lastTick = index;
      sound?.('tick');
    }
    if (elapsed < 1) {
      frame = requestAnimationFrame(step);
      return;
    }
    panel.dataset.phase = 'landed';
    const winner = cards[stopIndex];
    winner.classList.add('is-winner');
    if (part&&!boxes.length) winner.querySelector('strong').append(' #' + String(part.id).padStart(3, '0'));
    const awardedFinish=race.paintReward&&paintFinishes[race.paintReward];
    panel.querySelector('.reward-caption').textContent = (part ? (part.model?'获得部件':'获得车架') : '本场未掉落部件')+
      (awardedFinish?' · 完赛车漆「'+awardedFinish.name+'」':'')+
      (race.stickerCase>=2?' · 获得贴纸宝箱 × 1':race.stickerReward?' · 贴纸「'+stickerDesigns[race.stickerReward].name+'」':'');
    if(boxes.length)panel.querySelector('.reward-caption').textContent=boxes.map(s=>['','普通车漆宝箱','贴纸宝箱','红色整车宝箱'][s.kind]).join(' · ');
    sound?.(part||boxes.length||race.stickerCase>=2?'win':'empty');
    hold = window.setTimeout(reveal, 620);
  }
  skip.addEventListener('click', reveal);
  reduced.addEventListener('change', handlePreference);
  document.addEventListener('visibilitychange', handleVisibility);
  measure();
  if (document.hidden || reduced.matches) queueMicrotask(reveal);
  else frame = requestAnimationFrame(step);
  return {destroy() { dispose(); panel.remove(); }};
}

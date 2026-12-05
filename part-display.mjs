import {models} from './physics.mjs';
import {partCondition,partStyles,partVariant} from './part-styles.mjs';
import {partThumbnail} from './reward-art.mjs';
import {renderPartView} from './part-studio.mjs';
import {frameName} from './frame-designs.mjs';

export function partPicture(model,serial,type='gt'){
  const variant=model?partVariant(serial):0;
  const style=partStyles[model][variant]??frameName(type);
  const condition=partCondition(model,variant);
  return '<span class="part-picture"><img alt="" loading="lazy" src="'+partThumbnail(model,variant,type)+'"><span>'+style+(condition?' · '+condition:'')+'</span></span>';
}
export function partInspector(model,serial,type='gt'){
  return inspectStyle(model,model?partVariant(serial):0,type);
}
export function inspectStyle(model,variant,type='gt'){
  const style=model?partStyles[model][variant]:frameName(type),condition=partCondition(model,variant);
  return '<figure class="part-study"><part-inspector data-model="'+model+'" data-variant="'+variant+'" data-type="'+type+'" tabindex="0" role="group" aria-label="'+models[model]+' · '+style+'，使用左右方向键旋转">'+
    '<img src="'+partThumbnail(model,variant,type)+'" alt="'+style+'"><canvas hidden aria-hidden="true"></canvas></part-inspector>'+
    '<figcaption><strong>'+style+(condition?' · '+condition:'')+'</strong><small>左右拖动或按 ← → 旋转</small></figcaption></figure>';
}

class PartInspector extends HTMLElement{
  connectedCallback(){
    this.yaw=0;
    this.frame=0;
    this.drag=null;
    this.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();
      this.rotate(event.key==='ArrowLeft'?-.22:.22);
    };
    this.onpointerdown=event=>{
      if(!event.isPrimary||event.button!==0)return;
      this.focus({preventScroll:true});
      this.setPointerCapture(event.pointerId);
      this.drag={id:event.pointerId,x:event.clientX};
    };
    this.onpointermove=event=>{
      if(this.drag?.id!==event.pointerId)return;
      this.rotate((this.drag.x-event.clientX)*Math.PI*2/Math.max(1,this.clientWidth));
      this.drag.x=event.clientX;
    };
    this.onlostpointercapture=this.onpointercancel=this.onpointerup=()=>{this.drag=null};
    this.resize=new ResizeObserver(()=>{if(this.hasAttribute('data-rotated'))this.queueDraw()});
    this.resize.observe(this);
  }
  rotate(change){
    if(!change)return;
    this.yaw=(this.yaw+change)%(Math.PI*2);
    this.queueDraw();
  }
  queueDraw(){
    if(this.frame)return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      const canvas=this.querySelector('canvas'),box=this.getBoundingClientRect();
      if(!canvas||!box.width||!box.height)return;
      const scale=Math.min(devicePixelRatio||1,2,920/box.width);
      const w=Math.round(box.width*scale),h=Math.round(box.height*scale);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      const model=Number(this.dataset.model);
      if(renderPartView(canvas,model,Number(this.dataset.variant),this.yaw,true,this.dataset.type,model>=3)){
        canvas.hidden=false;this.querySelector('img').hidden=true;this.setAttribute('data-rotated','');
      }
    });
  }
  disconnectedCallback(){
    cancelAnimationFrame(this.frame);this.resize?.disconnect();
  }
}
if(!customElements.get('part-inspector'))customElements.define('part-inspector',PartInspector);

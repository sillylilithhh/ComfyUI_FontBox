import {uid,clamp} from './model.js';
const el=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
export function rulerTicks(dimension,origin,extent,visible){if(!(dimension>0&&extent>0&&visible>0))return[];const ideal=70*dimension/extent,p=10**Math.floor(Math.log10(ideal)),major=Math.max(1,([1,2,5,10].find(n=>n*p>=ideal)||10)*p),minor=Math.max(1,major/5),ticks=[];const start=Math.max(0,Math.ceil(-origin*dimension/extent/minor)),end=Math.min(Math.floor(dimension/minor),Math.floor((visible-origin)*dimension/extent/minor));for(let i=start;i<=end&&ticks.length<500;i++){const value=Math.round(i*minor*1e6)/1e6;ticks.push({value,offset:origin+value/dimension*extent,major:Math.abs(value/major-Math.round(value/major))<1e-6});}return ticks;}
export class Guides{
 constructor(e){this.e=e;const area=el('div','canvas-area');e.viewport.replaceWith(area);e.canvasArea=area;const corner=el('div','ruler-corner');corner.textContent='px';area.append(corner);this.rulers={};for(const axis of ['y','x']){const r=el('div',`ruler ruler-${axis}`);r.title=axis==='y'?'Drag a horizontal guide':'Drag a vertical guide';r.setAttribute('aria-label',r.title);r.addEventListener('pointerdown',event=>{if(event.button===0)this.start(event,axis);});this.rulers[axis]=r;area.append(r);}area.append(e.viewport);this.layer=el('div','guide-layer');e.viewport.insertBefore(this.layer,e.taskbar);}
 metrics(){const e=this.e,v=e.viewport.getBoundingClientRect(),s=e.stage.getBoundingClientRect(),sx=e.viewport.clientWidth/(v.width||1),sy=e.viewport.clientHeight/(v.height||1);return{left:(s.left-v.left)*sx,top:(s.top-v.top)*sy,width:s.width*sx,height:s.height*sy};}
 start(event,axis,g=null){const e=this.e;event.preventDefault();event.stopPropagation();e.closePopovers();e.checkpoint();if(!g){g={id:uid(),axis,position:0};e.state.guides.push(g);}e.drag={kind:'guide',id:g.id,pointerId:event.pointerId};e.viewport.setPointerCapture(event.pointerId);this.move(event);}
 pointerDown(event){const line=event.target.closest('.guide');if(!line||event.button!==0||event.altKey)return false;const g=this.e.state.guides.find(g=>g.id===line.dataset.guideId);if(g)this.start(event,g.axis,g);return true;}
 move(event){const e=this.e,g=e.state.guides.find(g=>g.id===e.drag.id);if(!g)return;const p=e.point(event,false),v=e.localPoint(event);e.drag.remove=p[g.axis]<0||p[g.axis]>1||v.x<0||v.y<0||v.x>e.viewport.clientWidth||v.y>e.viewport.clientHeight;g.position=clamp(p[g.axis]);this.render();}
 remove(id){const e=this.e;e.checkpoint();e.state.guides=e.state.guides.filter(g=>g.id!==id);e.changed();this.render();}
 clear(){if(!this.e.state.guides.length)return;this.e.checkpoint();this.e.state.guides=[];this.e.changed();this.render();}
 render(){const e=this.e,m=this.metrics();for(const axis of ['x','y']){const h=axis==='y',ticks=rulerTicks(h?e.width:e.height,h?m.left:m.top,h?m.width:m.height,h?e.viewport.clientWidth:e.viewport.clientHeight);this.rulers[axis].innerHTML=`<svg aria-hidden="true">${ticks.map(t=>h?`<path d="M${t.offset} 22v-${t.major?9:4}"/>${t.major?`<text x="${t.offset+3}" y="10">${t.value}</text>`:''}`:`<path d="M22 ${t.offset}h-${t.major?9:4}"/>${t.major?`<text transform="translate(10 ${t.offset-3}) rotate(-90)">${t.value}</text>`:''}`).join('')}</svg>`;}
 const focused=e.root.getRootNode().activeElement?.dataset?.guideId;this.layer.replaceChildren();for(const g of e.state.guides){const vertical=g.axis==='x',line=el('div',`guide guide-${g.axis}`),pixels=Math.round(g.position*(vertical?e.width:e.height));line.style[vertical?'left':'top']=`${(vertical?m.left:m.top)+g.position*(vertical?m.width:m.height)-4}px`;line.dataset.guideId=g.id;line.tabIndex=0;line.title=`${vertical?'Vertical':'Horizontal'} guide: ${pixels} px · double-click to remove`;line.setAttribute('role','slider');line.setAttribute('aria-label',vertical?'Vertical guide':'Horizontal guide');line.setAttribute('aria-orientation',vertical?'horizontal':'vertical');line.setAttribute('aria-valuemin','0');line.setAttribute('aria-valuemax',String(vertical?e.width:e.height));line.setAttribute('aria-valuenow',String(pixels));line.classList.toggle('snapped',e.snapIndicators.some(s=>s.kind==='guide'&&s.id===g.id));const dragging=e.drag?.kind==='guide'&&e.drag.id===g.id;line.classList.toggle('dragging',dragging);line.classList.toggle('remove',dragging&&e.drag.remove);const readout=el('span','guide-readout');readout.textContent=dragging&&e.drag.remove?'Release to remove':`${pixels} px`;line.append(readout);line.addEventListener('dblclick',ev=>{ev.stopPropagation();this.remove(g.id);});line.addEventListener('keydown',ev=>{if(['Delete','Backspace'].includes(ev.key)){ev.preventDefault();ev.stopPropagation();this.remove(g.id);}else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(ev.key)){ev.preventDefault();ev.stopPropagation();const d=vertical?(ev.key==='ArrowRight'?1:ev.key==='ArrowLeft'?-1:0):(ev.key==='ArrowDown'?1:ev.key==='ArrowUp'?-1:0);if(d){e.checkpoint();g.position=clamp(g.position+d*(ev.shiftKey?10:1)/(vertical?e.width:e.height));e.changed();this.render();}}});this.layer.append(line);if(focused===g.id)line.focus({preventScroll:true});}
 for(const snap of e.snapIndicators){
  const vertical=snap.axis==='x';
  if(snap.kind==='spacing'){
   for(const [start,end] of snap.gaps){
    const line=el('div',`spacing-indicator spacing-${snap.axis}`);
    Object.assign(line.style,vertical
       ?{left:`${m.left+start*m.width}px`,top:`${m.top+snap.cross*m.height}px`,width:`${(end-start)*m.width}px`}
       :{left:`${m.left+snap.cross*m.width}px`,top:`${m.top+start*m.height}px`,height:`${(end-start)*m.height}px`});
    this.layer.append(line);
   }
  }else if(snap.kind==='box'||snap.kind==='grid'){
   const line=el('div',`snap-indicator snap-${snap.axis}`);
   line.style[vertical?'left':'top']=`${(vertical?m.left:m.top)+snap.position*(vertical?m.width:m.height)}px`;
   this.layer.append(line);
  }
 }
 }
}

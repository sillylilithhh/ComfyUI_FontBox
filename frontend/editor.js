
import {EMPTY, uid, clone, clamp, geometry, cleanBox, parseState, edges, fromEdges,
    buildCaption, formatCaption, readCaption, captionLayout} from './model.js';
import {svg} from './icons.js';
import {placeTaskbar} from './positioning.js';
import {regions, regionKey, targetsFor, snapPoint, moveGroup, resizeGroup} from './geometry.js';
import {Guides} from './guides.js';
import {EDITOR_STYLES} from './styles.js';
import {installPromptControls, drawCompositionGuide, renderPalette} from './prompt-controls.js';
const COLORS=['#79c8ff','#ffbd73','#bc9bff','#7ee0b8','#ff90b5'];
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};

const isTextField=target=>target?.matches?.('textarea,input:not([type]),input[type="text"]');

const NO_SNAPS = {x: [], y: []};
const DRAG_THRESHOLD = 4;
const NUDGE = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};

let copiedRegions = [];
export class BBoxEditor{
 constructor(host,{onChange=()=>{},dimensions=()=>[1024,1024],readScene=()=>({}),writeScene=()=>{},backgroundControls={},templates=null}={}){
  Object.assign(this,{host,onChange,dimensions,readScene,writeScene,backgroundControls,templates});
  this.state=clone(EMPTY);this.selection=new Map();this.selected=null;this.tool='draw';this.defaultType='obj';this.past=[];this.future=[];this.view={zoom:1,panX:0,panY:0};this.width=1024;this.height=1024;this.hasBackground=false;this.labelsHidden=false;this.snappingEnabled=true;this.snapSettings={boxes:true,guides:true,spacing:false};this.controlHeld=false;this.snapIndicators=[];this.taskbarOffsets=new Map();this.buttons={};this.popovers={};
  this.shadow=host.attachShadow({mode:'open'});const style=el('style');style.textContent=EDITOR_STYLES;this.root=el('section','editor');this.shadow.append(style,this.root);
  this.toolbar=el('div','toolbar');this.toolbar.setAttribute('role','toolbar');this.toolbar.setAttribute('aria-label','Bounding box tools');this.root.append(this.toolbar);
  this.taskbar=el('div','context-taskbar');this.taskbar.hidden=true;this.taskbar.setAttribute('role','toolbar');this.taskbar.setAttribute('aria-label','Selected box tools');
  this.inspector=el('div','inspector');this.root.append(this.inspector);this.viewport=el('div','viewport');this.stage=el('div','stage draw');this.stage.tabIndex=0;this.stage.setAttribute('aria-label','Bounding box drawing canvas');this.background=el('img','background');this.background.alt='Reference image';this.background.hidden=true;this.empty=el('div','empty');this.empty.append(el('strong',null,'Draw a region. Press V to edit.'),el('span',null,'Connect an image to use as a reference.'));this.layer=el('div','layer');this.overlay=document.createElementNS('http://www.w3.org/2000/svg','svg');this.overlay.classList.add('composition-guide');this.stage.append(this.background,this.empty,this.overlay,this.layer);this.popupLayer=el('div','popover-layer');this.viewport.append(this.stage,this.taskbar,this.popupLayer);this.root.append(this.viewport);this.message=el('div','notice');this.message.hidden=true;this.message.setAttribute('role','status');this.viewport.append(this.message);
  this.buildControls();installPromptControls(this);this.guides=new Guides(this);
  this.viewport.addEventListener('pointerdown',e=>this.pointerDown(e),true);this.viewport.addEventListener('pointermove',e=>this.pointerMove(e));this.viewport.addEventListener('pointerup',e=>this.pointerUp(e));this.viewport.addEventListener('pointercancel',()=>this.cancelDrag());
  this.viewport.addEventListener('contextmenu',e=>this.openLayers(e));
  this.stage.addEventListener('dblclick',e=>{if(isTextField(e.target))return;const hit=this.hits(this.point(e,false))[0];if(hit){this.setTool('select');this.select(hit.id);this.focusText('desc');}});
  this.viewport.addEventListener('wheel',e=>{if(this.popupLayer.contains(e.target))return;e.preventDefault();e.stopPropagation();const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.viewport.clientHeight:1);this.zoomAt(Math.exp(-clamp(delta,-300,300)*.002),e);},{passive:false});
  this.taskbar.addEventListener('pointerdown',e=>e.stopPropagation());this.taskbar.addEventListener('wheel',e=>e.stopPropagation());this.popupLayer.addEventListener('pointerdown',e=>e.stopPropagation());this.popupLayer.addEventListener('wheel',e=>e.stopPropagation());
  this.documentPointer=e=>{const path=e.composedPath();if(!path.includes(this.root)){if(!this.drag&&this.selection.size)this.select(null);this.closePopovers();this.toggleMenu(false);return;}if(this.openPopover&&!path.includes(this.popovers[this.openPopover])&&!path.includes(this.popoverAnchor))this.closePopovers();if(!path.includes(this.menuWrap))this.toggleMenu(false);};document.addEventListener('pointerdown',this.documentPointer,true);
  for(const event of ['pointerdown','pointermove','pointerup','mousedown','mouseup','click','wheel','dblclick','focusin','focusout'])this.root.addEventListener(event,e=>e.stopPropagation());this.root.addEventListener('keydown',e=>this.keyDown(e));
  // Keep native text clipboard events inside the editor. ComfyUI sees the shadow host as their target.
  for(const type of ['copy','cut','paste','contextmenu']){
   this.root.addEventListener(type,event=>{if(isTextField(event.target))event.stopPropagation();});
  }
  this.window=this.root.ownerDocument.defaultView;
  this.controlKey=event=>{if(event.key==='Control')this.setControlHeld(event.type==='keydown');};
  this.releaseControl=()=>this.setControlHeld(false);
  for(const type of ['keydown','keyup'])this.window.addEventListener(type,this.controlKey,true);
  this.window.addEventListener('blur',this.releaseControl);
  this.observer=new ResizeObserver(()=>this.fit());this.observer.observe(this.viewport);this.taskbarObserver=new ResizeObserver(()=>{this.positionTaskbar();this.positionPopover();});this.taskbarObserver.observe(this.taskbar);this.render();
 }
 button(name,label,action,parent=this.toolbar,icon=name,withText=false){const b=el('button',withText?'menu-item':'icon');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=svg(icon);if(withText)b.append(document.createTextNode(label));b.addEventListener('click',action);parent.append(b);this.buttons[name]=b;return b;}
 divider(parent){parent.append(el('span','divider'));}
 popup(name,label){const p=el('div','editor-popover');p.hidden=true;p.setAttribute('role','dialog');p.setAttribute('aria-label',label);this.popovers[name]=p;this.popupLayer.append(p);return p;}
 buildControls(){
  this.button('select','Select / move boxes (V)',()=>this.setTool('select'));this.button('draw','Draw a box (N)',()=>this.setTool('draw'));this.button('pan','Pan canvas (H)',()=>this.setTool('pan'));this.divider(this.toolbar);this.button('undo','Undo (Ctrl/Cmd+Z)',()=>this.undo());this.button('redo','Redo (Ctrl/Cmd+Shift+Z)',()=>this.redo());this.button('clearBoxes','Remove all bounding boxes · Undo to restore',()=>this.clearBoxes());this.divider(this.toolbar);this.button('zoomOut','Zoom out',()=>this.zoomAt(1/1.25));this.button('zoomIn','Zoom in',()=>this.zoomAt(1.25));this.button('fit','Fit canvas',()=>this.resetView());this.button('expand','Expand / close editor (Esc)',()=>this.expand());this.button('labels','Hide box labels and text',()=>{this.labelsHidden=!this.labelsHidden;if(this.labelsHidden&&this.stage.contains(this.root.getRootNode().activeElement))this.root.getRootNode().activeElement.blur();this.refreshButtons();});
  const snapping=el('div','snap-controls');
  this.toolbar.append(snapping);
  this.button('snap','Toggle snapping',()=>{this.snappingEnabled=!this.snappingEnabled;this.refreshButtons();},snapping);
  const options=this.button('snapOptions','Snapping options',()=>this.togglePopover('snapping',options),snapping,'chevron');
  options.classList.add('snap-options');options.setAttribute('aria-haspopup','dialog');
  const settings=this.popup('snapping','Snapping options');
  for(const [key,label] of [['boxes','Snap to boxes'],['guides','Snap to guides'],['spacing','Snap to equal spacing']]){
   const row=el('button','switch-row');row.type='button';row.setAttribute('role','switch');row.setAttribute('aria-label',label);row.dataset.setting=key;
   const track=el('span','switch-track');track.append(el('span','switch-thumb'));row.append(el('span',null,label),track);
   row.addEventListener('click',()=>{this.snapSettings[key]=!this.snapSettings[key];this.refreshButtons();});settings.append(row);
  }

  this.menuWrap=el('div','menu-wrap');this.toolbar.append(this.menuWrap);const menuButton=this.button('menu','File menu',()=>this.toggleMenu(),this.menuWrap);menuButton.setAttribute('aria-haspopup','menu');this.menu=el('div','file-menu');this.menu.hidden=true;this.menu.setAttribute('role','menu');this.menuWrap.append(this.menu);
  for(const [name,label,action] of [
      ['upload','Import caption JSON',()=>this.importFile()],
      ['download','Download caption JSON',()=>this.download()],
      ['output','Output settings',()=>this.togglePopover('output',this.buttons.menu)],
      ['trash','Clear caption',()=>this.clearCaption()],
      ['trash','Clear guides',()=>this.guides.clear()],
  ]){
      const b=el('button','menu-item');b.type='button';b.innerHTML=svg(name);b.append(document.createTextNode(label));b.setAttribute('role','menuitem');b.addEventListener('click',()=>{this.toggleMenu(false);action();});this.menu.append(b);
  }
  const grip=this.button('grip','Drag taskbar · double-click to reset',()=>{},this.taskbar);grip.classList.add('taskbar-grip');grip.addEventListener('pointerdown',e=>this.startTaskbarDrag(e));grip.addEventListener('dblclick',()=>this.resetTaskbar());grip.addEventListener('keydown',e=>{if(e.key==='Home'){e.preventDefault();this.resetTaskbar();}else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();const o={...(this.taskbarOffsets.get(this.selected)||{x:0,y:0})},step=e.shiftKey?1:10;o.x+=(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0);o.y+=(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0);this.taskbarOffsets.set(this.selected,o);this.positionTaskbar();}});
  this.button('resetTaskbar','Reset taskbar position',()=>this.resetTaskbar(),this.taskbar);
  this.divider(this.taskbar);
  this.button('object','Object region',()=>this.chooseType('obj'),this.taskbar);
  this.button('plain','Text region',()=>this.chooseType('text'),this.taskbar);
  const palette=this.button('palette','Region palette',()=>this.togglePopover('regionPalette',palette),this.taskbar);
  const popover=this.popup('regionPalette','Region palette');
  popover.addEventListener('contextmenu',event=>event.stopPropagation());
  this.button('lock','Lock selected regions',()=>this.toggleLock(),this.taskbar);
  this.button('cloneBox','Clone selected bounding boxes',()=>this.cloneSelected(),this.taskbar);
  this.button('trash','Delete selected boxes',()=>this.deleteSelected(),this.taskbar);
 }
 serialize(){return JSON.stringify(this.state);}

 load(value){try{this.state=parseState(value);this.selection.clear();this.selected=null;this.past=[];this.future=[];this.taskbarOffsets.clear();this.closePopovers();this.render();}catch(error){this.notify(error.message,true);}}
 snapshot(){return {state:clone(this.state),scene:clone(this.readScene())};}
 checkpoint(){this.past.push(this.snapshot());if(this.past.length>80)this.past.shift();this.future=[];}
 changed(){this.state.revision++;this.onChange(this.serialize());this.refreshButtons();}
 box(){return this.state.boxes.find(b=>b.id===this.selected);}
 geometryFor(ref){return this.state.boxes.find(b=>b.id===ref.id);}
 selectedRegions(){return [...this.selection.values()].filter(r=>this.geometryFor(r));}
 selectedBoxes(){const ids=new Set(this.selectedRegions().map(r=>r.id));return this.state.boxes.filter(b=>ids.has(b.id));}
 select(id,{toggle=false,preserve=false}={}){
  this.closePopovers();
  if(!id){this.selection.clear();this.selected=null;}
  else{
   const key=regionKey(id);
   if(toggle && this.selection.has(key))this.selection.delete(key);
   else{if(!toggle&&!preserve)this.selection.clear();this.selection.set(key,{id});}
   this.selected=this.selection.has(key)?id:[...this.selection.values()].at(-1)?.id||null;
  }
  this.render();
 }
 pruneSelection(){for(const [key,ref] of this.selection)if(!this.geometryFor(ref))this.selection.delete(key);if(!this.selection.has(regionKey(this.selected)))this.selected=[...this.selection.values()].at(-1)?.id||null;}
 selectOwners(boxes,primary=this.selected){this.selection.clear();for(const b of boxes)this.selection.set(regionKey(b.id),{id:b.id});this.selected=boxes.some(b=>b.id===primary)?primary:boxes.at(-1)?.id||null;}
 setTool(tool){this.tool=tool;this.closePopovers();if(tool!=='select'&&this.stage.contains(this.root.getRootNode().activeElement))this.root.getRootNode().activeElement?.blur();this.refreshButtons();}
 toggleMenu(open=this.menu.hidden){this.menu.hidden=!open;this.buttons.menu.setAttribute('aria-expanded',String(open));if(open)this.closePopovers();}

 togglePopover(name,anchor){
  const opening=this.openPopover!==name;
  this.closePopovers();
  if(!opening)return;
  if(name==='regionPalette'&&!this.box())return;
  this.toggleMenu(false);this.openPopover=name;this.popoverAnchor=anchor;this.popovers[name].hidden=false;
  anchor.setAttribute?.('aria-expanded','true');
  if(name==='regionPalette')this.updateRegionPalette();
  this.refreshButtons();this.positionPopover();
 }
 closePopovers({restoreFocus=false}={}){const anchor=this.popoverAnchor,active=this.root.getRootNode().activeElement;if(active&&Object.values(this.popovers).some(p=>p.contains(active)))active.blur?.();for(const p of Object.values(this.popovers))p.hidden=true;anchor?.setAttribute?.('aria-expanded','false');this.openPopover=null;this.popoverAnchor=null;if(restoreFocus)anchor?.focus?.({preventScroll:true});}
 updateRegionPalette(){
  const box=this.box();
  if(!box)return;
  renderPalette(this.popovers.regionPalette,box.palette,5,value=>{this.checkpoint();box.palette=value;this.changed();this.renderBoxes();});
 }
 positionPopover(){if(!this.openPopover)return;const p=this.popovers[this.openPopover],anchor=this.popoverAnchor.getBoundingClientRect(),v=this.viewport.getBoundingClientRect(),sx=this.viewport.clientWidth/(v.width||1),sy=this.viewport.clientHeight/(v.height||1),rect=p.getBoundingClientRect();const width=Math.max(1,Math.min(p.classList.contains('wide-popover')?310:215,this.viewport.clientWidth-16)),height=Math.min(rect.height*sy||140,this.viewport.clientHeight-16);p.style.width=`${width}px`;p.style.maxHeight=`${this.viewport.clientHeight-16}px`;let top=(anchor.bottom-v.top)*sy+6;if(top+height>this.viewport.clientHeight-8)top=(anchor.top-v.top)*sy-height-6;p.style.left=`${clamp((anchor.left-v.left)*sx,8,Math.max(8,this.viewport.clientWidth-width-8))}px`;p.style.top=`${clamp(top,8,Math.max(8,this.viewport.clientHeight-height-8))}px`;}

 refreshButtons(){
  const box=this.box(), type=box?.type||this.defaultType;
  for(const name of ['select','draw','pan'])this.setActive(this.buttons[name],this.tool===name);
  this.setActive(this.buttons.object,type==='obj');this.setActive(this.buttons.plain,type==='text');
  this.setActive(this.buttons.lock,!!box?.locked);this.setActive(this.buttons.palette,this.openPopover==='regionPalette'||!!box?.palette.length);
  for(const name of ['object','plain','palette','lock','cloneBox'])this.buttons[name].disabled=!box;
  this.buttons.trash.disabled=!this.selectedBoxes().some(region=>!region.locked);
  this.buttons.clearBoxes.disabled=!this.state.boxes.length;this.buttons.undo.disabled=!this.past.length;this.buttons.redo.disabled=!this.future.length;
  this.setActive(this.buttons.snap,this.snappingEnabled);
  this.buttons.snapOptions.setAttribute('aria-expanded',String(this.openPopover==='snapping'));
  for(const row of this.popovers.snapping.querySelectorAll('[role="switch"]'))row.setAttribute('aria-checked',String(!!this.snapSettings[row.dataset.setting]));
  this.setActive(this.buttons.labels,this.labelsHidden);this.buttons.labels.title=this.labelsHidden?'Show box labels and text':'Hide box labels and text';this.buttons.labels.setAttribute('aria-label',this.buttons.labels.title);
  this.stage.classList.toggle('draw',this.tool==='draw');this.stage.classList.toggle('pan',this.tool==='pan');this.viewport.classList.toggle('pan',this.tool==='pan');
  this.updateInteractionVisibility();
  this.updatePromptControls?.();
 }
 setActive(button,active){if(!button)return;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}
 setControlHeld(held){
  if(this.controlHeld===held)return;
  this.controlHeld=held;
  this.updateInteractionVisibility();
 }
 controlHidesOverlays(){
  return this.controlHeld&&this.selection.size>0;
 }
 updateInteractionVisibility(){
  const adjusting=!this.drag?.pending&&['move','resize'].includes(this.drag?.kind);
  const temporarilyHidden=this.controlHidesOverlays();
  this.stage.classList.toggle('labels-hidden',this.labelsHidden);
  this.stage.classList.toggle('control-overlays-hidden',temporarilyHidden);
  for(const field of this.stage.querySelectorAll('textarea,input')){
   field.readOnly=this.tool!=='select';field.tabIndex=this.tool==='select'&&!this.labelsHidden&&!temporarilyHidden?0:-1;
  }
  for(const node of this.layer.children){
   const selected=this.selection.has(regionKey(node.dataset.id));
   node.classList.toggle('adjusting',adjusting&&selected);
   const labelsHidden=this.labelsHidden||(adjusting&&selected);
   node.querySelector('.body').hidden=labelsHidden;
   node.querySelector('.tag').hidden=labelsHidden||temporarilyHidden;
   for(const handle of node.querySelectorAll('.handle'))handle.hidden=adjusting;
  }
  this.positionTaskbar();
 }
 fieldsFor(box){return box.type==='text'?[['text','Text to render verbatim'],['desc','Region description']]:[['desc','Region description']];}
 input(box,key,label){
  const field=el('textarea');field.value=box[key]||'';field.placeholder=label;field.setAttribute('aria-label',label);field.dataset.key=key;field.dataset.boxId=box.id;
  let started=false;
  field.addEventListener('focus',()=>{started=false;});
  field.addEventListener('input',()=>{
      if(!started){this.checkpoint();started=true;}
      box[key]=field.value;
      for(const other of this.root.querySelectorAll('[data-key]'))if(other!==field&&other.dataset.boxId===box.id&&other.dataset.key===key)other.value=field.value;
      this.changed();
  });
  return field;
 }
 renderBoxes(){
  this.layer.replaceChildren();
  this.empty.hidden=this.hasBackground||this.state.boxes.length>0;
  const appearance=this.state.appearance;
  const nearby=[];
  for(let index=this.state.boxes.length-1;index>=0;index--){
   const box=this.state.boxes[index],primary=box.id===this.selected,selected=this.selection.has(regionKey(box.id));
   const node=el('div',`box${primary?' selected':selected?' multi-selected':''}${box.nobbox?' unplaced':''}`);
   node.dataset.id=box.id;node.dataset.part='target';
   node.style.setProperty('--box',box.palette[0]||COLORS[index%COLORS.length]);
   node.style.setProperty('--box-opacity',`${appearance.boxOpacity}%`);
   node.style.setProperty('--label-size',`${appearance.textSize}px`);
   node.style.setProperty('--label-shadow',appearance.textOutline?'0 1px 3px #000':'none');
   this.position(node,box);
   const tag=el('div','tag'), name=`${box.type==='text'?'Text':'Object'}${box.nobbox?' · unplaced':''}${box.locked?' · locked':''}`;
   tag.title=name;tag.setAttribute('aria-label',name);
   const icon=el('span','option-icon');icon.innerHTML=svg(box.type==='text'?'plain':'object');tag.append(icon);
   if(box.locked){const lock=el('span','option-icon');lock.innerHTML=svg('lock');tag.append(lock);}
   node.append(tag);
   const body=el('div','body');
   if(primary)for(const [key,label] of this.fieldsFor(box))body.append(this.input(box,key,label));
   else{
      if(appearance.avoidOverlap){
          const overlap=nearby.filter(other=>Math.abs(other.x-box.x)<.15&&Math.abs(other.y-box.y)<.08).length;
          body.style.top=`${22+Math.min(overlap,4)*(Number(appearance.textSize)+3)}px`;
      }
      body.append(el('p',null,(box.type==='text'?box.text:box.desc)||box.desc||'Click to edit'));
   }
   nearby.push(box);
   node.append(body);
   if(primary&&!box.locked)for(const handle of ['nw','n','ne','e','se','s','sw','w']){const h=el('div','handle');h.dataset.h=handle;h.style.cursor=`${handle}-resize`;node.append(h);}
   this.layer.append(node);
  }
  this.updateInteractionVisibility();
 }
 position(n,g){Object.assign(n.style,{left:`${g.x*100}%`,top:`${g.y*100}%`,width:`${g.w*100}%`,height:`${g.h*100}%`});}
 renderInspector(){
  this.inspector.replaceChildren();
  const box=this.box(),head=el('div','inspector-head');
  this.inspector.append(head);
  const typeGroup=el('div','region-types');
  typeGroup.setAttribute('role','radiogroup');
  typeGroup.setAttribute('aria-label',box?'Region type':'New region type');
  for(const [kind,label,icon] of [['obj','Object','object'],['text','Text','plain']]){
   const option=el('label','icon region-type');option.title=label;
   option.innerHTML=svg(icon);
   const input=el('input');
   input.type='radio';input.name='fontbox-region-type';input.value=kind;input.checked=(box?.type||this.defaultType)===kind;
   input.setAttribute('aria-label',label);
   input.addEventListener('change',()=>{
    this.chooseType(kind,{focusText:false});
    this.inspector.querySelector(`.region-type input[value="${kind}"]`)?.focus({preventScroll:true});
   });
   option.prepend(input);typeGroup.append(option);
  }
  head.append(typeGroup);
  if(!box){this.inspector.append(el('span','hint','Drag to draw · V to select · Shift-drag to marquee select'));return;}
  const fields=el('div','fields');
  for(const [key,label] of this.fieldsFor(box)){const wrapper=el('label','field');wrapper.title=label;const input=this.input(box,key,label);input.rows=1;wrapper.append(input);fields.append(wrapper);}
  head.append(fields);
  const coords=el('div','coordinates');
  for(const [label,w,h] of [['px',this.width,this.height],['0–1000',1000,1000]]){
      const line=el('label','coord-field',label),input=el('input');
      input.value=box.nobbox?'':edges(box,w,h).join(', ');input.placeholder='unplaced';
      input.title='Top, left, bottom, right';input.setAttribute('aria-label',`Region bounds (${label})`);input.disabled=box.locked;
      input.addEventListener('change',()=>{
          try{
              const raw=input.value.trim();
              const next=raw?fromEdges(raw.split(/[,\s]+/).map(Number),w,h):null;
              this.checkpoint();
              if(next)Object.assign(box,next);
              box.nobbox=!next;
              this.changed();this.render();
          }catch(error){this.notify(error.message,true);}
      });
      line.append(input);coords.append(line);
  }
  this.inspector.append(coords);
 }
 render(){this.pruneSelection();this.fit();this.renderBoxes();this.renderInspector();this.refreshButtons();}
 chooseType(type,{focusText=true}={}){
  if(!this.box()){this.defaultType=type;this.renderInspector();return;}
  this.checkpoint();for(const box of this.selectedBoxes())box.type=type;
  this.changed();this.render();if(focusText)this.focusText();
 }
 focusText(key){
  if(this.tool!=='select')return;
  const selector=key?`textarea[data-key="${key}"]`:'textarea';
  const field=!this.labelsHidden&&this.root.querySelector(`.box.selected ${selector}`);
  if(field&&field.getBoundingClientRect().height>20)field.focus({preventScroll:true});else this.inspector.querySelector(selector)?.focus({preventScroll:true});
 }
 hits(point){
  return regions(this.state.boxes).filter(({g})=>point.x>=g.x&&point.x<=g.x+g.w&&point.y>=g.y&&point.y<=g.y+g.h);
 }
 point(e,constrain=true){const r=this.stage.getBoundingClientRect(),x=(e.clientX-r.left)/(r.width||1),y=(e.clientY-r.top)/(r.height||1);return{x:constrain?clamp(x):x,y:constrain?clamp(y):y};}
 localPoint(e){const r=this.viewport.getBoundingClientRect();return{x:(e.clientX-r.left)*this.viewport.clientWidth/(r.width||1),y:(e.clientY-r.top)*this.viewport.clientHeight/(r.height||1)};}

 pointerDown(e){
  if(this.taskbar.contains(e.target)||this.popupLayer.contains(e.target))return;
  const raw=this.point(e,false),inImage=raw.x>=0&&raw.x<=1&&raw.y>=0&&raw.y<=1,inStage=this.stage.contains(e.target)||!!e.target.closest('.guide');
  const outer=e.target.closest('.box'),id=outer?.dataset.id,key=regionKey(id),handle=e.target.closest('.handle')?.dataset.h;
  const marquee=e.button===0&&this.tool==='select'&&e.shiftKey&&!handle&&inImage&&inStage;
  if(!marquee&&this.guides.pointerDown(e))return;
  if(e.button===0&&e.altKey&&inImage){
   e.preventDefault();
   const hits=this.hits(raw);
   if(!hits.length)return;
   const hovered=e.target.closest('.box')?.dataset.id;
   const source=hits.find(hit=>hit.id===hovered)??hits[0];
   const next=hits[(hits.findIndex(hit=>hit.id===this.selected)+1)%hits.length];
   this.drag={kind:'alt-region',id:source.id,cycleTo:next.id,start:raw,pointerId:e.pointerId};
   this.stage.focus({preventScroll:true});
   this.viewport.setPointerCapture(e.pointerId);
   return;
  }
  if(e.button===1||(e.button===0&&this.tool==='pan')){
   e.preventDefault();this.closePopovers();this.drag={kind:'pan',start:this.localPoint(e),before:{...this.view},pointerId:e.pointerId};
   this.viewport.setPointerCapture(e.pointerId);this.viewport.classList.add('panning');return;
  }
  if(e.button!==0)return;
  this.closePopovers();this.toggleMenu(false);
  if(inImage&&inStage&&!handle&&(marquee||this.tool==='draw'||e.ctrlKey||e.metaKey)){
   e.preventDefault();
   const kind=marquee?'marquee':this.tool==='draw'?'draw':'modifier-draw';
   this.stage.focus({preventScroll:true});
   this.drag={kind,start:raw,id,pointerId:e.pointerId};
   if(!marquee)this.drag.targets=this.collectSnapTargets();
   this.draft=el('div',marquee?'draft marquee':'draft');this.stage.append(this.draft);
   this.position(this.draft,{...raw,w:0,h:0});
   this.viewport.setPointerCapture(e.pointerId);return;
  }
  if(!outer){this.stage.focus({preventScroll:true});this.select(null);return;}
  if(isTextField(e.target)&&this.selection.has(key))return;
  const already=this.selection.has(key);
  e.preventDefault();this.stage.focus({preventScroll:true});this.select(id,{preserve:already});
  if(!this.box()?.locked){
   const refs=this.selectedRegions().filter(ref=>!this.geometryFor(ref).locked).sort((a,b)=>a.id===id?-1:b.id===id?1:0);
   const before=refs.map(ref=>({...geometry(this.geometryFor(ref)),...ref}));
   this.drag={kind:handle?'resize':'move',handle,start:raw,refs,before,pointerId:e.pointerId,pending:true};
   this.drag.targets=this.collectSnapTargets(new Set(refs.map(ref=>regionKey(ref.id))));
   this.updateInteractionVisibility();this.viewport.setPointerCapture(e.pointerId);
  }
 }
 collectSnapTargets(excluded=new Set()){
  const {gridSnap,gridSize}=this.state.appearance;
  return targetsFor(regions(this.state.boxes),excluded,this.state.guides,
      {...this.snapSettings,gridSize:gridSnap?gridSize:0});
 }
 startDuplicateMove(drag){
  const source=this.geometryFor(drag);
  if(!source)return false;
  this.checkpoint();
  const [copy]=this.insertCopies([source],0);
  drag.kind='move';
  drag.refs=[{id:copy.id}];
  drag.before=[geometry(copy)];
  const excluded=new Set([regionKey(source.id),regionKey(copy.id)]);
  drag.targets=this.collectSnapTargets(excluded);
  return true;
 }
 pointerMove(e){
  if(!this.drag)return;
  const drag=this.drag;
  if(drag.kind==='guide'){this.guides.move(e);return;}
  if(drag.kind==='taskbar'){const p=this.localPoint(e);this.taskbarOffsets.set(drag.id,{x:drag.effective.x+p.x-drag.start.x,y:drag.effective.y+p.y-drag.start.y});this.positionTaskbar();return;}
  if(drag.kind==='pan'){const p=this.localPoint(e);this.view.panX=drag.before.panX+p.x-drag.start.x;this.view.panY=drag.before.panY+p.y-drag.start.y;this.applyView();return;}
  const rect=this.stage.getBoundingClientRect(),screen={x:rect.width,y:rect.height};
  const point=this.point(e,false);
  const dx=point.x-drag.start.x,dy=point.y-drag.start.y;
  drag.travel=Math.max(drag.travel??0,Math.hypot(dx*screen.x,dy*screen.y));
  if(['draw','modifier-draw','marquee'].includes(drag.kind)){
   const end={x:clamp(point.x),y:clamp(point.y)};
   let start=drag.start, finish=end;
   if(this.snappingEnabled&&drag.targets){
    const first=snapPoint(start,drag.targets,screen),last=snapPoint(end,drag.targets,screen);
    start=first.point;finish=last.point;this.snapIndicators=last.snaps;
   }else this.snapIndicators=[];
   drag.box={x:Math.min(finish.x,start.x),y:Math.min(finish.y,start.y),w:Math.abs(finish.x-start.x),h:Math.abs(finish.y-start.y)};
   this.position(this.draft,drag.box);this.guides.render();return;
  }
  if(drag.kind==='alt-region'){
   if(drag.travel<DRAG_THRESHOLD||!this.startDuplicateMove(drag))return;
  }
  if(drag.pending){
   if(drag.travel<DRAG_THRESHOLD)return;
   this.checkpoint();drag.pending=false;
  }
  const targets=!this.snappingEnabled||(drag.kind==='move'&&e.shiftKey)?NO_SNAPS:drag.targets;
  const result=drag.kind==='move'?moveGroup(drag.before,dx,dy,targets,screen)
      :resizeGroup(drag.before,drag.handle,dx,dy,e.shiftKey,targets,screen,{w:1/this.width,h:1/this.height});
  for(let index=0;index<drag.refs.length;index++){
   const box=this.geometryFor(drag.refs[index]),next=result.geometries[index],before=drag.before[index];
   if(next.x!==before.x||next.y!==before.y||next.w!==before.w||next.h!==before.h){
    Object.assign(box,{x:next.x,y:next.y,w:next.w,h:next.h,nobbox:false});
   }
  }
  this.snapIndicators=result.snaps;this.renderBoxes();this.guides.render();
 }
 pointerUp(e){
  if(!this.drag)return;
  this.pointerMove(e);
  const drag=this.drag;this.drag=null;
  if(this.viewport.hasPointerCapture(e.pointerId))this.viewport.releasePointerCapture(e.pointerId);
  this.viewport.classList.remove('panning');this.taskbar.classList.remove('dragging');this.snapIndicators=[];this.draft?.remove();this.draft=null;
  if(drag.kind==='pan'||drag.kind==='taskbar'){this.guides.render();return;}
  if(drag.kind==='alt-region'){this.select(drag.cycleTo);return;}
  if(drag.pending){this.render();return;}
  if(drag.kind==='guide'&&drag.remove)this.state.guides=this.state.guides.filter(guide=>guide.id!==drag.id);
  if(drag.kind==='marquee'){
   if(drag.travel<DRAG_THRESHOLD){if(drag.id)this.select(drag.id,{toggle:true});else this.render();return;}
   const {x,y,w,h}=drag.box;
   this.selectOwners(this.state.boxes.filter(box=>box.x<x+w&&box.x+box.w>x&&box.y<y+h&&box.y+box.h>y));
   this.render();return;
  }
  if(drag.kind==='draw'||drag.kind==='modifier-draw'){
   const box=drag.box;
   if(drag.travel<DRAG_THRESHOLD||box.w*this.stage.clientWidth<4||box.h*this.stage.clientHeight<4){
    if(drag.kind==='modifier-draw'&&drag.id)this.select(drag.id,{toggle:true});
    else this.guides.render();
    return;
   }
   this.checkpoint();
   const region=cleanBox({...box,type:this.defaultType,id:uid()});
   this.state.boxes.unshift(region);this.selectOwners([region],region.id);
  }
  this.changed();this.render();
 }
 cancelDrag(){if(!this.drag)return;const d=this.drag;if(d.kind==='pan')this.view=d.before;else if(d.kind==='taskbar'){if(d.before)this.taskbarOffsets.set(d.id,d.before);else this.taskbarOffsets.delete(d.id);}else if(!d.pending&&['guide','move','resize'].includes(d.kind)){const before=this.past.pop();if(before)this.state=before.state;}this.drag=null;this.snapIndicators=[];if(d.pointerId!=null&&this.viewport.hasPointerCapture(d.pointerId))this.viewport.releasePointerCapture(d.pointerId);this.draft?.remove();this.draft=null;this.viewport.classList.remove('panning');this.taskbar.classList.remove('dragging');this.render();}

 deleteSelected(){
  if(this.drag)this.cancelDrag();
  const ids=new Set(this.selectedBoxes().filter(box=>!box.locked).map(box=>box.id));
  if(!ids.size)return;
  this.checkpoint();this.state.boxes=this.state.boxes.filter(box=>!ids.has(box.id));this.selection.clear();this.selected=null;this.closePopovers();this.changed();this.render();
 }
 clearBoxes(){if(this.drag)this.cancelDrag();if(!this.state.boxes.length)return;this.checkpoint();this.state.boxes=[];this.selection.clear();this.selected=null;this.closePopovers();this.changed();this.render();}
 clearCaption(){this.checkpoint();this.state.boxes=[];this.state.style_palette=[];this.writeScene({background:'',high_level_description:'',aesthetics:'',lighting:'',medium:'',style:{style:'none'}});this.selectOwners([]);this.changed();this.render();}
 toggleLock(boxes=this.selectedBoxes()){if(!boxes.length)return;this.checkpoint();const locked=!boxes.every(box=>box.locked);for(const box of boxes)box.locked=locked;this.changed();this.render();}
 insertCopies(regionsToCopy,offset){
  const copies=regionsToCopy.map(box=>({...clone(box),id:uid(),locked:false,nobbox:false,
      x:clamp(box.x+offset,0,1-box.w),y:clamp(box.y+offset,0,1-box.h)}));
  this.state.boxes.unshift(...copies);
  this.selectOwners(copies,copies[0].id);this.tool='select';this.closePopovers();
  return copies;
 }
 addCopies(regionsToCopy){
  if(!regionsToCopy.length)return;
  this.checkpoint();
  this.insertCopies(regionsToCopy,.02);
  this.changed();this.render();
 }
 cloneSelected(){if(this.drag)this.cancelDrag();this.addCopies(this.selectedBoxes());}
 restore(snapshot){
  const revision=this.state.revision;this.state=snapshot.state;this.state.revision=revision;
  const currentScene=this.readScene();
  if(JSON.stringify(currentScene)!==JSON.stringify(snapshot.scene))this.writeScene(snapshot.scene);
  this.selection.clear();this.selected=null;this.closePopovers();this.changed();this.render();
 }
 undo(){if(!this.past.length)return;this.future.push(this.snapshot());this.restore(this.past.pop());}
 redo(){if(!this.future.length)return;this.past.push(this.snapshot());this.restore(this.future.pop());}
 openLayers(event){
  if(isTextField(event.target)||this.popupLayer.contains(event.target)||this.taskbar.contains(event.target))return;
  event.preventDefault();
  const x=event.clientX,y=event.clientY;
  this.togglePopover('layers',{getBoundingClientRect:()=>({left:x,top:y,bottom:y})});
  if(this.openPopover==='layers'){this.renderLayers();this.positionPopover();}
 }
 renderLayers(){
  const panel=this.popovers.layers;panel.replaceChildren();
  if(!this.state.boxes.length){panel.append(el('p','hint','Draw or import regions to arrange their layers.'));return;}
  this.state.boxes.forEach((box,index)=>{
   const row=el('div','layer-row');row.draggable=true;
   const name=(box.type==='text'?box.text:box.desc)||box.desc||(box.type==='text'?'Text':'Object');
   const action=(label,callback)=>{const button=el('button','menu-item',label);button.type='button';button.addEventListener('click',callback);return button;};
   const choose=action(name,()=>{this.setTool('select');this.select(box.id);});choose.title=name;
   row.append(choose,action(box.locked?'Unlock':'Lock',()=>{this.toggleLock([box]);this.renderLayers();}),
       action('Duplicate',()=>this.addCopies([box])));
   const remove=action('Delete',()=>{this.selectOwners([box]);this.deleteSelected();this.renderLayers();});remove.disabled=box.locked;row.append(remove);
   row.addEventListener('dragstart',event=>{this.draggedLayer=box.id;event.dataTransfer.setData('text/plain',box.id);});
   row.addEventListener('dragend',()=>{this.draggedLayer=null;});
   row.addEventListener('dragover',event=>{if(this.draggedLayer)event.preventDefault();});
   row.addEventListener('drop',event=>{event.preventDefault();this.reorderLayer(this.draggedLayer,index);this.draggedLayer=null;});
   const up=action('↑',()=>this.reorderLayer(box.id,index-1));up.setAttribute('aria-label',`Bring ${name} forward`);up.disabled=index===0;
   const down=action('↓',()=>this.reorderLayer(box.id,index+1));down.setAttribute('aria-label',`Send ${name} backward`);down.disabled=index===this.state.boxes.length-1;row.append(up,down);
   panel.append(row);
  });
 }
 reorderLayer(id,target){
  const index=this.state.boxes.findIndex(box=>box.id===id);
  if(index<0||index===target||target<0||target>=this.state.boxes.length)return;
  this.checkpoint();const [box]=this.state.boxes.splice(index,1);this.state.boxes.splice(target,0,box);this.changed();this.render();this.renderLayers();
 }
 nudge(direction,pixels){
  const boxes=this.selectedBoxes().filter(box=>!box.locked);
  if(this.drag||!boxes.length)return false;
  const [x,y]=direction;
  const {geometries}=moveGroup(boxes,x*pixels/this.width,y*pixels/this.height,NO_SNAPS,{x:1,y:1});
  if(!geometries.some((box,index)=>box.x!==boxes[index].x||box.y!==boxes[index].y))return true;
  this.checkpoint();
  boxes.forEach((box,index)=>Object.assign(box,{x:geometries[index].x,y:geometries[index].y,nobbox:false}));
  this.changed();this.render();
  return true;
 }
 keyDown(e){
  e.stopPropagation();
  if(e.key==='Escape'){if(this.drag)this.cancelDrag();else if(this.openPopover)this.closePopovers({restoreFocus:true});else if(!this.menu.hidden)this.toggleMenu(false);else if(this.modal)this.expand();else this.select(null);e.preventDefault();return;}
  if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
  const key=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
   if(key==='z'){e.preventDefault();e.shiftKey?this.redo():this.undo();}
   if(key==='c'&&this.selection.size){e.preventDefault();copiedRegions=clone(this.selectedBoxes());}
   if(key==='v'&&copiedRegions.length){e.preventDefault();this.addCopies(copiedRegions);}
   if(key==='d'&&this.selection.size){e.preventDefault();this.cloneSelected();}
   return;
  }
  if(!e.altKey&&NUDGE[e.key]&&this.nudge(NUDGE[e.key],e.shiftKey?10:1)){e.preventDefault();return;}
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();this.deleteSelected();}
  else if(key==='v')this.setTool('select');else if(key==='n')this.setTool('draw');else if(key==='h')this.setTool('pan');
 }
 fit(){
  const referenceSize=this.referenceBackground?.size;
  const [width,height]=referenceSize??this.dimensions();
  this.width=Math.max(1,Number(width)||1024);
  this.height=Math.max(1,Number(height)||1024);
  const scale=Math.min(
   Math.max(1,this.viewport.clientWidth-24)/this.width,
   Math.max(1,this.viewport.clientHeight-24)/this.height,
   referenceSize?1:Infinity,
  );
  this.stage.style.width=`${this.width*scale}px`;
  this.stage.style.height=`${this.height*scale}px`;
  this.applyView();
 }
 refreshDimensions(){
  const width=this.width,height=this.height;
  this.fit();
  if(this.width!==width||this.height!==height){
   this.renderInspector();
   this.updatePromptControls?.();
  }
 }
 applyView(){this.stage.style.transform=`translate(-50%, -50%) translate(${this.view.panX}px, ${this.view.panY}px) scale(${this.view.zoom})`;this.positionTaskbar();this.positionPopover();this.guides?.render();drawCompositionGuide(this);}
 resetView(){this.view={zoom:1,panX:0,panY:0};this.fit();}
 zoomAt(factor,event){const p=event?this.localPoint(event):{x:this.viewport.clientWidth/2,y:this.viewport.clientHeight/2},old=this.view.zoom,next=clamp(old*factor,.25,8),ratio=next/old;this.view.panX=p.x-this.viewport.clientWidth/2-(p.x-this.viewport.clientWidth/2-this.view.panX)*ratio;this.view.panY=p.y-this.viewport.clientHeight/2-(p.y-this.viewport.clientHeight/2-this.view.panY)*ratio;this.view.zoom=next;this.applyView();}
 selectionBounds(){const gs=this.selectedRegions().map(r=>this.geometryFor(r));if(!gs.length)return null;const x=Math.min(...gs.map(b=>b.x)),y=Math.min(...gs.map(b=>b.y));return{x,y,w:Math.max(...gs.map(b=>b.x+b.w))-x,h:Math.max(...gs.map(b=>b.y+b.h))-y};}
 positionTaskbar(){const b=this.selectionBounds();if(!b||this.controlHidesOverlays()||(!this.drag?.pending&&['move','resize','marquee'].includes(this.drag?.kind))){this.taskbar.hidden=true;return;}const v=this.viewport.getBoundingClientRect(),s=this.stage.getBoundingClientRect(),w=this.viewport.clientWidth,h=this.viewport.clientHeight;if(!v.width||!v.height){this.taskbar.hidden=true;return;}const sx=w/v.width,sy=h/v.height,left=(s.left+b.x*s.width-v.left)*sx,top=(s.top+b.y*s.height-v.top)*sy,bounds={left,top,right:left+b.w*s.width*sx,bottom:top+b.h*s.height*sy};this.taskbar.hidden=false;const r=this.taskbar.getBoundingClientRect(),position=placeTaskbar(bounds,w,h,r.width*sx||300,r.height*sy||38);this.taskbar.hidden=!position.visible;if(position.visible){this.taskbarAnchor=position;const o=this.taskbarOffsets.get(this.selected)||{x:0,y:0};this.taskbar.style.left=`${clamp(position.left+o.x,8,Math.max(8,w-r.width*sx-8))}px`;this.taskbar.style.top=`${clamp(position.top+o.y,8,Math.max(8,h-r.height*sy-8))}px`;this.taskbar.dataset.side=position.side;this.buttons.resetTaskbar.disabled=!this.taskbarOffsets.has(this.selected);}}
 startTaskbarDrag(e){if(e.button!==0||!this.box())return;e.preventDefault();e.stopPropagation();this.closePopovers();const a=this.taskbarAnchor||{left:0,top:0};this.drag={kind:'taskbar',id:this.selected,start:this.localPoint(e),before:this.taskbarOffsets.has(this.selected)?{...this.taskbarOffsets.get(this.selected)}:null,effective:{x:parseFloat(this.taskbar.style.left)-a.left,y:parseFloat(this.taskbar.style.top)-a.top},pointerId:e.pointerId};this.viewport.setPointerCapture(e.pointerId);this.taskbar.classList.add('dragging');}
 resetTaskbar(){if(this.selected)this.taskbarOffsets.delete(this.selected);this.positionTaskbar();this.positionPopover();}
 notify(text,error=false){clearTimeout(this.noticeTimer);this.message.textContent=text;this.message.classList.toggle('error',error);this.message.hidden=false;this.noticeTimer=setTimeout(()=>{this.message.hidden=true;},error?6000:2400);}

 captionData(){return buildCaption(this.state,this.readScene(),this.width,this.height);}
 caption(){return formatCaption(this.captionData(),this.state.format);}
 applyCaption(raw,{insert=false,wired=false}={}){
  const caption=readCaption(raw),absolute=!wired&&this.state.coordinates==='absolute';
  const result=captionLayout(caption,absolute?this.width:1000,absolute?this.height:1000,wired?'yx':this.state.order);
  if(!wired)this.checkpoint();
  if(insert)this.state.boxes.unshift(...result.boxes);
  else{this.state.boxes=result.boxes;this.state.style_palette=result.style_palette;this.writeScene(result.scene);}
  this.selectOwners(insert?result.boxes:[]);this.changed();this.render();
  return result.boxes.length;
 }
 download(){const blob=new Blob([this.caption()],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='fontbox-ideogram-4.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 importFile(){const f=el('input');f.type='file';f.accept='.json,application/json';f.addEventListener('change',async()=>{if(!f.files[0])return;try{const count=this.applyCaption(await f.files[0].text());this.notify(`Imported ${count} regions`);}catch(error){this.notify(error.message,true);}});f.click();}
 expand(){this.closePopovers();if(this.modal){this.shadow.append(this.root);this.portal.remove();this.modal=null;this.portal=null;}else{this.portal=el('div');document.body.append(this.portal);const shadow=this.portal.attachShadow({mode:'open'}),style=el('style');style.textContent=EDITOR_STYLES;this.modal=el('div','modal');this.modal.setAttribute('role','dialog');this.modal.setAttribute('aria-label','FontBox');shadow.append(style,this.modal);this.modal.append(this.root);}requestAnimationFrame(()=>{if(!this.destroyed)this.fit();});}

 refreshBackground(){
  const url=this.overrideBackground?.url||this.referenceBackground?.url;
  if(url&&this.background.getAttribute('src')!==url)this.background.src=url;
  if(!url)this.background.removeAttribute('src');
  this.hasBackground=!!url;
  this.background.hidden=!this.hasBackground;
  this.empty.hidden=this.hasBackground||this.state.boxes.length>0;
  this.refreshDimensions();
 }
 async setBackground(url,{override=false,size=null}={}){
  // Track the attached reference independently of grabbed images and live sampling frames.
  const layer=override?'overrideBackground':'referenceBackground';
  const previous=this[layer];
  const frame={url:override&&url?previous?.url:null,size};
  this[layer]=frame;
  if(!override||!url)this.refreshBackground();
  if(!url)return true;

  const image=await new Promise(resolve=>{
   const probe=new Image();
   probe.onload=()=>resolve(probe.naturalWidth>0&&probe.naturalHeight>0?probe:null);
   probe.onerror=()=>resolve(null);
   probe.src=url;
  });
  if(this.destroyed||this[layer]!==frame)return false;

  frame.url=image?.src??null;
  if(!override&&!frame.size&&image)frame.size=[image.naturalWidth,image.naturalHeight];
  this.refreshBackground();
  if(!image)this.notify('Background preview could not load.',true);
  return !!image;
 }
 sync(output){
  if(output.fontbox_notice?.[0])this.notify(output.fontbox_notice[0],true);
  if(output.fontbox_revision?.[0]===this.state.revision){
   const caption=output.fontbox_caption?.[0],boxes=output.fontbox_boxes?.[0];
   if(caption)this.applyCaption(caption,{wired:true});
   else if(boxes){this.state.boxes=parseState({boxes:JSON.parse(boxes)}).boxes;this.changed();}
  }
  this.render();
 }
 destroy(){this.destroyed=true;for(const type of ['keydown','keyup'])this.window.removeEventListener(type,this.controlKey,true);this.window.removeEventListener('blur',this.releaseControl);clearTimeout(this.noticeTimer);document.removeEventListener('pointerdown',this.documentPointer,true);this.observer.disconnect();this.taskbarObserver.disconnect();this.portal?.remove();this.host.remove();}
}

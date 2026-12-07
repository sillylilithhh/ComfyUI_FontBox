import assert from 'node:assert/strict';
const {Window}=await import(process.env.HAPPY_DOM_PATH||'happy-dom');const window=new Window({url:'http://localhost/'});
for(const key of ['document','Image','Event','PointerEvent','KeyboardEvent','WheelEvent','ResizeObserver','HTMLElement'])globalThis[key]=window[key];globalThis.requestAnimationFrame=fn=>setTimeout(fn,0);
let graphScale=1;const captured=new Set();
window.HTMLElement.prototype.getBoundingClientRect=function(){let x=50,y=70,width=640,height=320;
 if(this.classList.contains('stage')){const z=Number(this.style.transform.match(/scale\(([^)]+)\)/)?.[1]||1),p=this.style.transform.match(/translate\(([-\d.e]+)px, ([-\d.e]+)px\)/);width=(parseFloat(this.style.width)||592)*z;height=(parseFloat(this.style.height)||296)*z;x+=(640-width)/2+Number(p?.[1]||0);y+=(320-height)/2+Number(p?.[2]||0);}
 if(this.classList.contains('context-taskbar')){x+=parseFloat(this.style.left)||0;y+=parseFloat(this.style.top)||0;width=300;height=38;}
 if(this.classList.contains('editor-popover')){x+=parseFloat(this.style.left)||0;y+=parseFloat(this.style.top)||0;width=205;height=this.classList.contains('extra-popover')?135:140;}
 return{left:x*graphScale,top:y*graphScale,width:width*graphScale,height:height*graphScale,right:(x+width)*graphScale,bottom:(y+height)*graphScale};};
Object.defineProperty(window.HTMLElement.prototype,'clientWidth',{get(){return this.classList.contains('stage')?parseFloat(this.style.width)||592:640;}});Object.defineProperty(window.HTMLElement.prototype,'clientHeight',{get(){return this.classList.contains('stage')?parseFloat(this.style.height)||296:320;}});
window.HTMLElement.prototype.setPointerCapture=id=>captured.add(id);window.HTMLElement.prototype.releasePointerCapture=id=>captured.delete(id);window.HTMLElement.prototype.hasPointerCapture=id=>captured.has(id);
const {BBoxEditor}=await import('../frontend/editor.js');const host=document.createElement('div');document.body.append(host);let edits=0;const e=new BBoxEditor(host,{dimensions:()=>[1000,500],onChange:()=>edits++});
const dispatch=(target,type,x,y,extra={})=>target.dispatchEvent(new PointerEvent(type,{button:0,pointerId:1,clientX:x,clientY:y,bubbles:true,composed:true,cancelable:true,...extra}));
const at=(x,y)=>{const r=e.stage.getBoundingClientRect();return[r.left+x*r.width,r.top+y*r.height];};
const region=(id,part='target')=>[...e.layer.children].find(n=>n.dataset.id===id&&n.dataset.part===part);
const draw=(x,y,w,h)=>{dispatch(e.stage,'pointerdown',...at(x,y));dispatch(e.viewport,'pointermove',...at(x+w,y+h));dispatch(e.viewport,'pointerup',...at(x+w,y+h));};
const type=(field,value)=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));};
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const initial={boxes:[{id:'a',x:.1,y:.1,w:.2,h:.1,type:'text',text:'After',desc:'A headline'},{id:'b',x:.45,y:.4,w:.1,h:.2,desc:'Second'},{id:'c',x:.8,y:.1,w:.15,h:.1,desc:'Third'}]};
e.load(initial);e.setTool('select');e.select('a');
assert(!e.taskbar.hidden);assert(e.taskbar.contains(e.buttons.cloneBox));assert(!e.toolbar.contains(e.buttons.cloneBox));
assert.equal(e.buttons.cloneBox.nextElementSibling,e.buttons.trash);
e.buttons.object.click();assert.equal(e.box().type,'obj');assert.equal(e.inspector.querySelector('[data-key="text"]'),null);
e.buttons.plain.click();assert.equal(e.box().type,'text');assert.equal(e.inspector.querySelector('[data-key="text"]').value,'After');
e.buttons.labels.click();assert(e.labelsHidden);assert([...e.layer.querySelectorAll('.body,.tag')].every(n=>n.hidden));
type(e.inspector.querySelector('[data-key="text"]'),'Hidden but editable');assert.equal(e.box().text,'Hidden but editable');
e.buttons.labels.click();assert(!region('a').querySelector('.body').hidden);
// ComfyUI's document handlers must not receive text clipboard events from the shadow editor.
const textField=e.inspector.querySelector('[data-key="text"]');
const clipboardEvents=['copy','cut','paste'];
let graphClipboardEvents=0;
const graphClipboard=()=>{graphClipboardEvents++;};
for(const name of clipboardEvents){
    document.addEventListener(name,graphClipboard);
    const event=new Event(name,{bubbles:true,composed:true,cancelable:true});
    assert(textField.dispatchEvent(event));
    assert.equal(event.defaultPrevented,false);
    document.removeEventListener(name,graphClipboard);
}
assert.equal(graphClipboardEvents,0);
const regionText=region('a').querySelector('[data-key="text"]');
assert(regionText.dispatchEvent(new Event('contextmenu',{bubbles:true,composed:true,cancelable:true})));
assert.equal(e.openPopover,null);
e.buttons.palette.click();assert.equal(e.openPopover,'regionPalette');
const palette=e.popovers.regionPalette;type(palette.querySelector('[aria-label="Hex color"]'),'#ABCDEF');
palette.querySelector('button').click();assert.deepEqual(e.box().palette,['#ABCDEF']);
e.closePopovers();
// Ctrl/Shift clicks select/toggle regions; moving and resizing apply common deltas.
e.snapSettings={boxes:false,guides:false};
dispatch(region('b'),'pointerdown',...at(.45,.4),{ctrlKey:true});dispatch(e.viewport,'pointerup',...at(.45,.4),{ctrlKey:true});assert.equal(e.selection.size,2);assert.equal(e.selected,'b');const before=e.state.boxes.slice(0,2).map(b=>({...b}));dispatch(region('b'),'pointerdown',...at(.45,.4));dispatch(e.viewport,'pointermove',...at(.5,.43));assert(e.taskbar.hidden);assert([...e.layer.querySelectorAll('.handle')].every(n=>n.hidden));assert(region('a').querySelector('.body').hidden);assert(region('b').querySelector('.body').hidden);dispatch(e.viewport,'pointerup',...at(.5,.43));near(e.state.boxes[0].x-before[0].x,.05);near(e.state.boxes[1].x-before[1].x,.05);near(e.state.boxes[0].y-before[0].y,.03);near(e.state.boxes[1].y-before[1].y,.03);
const widths=e.state.boxes.slice(0,2).map(b=>b.w),primary=e.box();dispatch(region('b').querySelector('[data-h="e"]'),'pointerdown',...at(primary.x+primary.w,primary.y+primary.h/2));dispatch(e.viewport,'pointerup',...at(primary.x+primary.w+.04,primary.y+primary.h/2));near(e.state.boxes[0].w-widths[0],.04);near(e.state.boxes[1].w-widths[1],.04);
const ratios=e.state.boxes.slice(0,2).map(b=>b.w/b.h),scaleBefore=e.state.boxes.slice(0,2).map(b=>b.w),p={...e.box()};dispatch(region('b').querySelector('[data-h="se"]'),'pointerdown',...at(p.x+p.w,p.y+p.h),{shiftKey:true});dispatch(e.viewport,'pointerup',...at(p.x+p.w+.03,p.y+p.h+.02),{shiftKey:true});near(e.state.boxes[0].w/e.state.boxes[0].h,ratios[0]);near(e.state.boxes[1].w/e.state.boxes[1].h,ratios[1]);near(e.state.boxes[0].w/scaleBefore[0],e.state.boxes[1].w/scaleBefore[1]);
dispatch(region('a'),'pointerdown',...at(e.state.boxes[0].x,e.state.boxes[0].y),{shiftKey:true});
dispatch(e.viewport,'pointerup',...at(e.state.boxes[0].x,e.state.boxes[0].y),{shiftKey:true});assert.equal(e.selection.size,1);assert.equal(e.selected,'b');
// Outside the entire editor clears selection; its controls retain it.
e.snapSettings={boxes:true,guides:true,spacing:false};
e.buttons.snap.click();
assert.equal(e.snappingEnabled,false);
assert.equal(e.buttons.snap.getAttribute('aria-pressed'),'false');
assert.equal(e.openPopover,null);
e.buttons.snapOptions.click();
assert.equal(e.openPopover,'snapping');
const switches=e.popovers.snapping.querySelectorAll('[role="switch"]');
assert.equal(switches.length,3);
assert.equal(switches[0].getAttribute('aria-checked'),'true');
assert.equal(switches[2].getAttribute('aria-checked'),'false');
switches[0].click();
assert.equal(e.snapSettings.boxes,false);
switches[2].click();
assert.equal(e.snapSettings.spacing,true);
assert(e.selected);
e.closePopovers();
e.buttons.snap.click();
assert.equal(e.snappingEnabled,true);
assert.equal(e.snapSettings.spacing,true);
const outside=document.createElement('button');document.body.append(outside);dispatch(outside,'pointerdown',1000,1000);
assert.equal(e.selection.size,0);assert.equal(e.selected,null);assert(e.taskbar.hidden);
// Guide snapping applies to resize; bbox snapping is independently switchable.
e.load({boxes:[{id:'a',x:.1,y:.1,w:.2,h:.1,content:'A'},{id:'b',x:.7,y:.1,w:.2,h:.1,content:'B'}],guides:[{id:'g',axis:'x',position:.5}]});e.setTool('select');e.select('a');e.snapSettings={guides:true,boxes:false};dispatch(region('a').querySelector('[data-h="e"]'),'pointerdown',...at(.3,.15));dispatch(e.viewport,'pointerup',...at(.497,.15));near(e.box().x+e.box().w,.5);
e.state.boxes[0].w=.2;e.render();e.snapSettings={guides:false,boxes:true};dispatch(region('a').querySelector('[data-h="e"]'),'pointerdown',...at(.3,.15));dispatch(e.viewport,'pointerup',...at(.695,.15));near(e.box().x+e.box().w,.7);
e.state.boxes[0].w=.2;e.render();e.snappingEnabled=false;dispatch(region('a').querySelector('[data-h="e"]'),'pointerdown',...at(.3,.15));dispatch(e.viewport,'pointerup',...at(.695,.15));near(e.box().x+e.box().w,.695);e.snappingEnabled=true;
// Aspect locking still holds while a resize snaps to a guide, including graph zoom.
e.state.boxes[0].w=.2;e.render();e.snapSettings={guides:true,boxes:false};graphScale=.5;const ratio=e.box().w/e.box().h;dispatch(region('a').querySelector('[data-h="se"]'),'pointerdown',...at(.3,.2),{shiftKey:true});dispatch(e.viewport,'pointerup',...at(.497,.3),{shiftKey:true});near(e.box().w/e.box().h,ratio);near(e.box().x+e.box().w,.5);graphScale=1;
// Coordinate edits, locking, layer order and undo affect the actual caption.
let coord=e.inspector.querySelector('[aria-label="Region bounds (0–1000)"]');
coord.value='100, 300, 300, 600';coord.dispatchEvent(new Event('change',{bubbles:true}));
assert.deepEqual(e.captionData().compositional_deconstruction.elements[0].bbox,[100,300,300,600]);
e.buttons.lock.click();assert(e.box().locked);assert(e.buttons.trash.disabled);
e.buttons.lock.click();e.reorderLayer('a',1);
assert.equal(e.state.boxes[1].id,'a');e.undo();assert.equal(e.state.boxes[0].id,'a');
e.select('a');e.buttons.cloneBox.click();assert.equal(e.state.boxes.length,3);
e.buttons.trash.click();assert.equal(e.state.boxes.length,2);
e.buttons.clearBoxes.click();assert.equal(e.state.boxes.length,0);assert.equal(e.state.guides.length,1);
e.undo();assert.equal(e.state.boxes.length,2);e.redo();assert.equal(e.state.boxes.length,0);
// Alt-click still cycles overlapping regions. Alt-drag makes one editable copy at the drop point.
const afterClear=e.serialize();
e.load({boxes:[
    {id:'front',x:.12,y:.1,w:.2,h:.2,type:'text',text:'Front',desc:'Headline',palette:['#ABCDEF']},
    {id:'back',x:.15,y:.11,w:.2,h:.2,type:'obj',desc:'Second layer',locked:true},
]});
e.snapSettings={boxes:false,guides:false};
e.select('front');
dispatch(region('front'),'pointerdown',...at(.18,.14),{altKey:true});
dispatch(e.viewport,'pointerup',...at(.18,.14),{altKey:true});
assert.equal(e.selected,'back');
assert.equal(e.state.boxes.length,2);
const original=structuredClone(e.state.boxes);
dispatch(region('back'),'pointerdown',...at(.18,.14),{altKey:true});
dispatch(e.viewport,'pointermove',...at(.35,.31),{altKey:true});
assert.equal(e.state.boxes.length,3);
dispatch(e.viewport,'pointerup',...at(.39,.35),{altKey:true});
const duplicate=e.box();
assert.notEqual(duplicate.id,'back');
assert.equal(duplicate.desc,'Second layer');
assert.equal(duplicate.locked,false);
near(duplicate.x,.36);
near(duplicate.y,.32);
assert.deepEqual(e.state.boxes.slice(1),original);
e.undo();
assert.deepEqual(e.state.boxes,original);
e.redo();
assert.equal(e.state.boxes[0].id,duplicate.id);
e.undo();
dispatch(region('front'),'pointerdown',...at(.14,.12),{altKey:true});
dispatch(e.viewport,'pointermove',...at(.3,.3),{altKey:true});
dispatch(e.viewport,'pointercancel',...at(.3,.3),{altKey:true});
assert.deepEqual(e.state.boxes,original);
e.load(afterClear);
// Start a marquee inside an active text field. A click without travel still toggles a box.
e.load({boxes:[
    {id:'a',x:.1,y:.1,w:.2,h:.2,type:'text',text:'First'},
    {id:'b',x:.4,y:.4,w:.2,h:.2,type:'obj'},
    {id:'locked',x:.72,y:.73,w:.14,h:.14,locked:true},
]});
e.setTool('select');e.select('a');
const inline=e.layer.querySelector('.box.selected textarea');
inline.focus();
dispatch(inline,'pointerdown',...at(.2,.25),{shiftKey:true});
assert.equal(e.drag.kind,'marquee');
assert.equal(e.shadow.activeElement,e.stage);
dispatch(e.viewport,'pointermove',...at(.64,.65),{shiftKey:true});
dispatch(e.viewport,'pointerup',...at(.64,.65),{shiftKey:true});
assert.deepEqual(e.selectedBoxes().map(box=>box.id),['a','b']);

// Nudging uses image pixels, acts on the whole selection, and respects text editing and locked boxes.
const key=(target,name,extra={})=>target.dispatchEvent(new KeyboardEvent(extra.type??'keydown',{
    key:name,bubbles:true,composed:true,cancelable:true,...extra,
}));
key(e.stage,'ArrowRight');
near(e.state.boxes[0].x,.101);
near(e.state.boxes[1].x,.401);
key(e.stage,'ArrowDown',{shiftKey:true});
near(e.state.boxes[0].y,.12);
near(e.state.boxes[1].y,.42);
e.select('locked',{toggle:true});
key(e.stage,'ArrowLeft',{shiftKey:true});
near(e.state.boxes[0].x,.091);
near(e.state.boxes[1].x,.391);
near(e.state.boxes[2].x,.72);
const typed=e.inspector.querySelector('textarea');
typed.focus();
assert(key(typed,'ArrowLeft'));
near(e.state.boxes[0].x,.091);

// Ctrl hides overlays while navigating the canvas and leaves text clipboard shortcuts available.
e.select('a');e.stage.focus();
key(e.stage,'Control',{ctrlKey:true});
assert(e.taskbar.hidden);
assert(e.layer.querySelector('.box.selected .tag').hidden);
assert(!e.layer.querySelector('.box.selected .handle').hidden);
key(e.stage,'Control',{type:'keyup'});
assert(!e.taskbar.hidden);
assert(!e.layer.querySelector('.box.selected .tag').hidden);
const editing=e.layer.querySelector('.box.selected textarea');
editing.focus();
key(editing,'Control',{ctrlKey:true});
assert(e.stage.classList.contains('control-overlays-hidden'));
assert.equal(e.shadow.activeElement,editing);
assert(!e.layer.querySelector('.box.selected .body').hidden);
key(editing,'Control',{type:'keyup'});

// The inspector has two icon radios, and the file menu opens output settings.
const objectRadio=e.inspector.querySelector('input[type="radio"][value="obj"]');
assert.equal(e.inspector.querySelector('select'),null);
assert.equal(e.inspector.querySelector('[title="Canvas dimensions"]'),null);
assert(e.inspector.querySelector('input[value="text"]').checked);
objectRadio.click();
assert.equal(e.box().type,'obj');
assert(e.inspector.querySelector('input[value="obj"]').checked);
e.buttons.menu.click();
[...e.menu.querySelectorAll('button')].find(b=>b.textContent==='Output settings').click();
assert.equal(e.openPopover,'output');
assert.equal(e.menu.hidden,true);
assert.equal(e.buttons.output,undefined);
e.load(afterClear);
// Draw-through, guide dragging, undo and cleanup remain available.
e.setTool('draw');draw(.1,.1,.3,.2);draw(.2,.15,.3,.2);assert.equal(e.state.boxes.length,2);dispatch(e.guides.rulers.y,'pointerdown',150,55);dispatch(e.viewport,'pointerup',...at(.5,.4));assert.equal(e.state.guides.length,2);e.setTool('select');e.select(e.state.boxes[0].id);const transform=e.stage.style.transform;e.focusText();assert.equal(e.stage.style.transform,transform);
// Attached images set the canvas size. Loading a replacement must beat a stale response.
const OriginalImage=globalThis.Image,probes=[];
globalThis.Image=class{
    constructor(){probes.push(this);}
    finish(w,h){this.naturalWidth=w;this.naturalHeight=h;this.onload?.();}
};
const oldLoad=e.setBackground('old.png'),newLoad=e.setBackground('new.png');
probes[1].finish(93,57);
assert.equal(await newLoad,true);
probes[0].finish(1200,800);
assert.equal(await oldLoad,false);
assert.deepEqual([e.width,e.height],[93,57]);
assert.deepEqual([e.stage.style.width,e.stage.style.height],['93px','57px']);
assert(e.background.src.endsWith('new.png'));
assert.equal(e.state.boxes.length,2);

// A display override has its own loading lifecycle and leaves the reference size in use.
const override=e.setBackground('sampling.png',{override:true});
probes[2].finish(512,512);
assert.equal(await override,true);
assert(e.background.src.endsWith('sampling.png'));
assert.deepEqual([e.width,e.height],[93,57]);
const next=e.setBackground('next.png');
probes[3].finish(87,48);
assert.equal(await next,true);
assert(e.background.src.endsWith('sampling.png'));
assert.deepEqual([e.width,e.height],[87,48]);
await e.setBackground(null,{override:true});
assert(e.background.src.endsWith('next.png'));

// Disconnecting restores the manual size and invalidates any reference load in flight.
const pending=e.setBackground('pending.png');
await e.setBackground(null);
probes[4].finish(200,100);
assert.equal(await pending,false);
assert.deepEqual([e.width,e.height],[1000,500]);
assert(e.background.hidden);
assert.equal(e.state.boxes.length,2);
globalThis.Image=OriginalImage;
e.destroy();
await window.happyDOM.close();
console.log('FontBox editor: geometry, history, guides, exact reference sizing, and background races passed.');

import {summarize,project,distance} from './geometry.mjs';
import {getWalls,gableInfills} from './walls.mjs';
import {wallPanelDefaults,wallPanelLayout} from './wall-panels.mjs';
import {getPanelProfile} from './panel-catalog.mjs';
import {setupPanelCatalog} from './panel-catalog-controls.mjs';

const plainName=(name="")=>name.replace(/\s*·\s*(?:membrane|painted deck)$/i,'');
const coveringName=type=>type==='membrane'?'Membrane':type==='deck'?'Deck':'Reference only';
const product=(s,kind)=>getPanelProfile(s.profileId,kind)?.name||s.panelType||(kind==='roof'?'Roof panel':'Wall siding');
function nameFor(s,kind){
 return s.reference?'Reference only':product(s,kind)+' · '+s.width+'″';
}

// Keep the two namespaces separate. A plan can contain a face and a wall with the same ID.
export function panelSurfaces(state){
 const panels=state.wallPanels||{},parts=state.building?.parts||[];
 const roof=state.faces.map((f,i)=>{
  const settings=f.panelSettings||{...state.settings,...state.materials};
  return {id:f.id,kind:'roof',label:plainName(f.name)||'Plane '+(i+1),target:f,
   settings,covering:f.covering,assigned:!!f.panelSettings,
   part:parts.findIndex(p=>p.roofFaceIds?.includes(f.id)),display:f.covering?coveringName(f.covering):nameFor(settings,'roof')};
 });
 const wall=[...getWalls(state),...gableInfills(state)].map((w,i)=>{
  const settings={...wallPanelDefaults,...panels,...w.panelSettings};
  const part=parts.findIndex((p,n)=>w.id.startsWith((p.id||'building-'+n)+':'));
  return {id:w.id,kind:'wall',label:w.name||'Wall '+(i+1),target:w,part,settings,assigned:!!w.panelSettings,
   covering:settings.reference?'reference':null,display:nameFor(settings,'wall')};
 });
 return {roof,wall};
}

function sectionName(s){
 const split=s.label.indexOf(' / ');
 return split>0?s.label.slice(0,split).toLowerCase():'';
}
function sharesEdge(a,b,origin){
 const same=(p,q)=>distance(project(p,origin),project(q,origin))<.025;
 return a.some((p,i)=>b.some((q,j)=>{
  const u=a[(i+1)%a.length],v=b[(j+1)%b.length];
  return (same(p,q)&&same(u,v))||(same(p,v)&&same(u,q));
 }));
}

// Use the imported section when available. Unassigned roof planes can also
// form a section via a shared edge. Never join surfaces just at a vertex.
export function detectPanelSection(state,items,first){
 const candidates=items.filter(s=>s.kind===first.kind&&s.part===first.part);
 const group=sectionName(first);
 if(first.kind==='wall'){
  if(group)return candidates.filter(s=>sectionName(s)===group&&!!s.covering===!!first.covering);
  return first.part>=0?candidates.filter(s=>!sectionName(s)&&!!s.covering===!!first.covering):[first];
 }
 if(group)return candidates.filter(s=>sectionName(s)===group);
 const linked=[first];
 for(const a of linked){
  for(const b of candidates){
   if(linked.includes(b)||sectionName(b))continue;
   if(!!a.target.independent!==!!b.target.independent)continue;
   if(sharesEdge(a.target.points,b.target.points,state.origin))linked.push(b);
  }
 }
 return linked;
}

export function setRoofMaterial(face,covering,settings){
 const prior=face.covering||face.baseCovering;
 delete face.baseCovering;
 delete face.panelSettings;
 delete face.covering;
 if(covering)face.covering=covering;
 if(settings){
  if(prior)face.baseCovering=prior;
  face.panelSettings={...settings};
 }
 if(prior&&face.name&&plainName(face.name)!==face.name)face.name=plainName(face.name);
}

// Calculate a candidate first. In particular, reject excessive strip counts
// before replacing existing wall overrides or adding an Undo entry.
export function applyPanelSelection(state,kind,ids,settings){
 const targets=new Set(ids);
 if(!targets.size)throw Error('Select a roof plane or wall first.');
 if(kind==='roof'){
  const faces=state.faces.map(f=>{
   if(!targets.delete(f.id)||(!settings&&!f.panelSettings))return f;
   const face={...f};
   setRoofMaterial(face,settings?null:f.baseCovering,settings);
   return face;
  });
  if(targets.size)throw Error('The roof changed. Select the planes again.');
  const layout=summarize(faces,state.origin,state.settings);
  if(settings&&layout.rows.some(r=>ids.includes(r.face.id)&&!r.panels.length))throw Error('No panels fit. Check the plane and coverage width.');
  return {faces,ui:{...state.ui,showPanels:true}};
 }
 if(kind!=='wall')throw Error('Choose a roof or wall.');
 const overrides=(state.wallPanels?.overrides||[]).filter(r=>!targets.has(r.wallId));
 if(settings)for(const wallId of targets){
  const entry={...settings,wallId};
  if(entry.profileId)delete entry.panelType;
  overrides.push(entry);
 }
 const wallPanels={...wallPanelDefaults,...state.wallPanels,show:true};
 if(overrides.length)wallPanels.overrides=overrides;
 else delete wallPanels.overrides;
 const layout=wallPanelLayout({...state,wallPanels});
 for(const row of layout.rows)targets.delete(row.id);
 if(targets.size)throw Error('The walls changed. Select the walls again.');
 return {wallPanels};
}

const sectionMarkup='<div class="sp-heading"><div><div class="eyebrow">PANEL SELECTION</div><h2>Change panels</h2></div><button type="button" id="spDone">Done</button></div>'+
 '<div class="sp-modes" role="group" aria-label="Selection mode">'+
 '<button type="button" data-pick="one" aria-pressed="true">Single</button>'+
 '<button type="button" data-pick="many" aria-pressed="false">Multiple</button>'+
 '<button type="button" data-pick="auto" aria-pressed="false">Auto section</button></div>'+
 '<p id="spHint"></p><label for="spSurface">Choose by name</label><select id="spSurface"></select>'+
 '<div id="spSelection" hidden><div class="sp-row"><strong id="spCount"></strong><button type="button" id="spClear">Clear</button></div><ul id="spList"></ul></div>'+
 '<p id="spNotice" hidden></p><p id="spStatus" role="status"></p>'+
 '<div id="spCatalog"></div>'+
 '<div id="spActions" hidden><button type="button" id="spApply" class="primary full">Apply panels</button>'+
 '<div class="sp-row"><button type="button" id="spReset">Use default</button><button type="button" id="spDiscard" hidden>Discard edits</button></div></div>';

export function setupSectionPanels({getState,getViewer,getView,enter,checkpoint,render,toast}){
 const el=id=>document.getElementById(id);
 const aside=document.querySelector('aside.right');
 // Clone the original, empty controls once, before the two global editors initialize.
 const templates={};
 for(const [kind,id] of [['roof','panelSettings'],['wall','wallPanelSettings']]){
  const template=el(id).querySelector('.panel-editor').cloneNode(true);
  template.querySelector('input[type=checkbox]')?.closest('label')?.remove();
  template.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  template.querySelectorAll('datalist').forEach(node=>node.remove());
  template.querySelector('.catalog-apply').hidden=true;
  templates[kind]=template;
 }
 const toggle=document.createElement('button');
 toggle.id='changePanels';toggle.type='button';toggle.hidden=true;
 toggle.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 19V5h18v14H3Zm6 0V5m6 14V5"/></svg>Change panels';
 toggle.setAttribute('aria-controls','surfaceEditor');
 toggle.setAttribute('aria-pressed','false');
 document.querySelector('.map-top .segmented').before(toggle);
 const box=document.createElement('section');
 box.id='surfaceEditor';box.hidden=true;box.innerHTML=sectionMarkup;
 aside.prepend(box);
 const choose=el('spSurface'),status=el('spStatus'),catalog=el('spCatalog'),apply=el('spApply');
 const narrow=()=>matchMedia('(max-width:880px)').matches;
 let current=null,kind='roof',active=false,mode='one',picked=[],choices=[],pending=null,dirty=false;
 function showStatus(message='',error=false){
  status.classList.toggle('sp-error',error);
  status.textContent=message;
  if(error)status.scrollIntoView({block:'nearest'});
 }
 function syncViewer(){
  const v=getViewer();
  if(v?.setPanelPicker&&(active||box.dataset.picking)){
   v.setPanelPicker(active&&getView()==='three',pick,{kind,ids:picked.map(r=>r.id)});
   if(active)box.dataset.picking='1';else delete box.dataset.picking;
  }
  if(active)el('threeHint').textContent='Click a roof plane or wall · drag to orbit';
 }
 function provideChoices(){
  const all=panelSurfaces(current);
  let wallRows;
  for(const item of all.wall){
   item.getCuts=()=>{
    wallRows??=new Map(wallPanelLayout(current).rows.map(row=>[row.id,row.panels]));
    return wallRows.get(item.id)||[];
   };
  }
  choices=[];
  choose.replaceChildren(new Option('Select a roof plane or wall',''));
  for(const section of ['roof','wall']){
   const group=document.createElement('optgroup');
   group.label=section==='wall'?'Walls':'Roof planes';
   for(const row of all[section]){
    group.append(new Option(row.label+' — '+row.display,String(choices.length)));
    choices.push(row);
   }
   if(group.children.length)choose.append(group);
  }
 }
 function refresh(){
  const state=getState();
  const visible=getView()!=='map'&&!!(state.faces.length||state.walls?.length||state.building?.parts?.length);
  if(active&&(!visible||current!==state)){close(false);}
  toggle.hidden=!visible;
  if(active)syncViewer();
 }
 function displayHint(){
  el('spHint').textContent=mode==='auto'?'Pick a surface to find its section. Review the highlighted faces before applying.':
   mode==='many'?'Pick several roof planes or several walls. Pick again to remove one.':'Click a roof plane or wall, or select it by name below.';
  for(const button of box.querySelectorAll('[data-pick]'))button.setAttribute('aria-pressed',String(button.dataset.pick===mode));
 }
 function unchanged(){
  if(!dirty)return true;
  showStatus('Apply or discard these edits before changing the selection.',true);
  return false;
 }
 function draw(){
  showStatus();
  dirty=false;pending=null;
  const count=picked.length,first=picked[0];
  catalog.replaceChildren();
  el('spList').replaceChildren();
  el('spNotice').hidden=true;
  el('spActions').hidden=el('spSelection').hidden=!count;
  el('spDiscard').hidden=true;
  choose.value=count===1&&mode!=='many'?String(choices.indexOf(first)):'';
  displayHint();
  if(!count)return;
  const unit=kind==='wall'?'wall':'plane';
  el('spCount').textContent=count+' '+unit+(count>1?'s':'')+' selected';
  for(const item of picked){
   const li=document.createElement('li'),name=document.createElement('strong'),description=document.createElement('small');
   name.textContent=item.label;description.textContent=item.display;
   li.append(name,description);
   if(!item.covering){
    const cuts=kind==='wall'?item.getCuts():summarize([item.target],current.origin,current.settings).rows[0].panels;
    const over=cuts.filter(c=>c.oversize).length;
    const note=document.createElement('small');
    note.textContent=cuts.length+' panel'+(cuts.length===1?'':'s')+(over?' · '+over+' over '+item.settings.maxLength+' ft limit':'');
    if(over)note.className='sp-length';
    li.append(note);
   }
   el('spList').append(li);
  }
  const excluded=picked.filter(v=>v.covering).length;
  if(excluded||count>1){
   el('spNotice').hidden=false;
   el('spNotice').textContent=(excluded?'Includes '+excluded+(kind==='roof'?' non-metal roof':' reference wall')+(excluded===1?'':'s')+'. Applying panels adds metal to the takeoff. ':'')+
    (count>1?'One profile and finish will apply to the whole selection.':'');
  }
  const base=first.covering?(kind==='roof'?{...current.settings,...current.materials}:{...wallPanelDefaults,...current.wallPanels}):first.settings;
  const initial={...base,panelType:product(base,kind),gauge:base.gauge||(kind==='roof'?'Unspecified':''),colorName:base.colorName||'Custom color'};
  const asSpec=s=>({profileId:s.profileId,panelType:s.panelType,gauge:s.gauge,width:s.width,maxLength:s.maxLength,
    allowance:s.allowance,color:s.color,colorName:s.colorName,panStyle:s.panStyle});
  pending=asSpec(initial);
  const copy=templates[kind].cloneNode(true);
  catalog.append(copy);
  apply.disabled=false;
  apply.textContent='Apply to '+count+' '+unit+(count===1?'':'s');
  el('spReset').hidden=!picked.some(s=>s.assigned);
  el('spReset').textContent=picked.some(s=>s.target.baseCovering)?'Restore covering':'Use '+kind+' default';
  const handle=setupPanelCatalog({host:catalog,surface:kind,getCurrent:()=>initial,
   onApply(value){
    pending=asSpec({...value,profileId:value.profile?.id});
    dirty=true;el('spDiscard').hidden=false;apply.disabled=false;
    showStatus();
   },onInvalid(message){pending=null;dirty=true;apply.disabled=true;el('spDiscard').hidden=false;showStatus(message,true);},
   onView:()=>commit(false)});
  const check=()=>{apply.disabled=!pending||copy.querySelector('.catalog-apply').disabled;};
  copy.querySelector('.catalog-profile').addEventListener('change',check);
  copy.querySelector('.catalog-reference-only button').onclick=()=>{handle.sync();pending=asSpec(initial);dirty=false;el('spDiscard').hidden=true;check();};
  check();
 }
 function pick(side,id){
  if(!active||current!==getState()||!unchanged())return;
  const item=choices.find(row=>row.kind===side&&id===row.id);
  if(!item)return;
  if(mode==='many'&&picked.length&&side!==kind){
   showStatus('Choose only roofs or only walls together. Clear this selection to switch.',true);return;
  }
  kind=side;
  if(mode==='auto')picked=detectPanelSection(current,choices,item);
  else if(mode==='many')picked=picked.includes(item)?picked.filter(row=>row!==item):[...picked,item];
  else picked=[item];
  draw();render();
  aside.scrollTop=0;
  if(narrow()&&mode!=='many'&&picked.length)box.scrollIntoView({block:'start'});
 }
 function commit(reset){
  if(!active||!picked.length||current!==getState()||(!reset&&(!pending||apply.disabled)))return;
  const ids=picked.map(i=>i.id);
  let patch;
  try{patch=applyPanelSelection(current,kind,ids,reset?null:pending);}
  catch(e){showStatus(e.message,true);return;}
  checkpoint();
  Object.assign(current,patch);
  if(kind==='roof')el('showPanels').checked=true;
  provideChoices();
  picked=ids.map(id=>choices.find(row=>row.kind===kind&&row.id===id)).filter(Boolean);
  draw();render();
  const message=(reset?'Reset ':'Updated ')+ids.length+(kind==='roof'?' roof plane':' wall')+(ids.length===1?'':'s')+'.';
  showStatus(message+' Select another surface or choose Done.');
  aside.scrollTop=0;
  if(narrow())toggle.scrollIntoView({block:'center'});
 }
 function open(){
  if(active)return;
  enter();
  current=getState();provideChoices();
  if(!choices.length){current=null;toast('Add a roof or wall first.');return;}
  active=true;mode='one';picked=[];
  box.hidden=false;aside.classList.add('editing-surfaces');
  toggle.setAttribute('aria-pressed','true');draw();render();
  aside.scrollTop=0;
  if(narrow())toggle.scrollIntoView({block:'center'});
  else choose.focus({preventScroll:true});
 }
 function close(redraw=true){
  if(!active)return;
  active=false;current=null;picked=[];choices=[];pending=null;dirty=false;
  toggle.setAttribute('aria-pressed','false');
  box.hidden=true;catalog.replaceChildren();aside.classList.remove('editing-surfaces');
  syncViewer();
  if(redraw)render();
 }
 function finish(){
  if(!unchanged())return;
  close();toggle.focus({preventScroll:true});
 }
 toggle.onclick=()=>active?finish():open();
 el('spDone').onclick=finish;
 el('spApply').onclick=()=>commit(false);
 el('spReset').onclick=()=>commit(true);
 el('spDiscard').onclick=draw;
 el('spClear').onclick=()=>{if(unchanged()){picked=[];draw();render();}};
 choose.onchange=()=>{
  const row=choices[Number(choose.value)];
  if(choose.value!==''&&row)pick(row.kind,row.id);
  choose.value=picked.length===1&&mode!=='many'?String(choices.indexOf(picked[0])):'';
 };
 for(const button of box.querySelectorAll('[data-pick]'))button.onclick=()=>{
  if(!unchanged())return;
  mode=button.dataset.pick;
  if(mode==='many')choose.value='';
  if(mode!=='many'&&picked.length)pick(kind,picked[0].id);
  else displayHint();
 };
 document.addEventListener('keydown',e=>{
  if(!active||e.key!=='Escape'||document.querySelector('dialog[open]'))return;
  e.stopImmediatePropagation();if(dirty)draw();else finish();
 },true);
 return {open,close,pick,refresh,syncViewer,unchanged,get active(){return active;},
  isSelected(side,id){return active&&kind===side&&picked.some(s=>s.id===id);}};
}

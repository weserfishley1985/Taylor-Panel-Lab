import {validateOpening,wallPoint} from './walls.mjs';

// Display geometry only. A box is [left,right,bottom,left head,right head]
// in feet from the sill. Follow the sloping head as each frame is inset.
const corners=([l,r,b,h,k])=>[[l,b],[r,b],[r,k],[l,h]];
function inset([l,r,b,h,k],width){
 const slope=(k-h)*width/(r-l);
 return [l+width,r-width,b+width,h+slope-width,k-slope-width];
}
function grid([l,r,b,h,k],cols,rows,draw,topFraction){
 const dx=(r-l)/cols,height=Math.min(h,k)-b;
 const dy=topFraction?height*(1-topFraction)/(rows-1):height/rows;
 for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
  const top=x=>i===rows-1?h+(k-h)*x/cols:b+(i+1)*dy;
  draw([l+j*dx,l+(j+1)*dx,b+i*dy,top(j),top(j+1)],j,i);
 }
}

// Drawing references belong to the opening ID, even when the wall list is
// reordered. Don't transfer a detail between two openings with the same ID.
export function openingDetails(state){
 const result=new Map(),seen=new Set();
 for(const part of state.building?.parts||[]){
  for(const {id,detail} of part.planSource?.openings||[]){
   if(!id||typeof detail!=='string')continue;
   result.set(id,result.has(id)?'':detail);
  }
 }
 for(const {id} of state.wallOpenings||[]){
  if(seen.has(id))result.delete(id);
  seen.add(id);
 }
 return result;
}

// Only apply an explicit schedule description to a compatible opening kind.
// Keep the generic view for hand-drawn openings, including wide solid doors.
function appearance(kind,description){
 // A reader decision takes precedence over any free-form evidence that
 // follows it. In particular, never draw a rejected candidate from a note.
 const style=/(?:^| · )Style · ([^·]*)/.exec(description);
 const label=(style?style[1]:description).trim().toLowerCase().replace(/[-‐‑–—_]+/g,' ').replace(/\s+/g,' ');
 if(!label||/\b(?:without|unconfirmed|not a|no glass|no glazing)\b/.test(label))return;
 const count=Number(label.match(/\b([1-9]|1[0-2])\s*(?:panel|lite)s?\b/)?.[1]);
 if(style){
  if(label==='review'||(kind==='Window'&&/\bdoor\b/.test(label))||
     (kind==='Door'&&/\bwindow\b/.test(label)))return;
  if(kind==='Window'){
   const layout=/^(?:glazing|sidelight|transom) ([1-9]|1[0-2])[x×]([1-6])(?: top ([1-9]\d?)%)?$/.exec(label);
   if(layout)return {type:'glass',cols:+layout[1],rows:+layout[2],top:layout[2]!=='1'&&layout[3]?+layout[3]/100:0};
   if(/^(?:glazing|sidelight|transom) \d/.test(label))return;
   if(/^(?:casement|awning) window$/.test(label))return {type:'glass',cols:1,rows:1,sash:label};
  }
  if(kind==='Door'){
   const paired=label.startsWith('paired ');
   if(/^(?:paired )?(?:solid|vision lite) door$/.test(label))
    return {type:'solid',paired,vision:label.includes('vision')};
   if(/^(?:paired )?glazed door(?: with midrail)?$/.test(label))
    return {type:'glass',cols:paired?2:1,rows:label.endsWith('midrail')?2:1,entry:true};
   if(label==='paired french door')return {type:'glass',cols:2,rows:1,french:true,paired};
  }
  if(kind==='Garage door'&&/^(?:sectional overhead|roll up) door$/.test(label))
   return {type:'horizontal',roll:label==='roll up door'};
 }
 if(kind==='Door'||kind==='Window'){
  if(kind==='Door'&&/\b(?:solid|flush)\b/.test(label))return {type:/\bpivot\b/.test(label)?'pivot':'solid'};
  const glazed=kind==='Window'||/\b(?:glazed|glass|patio|slider)\b/.test(label);
  if(glazed&&/\b(?:slider|sliding|bi ?fold(?:ing)?)\b/.test(label)&&
     !/\b(?:barn|pocket|rolling|steel shutter|garage)\b/.test(label)){
   return {type:'glass',cols:count||2,rows:1,slider:kind==='Door'};
  }
  if(kind==='Door'&&/\bfrench\b/.test(label))return {type:'glass',cols:count||1,rows:1,french:true};
  if(kind==='Window'){
   if(/\b(?:single|double) ?hung\b/.test(label))return {type:'glass',cols:1,rows:2};
   if(/\b(?:fixed|transom|clerestory|picture window)\b/.test(label))return {type:'glass',cols:count||1,rows:1};
  }
 }
 if(kind==='Garage door'&&/\bgarage\b/.test(label))return {type:'sectional'};
}

export const glassColors={sill:'#17364a',head:'#4a758c'};

export function openingFills(wall,opening,outward=1,description=''){
 // An edited roof may now cut through an opening. Leave its review outline
 // visible instead of adding a fictitious surface above the roof.
 try{validateOpening(wall,opening);}catch{return [];}
 const {width:w,height:h,endHeight:k=h,offset,sill,kind}=opening;
 const low=Math.min(h,k),facets=[];
 const nx=outward*(wall.b.y-wall.a.y)/wall.widthFeet;
 const nz=outward*(wall.b.x-wall.a.x)/wall.widthFeet;
 // Depth is in feet along the exterior normal. The perimeter meets the
 // wall exactly. Returns step back into the opening, keeping the glass inset.
 function point([x,y],depth){
  const p=wallPoint(wall,offset+x,sill+y);
  return {x:p.x+nx*depth,y:p.y,z:p.z+nz*depth};
 }
 function face(color,points){facets.push({color,points});}
 function plate(q,depth,color){face(color,corners(q).map(p=>point(p,depth)));}
 function border(q,size,front,back,light,dark=light,inner=inset(q,size)){
  const a=corners(q).map(p=>point(p,front)),b=corners(inner).map(p=>point(p,back));
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   face(i===0||i===3?light:dark,[a[i],a[j],b[j],b[i]]);
  }
  return inner;
 }
 // Cedar tongue-and-groove spandrels fill the aperture itself. Carry the
 // same straight or sloped head across each board, without window trim.
 if(kind==='Infill'){
  const boards=Math.min(128,Math.max(1,Math.round(w*12/5.5)));
  const tones=['#bd7644','#c5814c','#b97040','#ca8852','#c17c47'];
  const joint=Math.min(.012,w/boards*.06);
  const head=x=>h+(k-h)*x/w;
  for(let i=0;i<boards;i++){
   const start=w*i/boards,end=w*(i+1)/boards;
   const right=i===boards-1?end:end-joint;
   plate([start,right,0,head(start),head(right)],0,tones[i%tones.length]);
   if(right<end)plate([right,end,0,head(right),head(end)],0,'#75462d');
  }
  return facets;
 }
 const trim=Math.min(.18,w*.06,low*.06),recess=-trim*.65;
 const rim=border([0,w,0,h,k],trim*.76,0,0,'#dae6df');
 const inner=border(rim,trim*.24,0,recess,'#88a2a8','#385765');
 const spec=appearance(kind,description);
 // Draw the pull on the face of the stile, inside the opening perimeter.
 function pull(x,width,length,color){
  const y=inner[2]+Math.min(3.3,(low-2*trim)*.46);
  const rect=[x-width/2,x+width/2,y-length/2,y+length/2,y+length/2];
  const core=border(rect,width*.2,recess,recess+trim*.42,'#a4b0af','#294550');
  plate(core,recess+trim*.42,color);
 }
 function knob(x,stile){
  const y=inner[2]+Math.min(3,(low-2*trim)*.47);
  const radius=stile*.32;
  const circle=(i,r,d)=>point([x+r*Math.cos(i*Math.PI/6),y+r*Math.sin(i*Math.PI/6)],d);
  const pole=point([x,y],recess+radius*1.65);
  for(let i=0;i<12;i++){
   const a=circle(i,radius,recess+radius),b=circle(i+1,radius,recess+radius);
   face('#916a3b',[circle(i,radius,recess),circle(i+1,radius,recess),b,a]);
   face(i<6?'#ffe6a8':'#d4a55e',[a,b,pole]);
  }
 }
 function glaze(pane,depth){
  facets.push({color:glassColors.sill,glass:true,points:corners(pane).map(p=>point(p,depth))});
 }
 if(spec?.type==='glass'){
  const {cols,rows,slider,french,entry,top}=spec;
  const height=low-2*trim,short=top?height*Math.min(top,(1-top)/(rows-1)):height/rows;
  const bar=Math.min(french ? .26 : entry ? .18 : slider ? .14 : spec.sash ? .12 : .065,(inner[1]-inner[0])/(cols*6),short/6);
  grid(inner,cols,rows,(cell,col,row)=>{
   const sash=border(cell,bar,recess,recess,'#e2eceb');
   const pane=border(sash,bar*.45,recess,recess-bar*.42,'#86a4af','#365463');
   glaze(pane,recess-bar*.42);
   if(slider&&col===cols-1)pull(cell[1]-bar/2,bar*.66,Math.min(.68,low*.18),'#172f3c');
   const latch=col===0?cell[1]-bar/2:cell[0]+bar/2;
   if(french&&spec.paired)knob(latch,bar);
   else if(french&&col===0)knob(cell[0]+bar/2,bar);
   if((entry&&!row)||spec.sash==='casement window')pull(latch,bar*.62,Math.min(entry?1.4:.4,low*.18),'#172f3c');
   if(spec.sash==='awning window'){
    const x=(cell[0]+cell[1])/2,y=cell[2]+bar*.7;
    plate([x-bar,x+bar,cell[2]+bar*.3,y,y],recess+bar*.15,'#172f3c');
   }
  },top);
 }else if(spec?.type==='pivot'||spec?.type==='solid'){
  const stile=Math.min(.28,w*.12,low*.08);
  if(spec.type==='pivot'){
   // Vertical grain for the solid pivot leaf, with a slim pull.
   const shades=['#a96941','#b2784c','#ae7044','#b77b4b','#ad7044'];
   const strips=Math.min(72,Math.ceil(w*6));
   grid(inner,strips,1,(cell,i)=>plate(cell,recess,shades[i%shades.length]));
   pull(inner[0]+stile*.75,stile*.44,Math.min(2.6,low*.48),'#203443');
  }else if(spec.vision||spec.paired){
   grid(inner,spec.paired?2:1,1,(leaf,i)=>{
    const edge=Math.min(stile,(leaf[1]-leaf[0])*.12);
    const panel=border(leaf,edge,recess,recess,'#2f5661');
    if(spec.vision){
     // Form a real opening in the leaf so even the SVG painter sees the lite.
     const [l,r,b,h,k]=panel,span=r-l,rise=Math.min(h,k)-b;
     const x=i?l+span*.26:r-span*.26,y=b+rise*.9;
     const lite=[x-span*.11,x+span*.11,b+rise*.5,y,y];
     border(panel,0,recess,recess,'#315863','#315863',lite);
     glaze(border(lite,edge*.25,recess,recess-trim*.28,'#86a4af','#365463'),recess-trim*.28);
    }else plate(panel,recess,'#315863');
    knob(i?leaf[0]+edge/2:leaf[1]-edge/2,edge);
   });
  }else{
   const panel=border(inner,stile,recess,recess,'#2f5661');
   const center=border(panel,stile*.19,recess,recess-trim*.28,'#6b8d94','#13303c');
   plate(center,recess-trim*.28,'#315863');
   knob(inner[1]-stile/2,stile);
  }
 }else if(kind==='Window'){
  const cols=Math.min(4,Math.max(1,Math.round(w/2.4))),rows=low>=3?2:1;
  const bar=Math.min(.055,trim*.34);
  grid(inner,cols,rows,cell=>{
   const sash=border(cell,bar,recess,recess,'#cde1e4');
   const pane=border(sash,bar*.5,recess,recess-bar,'#789ba4','#365563');
   const [l,r,b,hl,hr]=pane;
   const left=t=>[l,b+(hl-b)*t],right=t=>[r,b+(hr-b)*t];
   // Opaque sky reflections keep the opposite wall from showing through.
   function band(a,c,color){
    face(color,[left(a),right(a===0?0:a+.16),right(c===1?1:c+.16),left(c)]
     .map(p=>point(p,recess-bar)));
   }
   band(0,.35,'#39637b');band(.35,.43,'#9bc7d8');band(.43,1,'#699ab6');
  });
 }else if(spec?.type==='horizontal'){
  // Depict the documented seam direction. Course spacing is illustrative.
  const rows=Math.min(spec.roll?48:16,Math.max(2,Math.round(low/(spec.roll ? .36 : 2))));
  const lip=Math.min(spec.roll ? .025 : .045,trim*.3,low/(rows*5));
  grid(inner,1,rows,section=>{
   const rail=border(section,lip,recess,recess+lip,'#334e58','#c6d4d6');
   plate(rail,recess+lip,'#819aa1');
  });
 }else if(kind==='Garage door'){
  // Tall scheduled sectional doors use deeper courses in the elevation view.
  const course=spec?.type==='sectional'&&low>=10 ? 2.4 : 1.8;
  const rows=Math.min(8,Math.max(2,Math.round(low/course)));
  const cols=Math.min(6,Math.max(2,Math.round(w/3.2)));
  const lip=Math.min(.045,trim*.3);
  grid(inner,1,rows,section=>{
   const rail=border(section,lip,recess,recess+lip,'#334e58','#c6d4d6');
   grid(rail,cols,1,panel=>{
    const edge=border(panel,lip*2,recess+lip,recess+lip,'#97adb2');
    const center=border(edge,lip,recess+lip,recess,'#d3dfe0','#536e78');
    plate(center,recess,'#819aa1');
   });
  });
 }else{
  const stile=Math.min(.34,w*.13,low*.08);
  const panels=border(inner,stile,recess,recess,'#164855');
  grid(panels,1,2,q=>{
   const edge=border(q,stile*.25,recess,recess,'#164855');
   const center=border(edge,stile*.22,recess,recess-trim*.28,'#42717a','#092e3a');
   plate(center,recess-trim*.28,'#113d49');
  });
  knob(inner[1]-stile/2,stile);
 }
 return facets;
}

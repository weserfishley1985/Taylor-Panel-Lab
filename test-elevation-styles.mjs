import assert from 'node:assert/strict';
import {detectOpenings} from './dist/auto-openings.mjs';
import {openingFills} from './dist/opening-fills.mjs';
import {FT} from './dist/geometry.mjs';
// Entirely synthetic. Each view has its own plotted scale and PDF origin.
const values={width:42,depth:28,wallHeight:11,pitch:6,roofType:'gable',ridge:'EW',frontSide:'North'};
const label=(text,x,y,w=36)=>({text,x,y,height:8,right:x+w,axis:'x'});
function view(number,title,width,den,x,y,draw){
  const scale=72/den,mid=x+width*scale/2;
  const lines=[label(title,mid-40,y+24,80),label('1/'+den+'″ = 1′-0″',mid-28,y+36,56)];
  const paths=[],pt=(a,b)=>({x:x+a*scale,y:y-b*scale});
  const line=(a,b,c,d)=>paths.push([pt(a,b),pt(c,d)]);
  const box=(x,b,w,h,end=h,style)=>{
    const path=[pt(x,b),pt(x,b+h),pt(x+w,b+end),pt(x+w,b),pt(x,b)];
    if(style==='separate')for(let i=1;i<path.length;i++)paths.push([path[i-1],path[i]]);
    else paths.push(style==='open'?path.slice(0,4):path);
  };
  const frame=(x,b,w,h,end=h,style)=>{
    box(x,b,w,h,end,style);
    box(x+.25,b+.25,w-.5,h-.5,end-.5,style);
  };
  line(0,0,width,0);
  line(0,0,0,11);
  line(width,11,width,0);
  draw({frame,box,line});
  return {number,lines,paths};
}

const read=async(pages,v=values)=>(await detectOpenings({pages,paths:n=>pages.find(p=>p.number===n).paths},v)).openings;
const style=o=>o.source.split(' · ')[1];
function schedule(kind,entries){
 const lines=[label(kind+' SCHEDULE',60,50),label('WIDTH',40,68),label('HEIGHT',88,68)];
 entries.forEach(([id,w,h,count,desc],i)=>{
  const y=86+i*18;
  for(const [value,x] of [[id,13],[w+'′',40],[h+'′',88],[String(count),142],[desc,170]])lines.push(label(value,x,y,13));
 });
 return {number:1,lines};
}
const doors=desc=>schedule('DOOR',[['A8',12,8,1,desc]]);
const leaves=(n,pane=true)=>view(6,'Rear elevation',42,8,50,310,({frame,box})=>{
 const w=12/n;
 for(let i=0;i<n;i++){
  const x=5+i*w;
  frame(x,0,w,8);
  if(pane)box(x+.35,.35,w-.7,7.3);
 }
});
for(const n of [2,3,4]){
 const title=n+'-PANEL SLIDING DOOR';
 const [o]=await read([leaves(n),doors(title)]);
 assert.equal(style(o),n+'-panel glass sliding door');
 assert.match(o.source,/Glazing inferred/);
 const wall={a:{x:0,y:0},b:{x:42*FT,y:0},widthFeet:42,height:11};
 assert.equal(openingFills(wall,o,1,o.source).filter(f=>f.glass).length,n);
 const blocked=await read([leaves(n,false),doors(title)]);
 assert.equal(style(blocked[0]),'Review');
 assert.deepEqual({...blocked[0],source:''},{...o,source:''});
}
for(const note of ['4-PANEL SLIDING DOOR','3-PANEL SOLID SLIDING DOOR','3-PANEL BARN SLIDING DOOR','3-PANEL SLIDING DOOR NO GLASS']){
 assert.equal(style((await read([leaves(3),doors(note)]))[0]),'Review');
}
const windows=n=>schedule('WINDOW',[['L',3,4,n,'SINGLE HUNG'],['T',3,4,1,'FIXED WINDOW']]);
const elevation=strokes=>view(2,'Front elevation',42,4,70,440,({frame,line})=>{
 frame(2,2,3,4);frame(2,6,3,4);
 for(const pos of strokes)line(2.25,pos,4.75,pos);
});
const rails=elevation([3.96,4.04]);
assert.deepEqual((await read([windows(1),rails])).map(style),['Single-hung window','Fixed window']);
for(const test of [[windows(2),rails],[windows(1),elevation([4])],[windows(1),elevation([])],[windows(1),elevation([3.96,4.04,8])]]){
 assert.deepEqual((await read(test)).map(style),['Review','Review']);
}
const plan={number:4,lines:[label('FLOOR PLAN',410,790),label('1/4″ = 1′-0″',448,810),
 label('42′',460,162),label('42′',460,750),
 ...[48,900].map(x=>({...label('28′',x,470),axis:'y'})),
 label('X7',191,705,16),label('Y3',371,705,16)]};
const entry=schedule('DOOR',[['X7',3,8,1,'FRENCH DOOR'],['Y3',3,8,1,'SOLID DOOR']]);
const front=view(7,'FRONT ELEVATION',42,8,60,380,({frame})=>{frame(4,0,3,8);frame(14,0,3,8)});
const marked=await read([entry,front,plan]);
assert.deepEqual(marked.map(style),['French door','Solid door']);
assert.match(marked[0].source,/Floor mark X7/);
assert.deepEqual((await read([entry,front])).map(style),['Review','Review']);
assert.deepEqual((await read([entry,front,{...plan,lines:[...plan.lines,label('Y3',191,710,16)]}])).map(style),['Review','Solid door']);
assert.deepEqual((await read([entry,front,plan,{...plan,number:8}])).map(style),['Review','Review']);
const sloped=view(9,'EAST ELEVATION',28,8,50,390,({frame})=>frame(2,9,4,2,4));
const shed={...values,roofType:'shed',downslope:'South'};
assert.equal(style((await read([sloped],shed))[0]),'Clerestory window');
assert.equal(style((await read([sloped],{...shed,pitch:5}))[0]),'Review');
console.log('PASS measured sliding assemblies, paired meeting rails, schedule checks, floor keys and tapered glazing');

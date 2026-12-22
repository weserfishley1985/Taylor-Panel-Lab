import assert from 'node:assert/strict';
import {confirmedRoughWidth,pairedFrame,usePairedFrame} from './dist/opening-conflicts.mjs';
import {typeDrawings} from './dist/type-drawings.mjs';

// A different plan scale, wall station and opening size. A nearby callout
// for a second opening must not settle an unrelated disagreement.
const cell=(text,x,y,axis='x')=>({text,x,right:x+20,y,axis,height:9});
const mark={side:'North',at:10,edge:0,registration:{x:50,y:200,scale:12},
 plan:{lines:[cell('5′-0″',160,102),cell('R.O.',160,112),cell('7′-6″',256,102),cell('R.O.',256,112)]}};
const vertical=[140,200].map(x=>({x,t:96,b:194}));
const ink={vertical,horizontal:[{l:134,r:206,y:104}]};
const confirm=(m=mark,i=ink)=>confirmedRoughWidth(m,10,5,i);
assert.ok(confirm());
assert.ok(!confirm({...mark,at:10.5}));
assert.ok(!confirm(mark,{...ink,vertical:vertical.slice(1)}));
assert.ok(!confirm(mark,{...ink,horizontal:[]}));
assert.ok(!confirm(mark,{...ink,vertical:vertical.map(v=>({...v,b:165}))}));
assert.ok(!confirm({...mark,plan:{lines:[mark.plan.lines[0]]}}));
assert.ok(!confirm({...mark,plan:{lines:[...mark.plan.lines,cell('4′-0″',160,102)]}}));
assert.ok(!confirmedRoughWidth(mark,10,4,ink));
assert.ok(!confirmedRoughWidth(mark,10,5,null));
assert.ok(confirm({...mark,side:'South',registration:{...mark.registration,y:0}},
 {...ink,vertical:vertical.map(v=>({...v,t:3,b:110}))}));
assert.ok(confirm({...mark,side:'East',registration:{x:0,y:50,scale:12},
 plan:{lines:[cell('5′0″',101,180,'y'),cell('ROUGH OPENING',111,180,'y')]}},
 {vertical:[{x:103,t:134,b:206}],horizontal:[140,200].map(y=>({y,l:3,r:108}))}));

// Independently drawn six-foot door pair, eight feet high, half-inch
// drawing scale and 18-inch transom. Frame letters vary by plan.
const title={...cell('FRAME TYPES',100,488),height:24,right:228};
const scale=cell('1/2" = 1′-0″',112,511);
const lines=[title,scale,{...cell('Q7',100,443),height:15}];
const outline=[[100,400],[100,58],[328,58],[328,400],[322,400],[322,112],[106,112],[106,400],[100,400]]
 .map(([x,y])=>({x,y}));
const panes=[{l:106,r:211,t:64,b:106},{l:217,r:322,t:64,b:106}];
const rect=({l,r,t,b})=>[{x:l,y:b},{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}];
const paths=[outline,...panes.map(rect)];
const shape=pairedFrame(title,lines,panes,[outline]);
assert.deepEqual(shape,{doorWidth:72,doorHeight:96,width:76,height:18});
assert.equal(pairedFrame(title,[],panes,paths),undefined);
assert.equal(pairedFrame(title,[scale,scale],panes,paths),undefined);
assert.equal(pairedFrame(title,lines,panes,[outline,outline]),undefined);
assert.equal(pairedFrame(title,lines,[panes[0],{...panes[1],l:215}],paths),undefined);
assert.equal(pairedFrame(title,lines,panes,paths.slice(1)),undefined);
const detailPage={number:17,lines,width:650};
const get=async pages=>(await typeDrawings({pages,paths:()=>paths})).frames.get('Q7');
const design=await get([detailPage]);
assert.deepEqual(design,{mark:'Q7',sheet:17,count:2,detail:shape});
assert.equal(await get([detailPage,detailPage]),null);
const door={design,style:'Paired glazed door',pair:true,schedulePage:7,frameColumn:true,start:10,width:6,height:8};
const transom={start:10-2/12,count:1,width:76/12,height:1.5,lights:false};
assert.ok(usePairedFrame(door,transom));
for(const patch of [{design:null},{style:'Review'},{style:'Paired solid door'},{height:7},{width:5},{pair:false},
 {frameColumn:false},{schedulePage:undefined},{start:10.3},{design:{...design,count:3}}])
 assert.equal(usePairedFrame({...door,...patch},transom),false);
for(const patch of [{count:2},{count:0},{lights:true},{height:2},{width:6}])
 assert.equal(usePairedFrame(door,{...transom,...patch}),false);
console.log('PASS independent dimension witnesses, matched frame geometry and unresolved conflicts.');

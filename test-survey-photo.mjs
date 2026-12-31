import {photoRise,surveyDraft} from './dist/survey-review.mjs';
import assert from 'node:assert/strict';
function fixture(pitch){
 const width=320,height=180,data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const n=(y*width+x)*4;
  data.fill(y<20+Math.abs(x-160)*pitch/12?220:30,n,n+3);
  data[n+3]=255;
 }
 return {width,height,data};
}
for(const pitch of [3,4,5,7,10]){
 const fit=photoRise(fixture(pitch));
 assert.ok(fit&&Math.abs(fit.pitch-pitch)<=.5,JSON.stringify({pitch,fit}));
}
assert.equal(photoRise(fixture(0)),null);
assert.equal(photoRise({width:128,height:120,data:[]}),null);
assert.equal(surveyDraft({inside:true}),null);
assert.equal(surveyDraft({inside:false}),null);
console.log('PASS synthetic gable pitch, flat edge, invalid input and missing data');
import {FT,unproject,junctionReport} from './dist/geometry.mjs';
const origin={lat:0,lng:0};
const geo=([x,y])=>unproject({x:x*FT,y:-y*FT},origin);
function fixtureHit(points,z,light){
 const heightGrid={width:120,height:120,data:[]},photo={width:120,height:120,data:[]};
 for(let y=-60;y<60;y++)for(let x=-60;x<60;x++){
  heightGrid.data.push(z(x+.5,y+.5));
  photo.data.push(light(x+.5,y+.5),0,0,255);
 }
 return {inside:true,points:points.map(geo),evidence:{origin,span:120*FT,heightGrid,photo}};
}
const courtyard=[[-30,-30],[32,-30],[32,6],[6,6],[6,-6],[-10,-6],[-10,32],[-30,32]];
function wings(step){
 const hit=fixtureHit(courtyard,(x,y)=>10+Math.max(0,12-Math.abs(y+18))/3-(x>6?step:0),
 (x,y)=>x>=-30||(y>=10&&x>=-36)?115:20);
 hit.originalPoints=hit.points;hit.originalPick={inside:true};
 hit.points=hit.points.concat([[-30,10],[-36,10],[-36,32]].map(geo));
 return hit;
}
const stepped=surveyDraft(wings(2));
assert.equal(stepped?.faces.length,12);
assert.equal(stepped.pitch,4);
assert.equal(stepped.faces[0].eave-stepped.faces.at(-1).eave,2);
assert.equal(junctionReport(stepped.faces,origin).some(j=>j.status!=='aligned'),false);
assert.equal(surveyDraft(wings(0)),null);
const twinHit=fixtureHit([[-34,-17],[34,-17],[34,17],[-34,17]],
 (x,y)=>y>=-11&&y<=15||y>15&&y<23&&Math.abs(x)>8&&Math.abs(x)<26?14:0,()=>100);
const twin=surveyDraft(twinHit);
assert.equal(twin?.faces.length,6);
assert.equal(Math.max(...twin.footprint.map(p=>Math.abs(p.lat))),Math.abs(twinHit.points[0].lat));
console.log('PASS stepped and flat wings, preserved twin envelope');
assert.match(twin.note,/Pitch assumed/);
for(const pitch of [3,5,7]){
 const g=fixtureHit([[-34,-17],[34,-17],[34,17],[-34,17]],
  (x,y)=>Math.abs(x-12)<2&&Math.abs(y)<13?40:y>=-17&&y<=15?12+(17-Math.abs(y-.5))*pitch/12:
  y>15&&y<21&&Math.abs(x)>8&&Math.abs(x)<26?14:0,()=>100);
 const model=surveyDraft(g);
 assert.equal(model?.pitch,pitch);
 assert.match(model.note,/Lidar average/);
 assert.equal(surveyDraft(g,{pitch:6}).pitch,6);
}

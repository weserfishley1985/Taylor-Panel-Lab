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

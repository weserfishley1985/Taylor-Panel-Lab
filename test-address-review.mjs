import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
for(const path of ['dist/app.mjs','index.html','share/index.html']){
 const s=readFileSync(new URL(path,import.meta.url),'utf8');
 const rules=s.slice(s.indexOf('function canDraftAddress('),s.indexOf('async function autoOutline('));
 const key=s.match(/const addressKey=.*?;/)[0];
 const {canDraftAddress:can,hasRoofEvidence:evidence,streetAddressMatch:match,addressKey:normalize}=vm.runInNewContext(rules+key+';({canDraftAddress,hasRoofEvidence,streetAddressMatch,addressKey})');
 const blank={faces:[],walls:[],outlines:[]},hit={inside:true};
 assert(can(blank,hit,[]));
 assert(!can(blank,{inside:false},[]));
 assert(!can(blank,hit,[{}]));
 for(const k of ['faces','walls','outlines','building'])assert(!can({...blank,[k]:[{}]},hit,[]));
 for(const basis of ['lidar','imagery'])assert(evidence({basis}));
 for(const roof of [null,{basis:'assumed'},{basis:'lidar',singleRidge:true}])assert(!evidence(roof));
 assert(match({score:98,attributes:{Addr_type:'PointAddress'}}));
 assert(!match({score:88,attributes:{Addr_type:'PointAddress'}}));
 assert(!match({score:100,attributes:{Addr_type:'Locality'}}));
 assert.equal(normalize('25 Example Avenue N, Test, Oregon 97000'),normalize('25 example ave n Test OR 97000'));
 assert.notEqual(normalize('25 Example Ave N'),normalize('25 Example Ave S'));
 console.log('PASS address match, geometry protection, evidence and normalization',path);
}
const app=readFileSync(new URL('dist/app.mjs',import.meta.url),'utf8');
const lookup=app.slice(app.indexOf('function canDraftAddress('),app.indexOf('function outlineName('));
for(const scenario of ['lidar','imagery','assumed','nearby','busy','cancel','unavailable','ambiguous','failure','manual']){
 const calls=[],messages=[];
 const env={AbortController,state:{faces:scenario==='busy'?[{}]:[],outlines:[],walls:[]},tool:'auto',view:'map',rectangle:null,draft:[],outlineRequest:null,
  map:{getZoom:()=>19},$:()=>({checked:true,setAttribute(){},removeAttribute(){}}),
  pickFootprint(){},cancelOutline(){},autoStatus:t=>messages.push(t),footprintTip(){},
  findRoofOutline:async()=>{
   if(scenario==='cancel')env.outlineRequest.abort();
   if(scenario==='failure')throw Error('offline');
   if(['ambiguous','unavailable'].includes(scenario))return {reason:scenario};
   return {hit:{inside:scenario!=='nearby'}};
  },
  describeFootprint:()=>({draft:{basis:['imagery','assumed'].includes(scenario)?scenario:'lidar'}}),
  acceptRoofDraft:async()=>{env.state={};calls.push('3D')},showFootprint:()=>calls.push('review')};
 await vm.runInNewContext(lookup+';autoOutline({lat:1,wrap:()=>({lng:2})},'+(scenario!=='manual')+')',env);
 assert.deepEqual(calls,['lidar','imagery'].includes(scenario)?['3D']:['assumed','nearby','busy','manual'].includes(scenario)?['review']:[],scenario);
 if(['ambiguous','unavailable','failure'].includes(scenario))assert(messages.length);
 assert.equal(env.outlineRequest,null);
}
console.log('PASS simulated address lookup, confidence routing, manual review, cancellation and outages');

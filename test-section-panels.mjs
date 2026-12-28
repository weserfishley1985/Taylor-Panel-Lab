import {applyPanelSelection,detectPanelSection,panelSurfaces} from './dist/section-panels.mjs';
import assert from 'node:assert/strict';
import {FT,unproject,gableHouseTemplate,panelLayout,roofPanelSettings,summarize} from './dist/geometry.mjs';
import {PROJECT_VERSION,createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {roofTrimLayout} from './dist/roof-trim.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' differs from '+b);
const state=createProjectState();
const gable=gableHouseTemplate({widthFeet:24,depthFeet:20,pitch:6,eaveHeight:10});
const geo=p=>unproject(p,state.origin);
state.faces=gable.faces.map((f,i)=>({...f,id:'roof-'+i,points:f.points.map(geo),covering:'membrane'}));
state.building={parts:[{id:'section',name:'Example',wallHeight:10,footprint:gable.footprint.map(geo),
 roofFaceIds:state.faces.map(f=>f.id)}]};
state.wallFinishes=[{wallId:'section:0',material:'masonry',height:2}];
state.wallPanels={width:16,maxLength:35,profileId:'board-batten',show:true,allowance:0};
state.trim={...state.trim,ridgeCap:true,rake:true,eave:true};
Object.assign(state.settings,{profileId:'ms-200',width:18,panStyle:'flat'});
const report=s=>summarize(s.faces,s.origin,s.settings);
const old=snapshotProject(state);
old.version=16;
assert.equal(report(parseProject(old)).count,0);
assert.equal(readPortableModel(old).version,PROJECT_VERSION);
const custom={panelType:'Custom sheet',width:18,maxLength:60,allowance:1,
 color:'#395961',colorName:'Sea',gauge:'24 ga'};

// Changing just one reference plane must leave the other reference untouched.
const [left,right]=state.faces;
left.baseCovering=left.covering;
delete left.covering;
left.panelSettings={...custom,profileId:'easy-lock',panelType:'Easy-Lock™',width:12,
 panStyle:'striated',maxLength:11,allowance:2};
const one=report(state);
near(one.metalSurface,240*Math.sqrt(1.25));
near(one.surface,480*Math.sqrt(1.25));
assert.deepEqual(one.rows.map(r=>r.panels.length),[24,0]);
assert.equal(one.oversize,24);
near(one.orderArea,24*137/12);
assert.equal(parseProject(state).faces[1].covering,'membrane');
right.baseCovering=right.covering;
delete right.covering;
right.panelSettings={...custom};
state.wallPanels.overrides=[
 {wallId:'section:0',profileId:'smoothwall-1-5',panStyle:'flat',width:12,maxLength:7,allowance:1},
 {wallId:'section:2',...custom,width:15},
 {wallId:'section:3',reference:true}
];
function check(p){
 const [north,south]=p.faces;
 const r=report(p);
 assert.deepEqual(r.rows.map(row=>row.panels.length),[24,16]);
 assert.ok(r.rows[0].panels.every(strip=>strip.oversize&&strip.length===137/12));
 assert.ok(r.rows[1].panels.every(strip=>!strip.oversize&&strip.length===136/12));
 near(r.orderArea,24*(137+136)/12);
 near(r.metalSurface,r.surface);
 assert.equal(north.baseCovering,'membrane');
 assert.equal(r.rows[0].settings.profileId,'easy-lock');
 assert.equal(r.rows[1].settings.profileId,undefined);
 assert.equal(r.rows[1].settings.panStyle,undefined);
 assert.equal(r.rows[1].settings.panelType,custom.panelType);
 assert.deepEqual(panelLayout(south,p.origin,p.settings),r.rows[1].panels);
 const walls=wallPanelLayout(p);
 assert.deepEqual(walls.rows.map(row=>row.count),[24,15,20,0]);
 near(walls.rows[0].masonryArea,48);
 assert.ok(walls.rows[0].panels.every(strip=>strip.oversize&&strip.rawLengthInches===97));
 assert.equal(walls.rows[1].settings.profileId,'board-batten');
 assert.equal(walls.rows[2].settings.profileId,undefined);
 assert.equal(walls.rows[2].settings.panelType,custom.panelType);
 assert.equal(walls.rows[2].settings.allowance,1);
 const cap=roofTrimLayout(p).segments.find(s=>s.kind==='Ridge cap');
 assert.ok(cap);
 near(cap.length,24);
 // A 1 inch Easy-Lock rib and a custom flat sheet share one cap.
 near(cap.axis[0].z,15*FT+(.004+FT/12)*Math.sqrt(1.25));
}
check(state);
check(parseProject(JSON.stringify(snapshotProject(state))));
check(readPortableModel(JSON.stringify(portableModel(state))));
const moved=structuredClone(state);
Object.assign(moved.settings,{width:16,allowance:12,offsetInches:5,groupPanelLengths:false});
moved.wallPanels.offsetInches=5;
assert.deepEqual(report(moved).rows.map(r=>r.panels.length),[25,17]);
assert.equal(roofPanelSettings(moved.faces[0],moved.settings).groupPanelLengths,false);
assert.equal(report(moved).rows[0].panels[0].length,137/12);
assert.deepEqual(wallPanelLayout(moved).rows.map(r=>r.count),[25,16,20,0]);
assert.equal(panelLayout({...left,bearing:90},state.origin,state.settings).length,10);
const feet=points=>points.map(([x,y])=>geo({x:x*FT,y:y*FT}));
const trapezoid={...left,bearing:0,points:feet([[0,0],[24,0],[20,10],[4,10]])};
const irregular=report({...state,faces:[trapezoid]});
assert.equal(irregular.count,24);
near(irregular.flat,200);
const narrow={...right,bearing:0,points:feet([[0,0],[251,0],[251,10],[0,10]]),
 panelSettings:{...custom,width:1}};
assert.throws(()=>portableModel({...state,faces:[left,narrow]}),/panel limit/);
const redacted=structuredClone(state);
redacted.faces[1].panelSettings.panelType='C:/Users/private/product';
redacted.faces[0].panelSettings.gauge='file:///private';
redacted.wallPanels.overrides[1].panelType='C:/Users/private/path';
assert.ok(!JSON.stringify(portableModel(redacted)).includes('private'));
for(const invalid of [{profileId:'board-batten'},{width:17},{panStyle:'bogus'},{maxLength:0},
 {allowance:null},{width:Infinity},{color:'url(unsafe)'}]){
 const bad=structuredClone(state);
 Object.assign(bad.faces[0].panelSettings,invalid);
 assert.throws(()=>parseProject(bad));
}
for(const invalid of [{maxLength:201},{allowance:-1},{width:.5},{profileId:'ms-200'}]){
 const bad=structuredClone(state);
 Object.assign(bad.wallPanels.overrides[1],invalid);
 assert.throws(()=>parseProject(bad));
}
const conflict=structuredClone(state);
conflict.faces[0].covering='membrane';
assert.throws(()=>parseProject(conflict),/covering/);
delete conflict.faces[0].covering;
conflict.faces[0].baseCovering='unrecognized';
assert.throws(()=>parseProject(conflict),/covering/);

// A gable return wall has no persisted wall record. Preserve its assignment
// when the embedded model renames its section ID.
const pts=a=>a.map(([x,y])=>({x,y}));
const network={footprint:pts([[0,0],[8,0],[8,-3],[14,-3],[14,0],[18,0],[18,20],[0,20]]),planes:[
 {points:pts([[0,-1],[18,-1],[18,21],[0,21]]),edges:['Rake','Eave','Rake','Ridge'],side:'East',eave:12,pitch:6},
 {points:pts([[6,-4],[14,-4],[14,0],[6,0]]),edges:['Rake','Ridge','Rake','Eave'],side:'West',eave:10,pitch:6},
 {points:pts([[0,20],[6,20],[6,23],[18,23],[18,29],[0,29]]),side:'North',pitch:2,eave:9,independent:true,
  edges:['Flashing','Rake','Flashing','Rake','Eave','Rake']}
]};
let sequence=0;
const p=buildPlanProject(createProjectState(),{network,newProject:true,width:18,depth:23,wallHeight:13,
 notes:[],name:'Example',fileName:'Study.pdf',openings:[]},state.origin,()=>'sample-'+(++sequence));
const infill=wallPanelLayout(p).rows.at(-1);
assert.ok(infill.infill);
p.wallPanels={...p.wallPanels,overrides:[{wallId:infill.id,...custom,width:12}]};
p.faces[2].panelSettings={...custom,width:12};
for(const q of [parseProject(snapshotProject(p)),readPortableModel(portableModel(p))]){
 assert.equal(report(q).rows[2].panels.length,18);
 const wall=wallPanelLayout(q).rows.at(-1);
 assert.ok(wall.infill);
 assert.equal(wall.count,6);
 assert.equal(wall.settings.panelType,custom.panelType);
}
// Changing the rake eliminates this derived wall. A removed standalone wall
// must not leave a stale assignment in the exported model either.
const edited=structuredClone(p);
const keep={wallId:wallPanelLayout(p).rows[0].id,...custom};
edited.wallPanels.overrides.push(keep,{wallId:'removed',reference:true});
edited.faces[1].edges=edited.faces[1].edges.map(e=>e==='Rake'?'Flashing':e);
assert.ok(!wallPanelLayout(edited).rows.some(row=>row.id===infill.id));
assert.throws(()=>parseProject(edited),/missing or duplicate wall/);
const saved=snapshotProject(edited);
assert.deepEqual(saved.wallPanels.overrides,[keep]);
assert.equal(edited.wallPanels.overrides.length,3);
assert.deepEqual(parseProject(saved).wallPanels.overrides,[keep]);
assert.equal(readPortableModel(portableModel(saved)).wallPanels.overrides.length,1);
console.log('PASS independent roof and wall products, cut limits, siding exclusions, trim fit and saved/PDF models');

{
 const base=parseProject(old);
 const {roof,wall}=panelSurfaces(base);
 assert.deepEqual(detectPanelSection(base,[...roof,...wall],roof[0]).map(s=>s.id),['roof-0','roof-1']);
 const ids=roof.map(r=>r.id);
 const assigned={...base,...applyPanelSelection(base,'roof',[ids[0]],custom)};
 assert.deepEqual(report(assigned).rows.map(r=>r.panels.length),[16,0]);
 const restored={...assigned,...applyPanelSelection(assigned,'roof',ids,null)};
 assert.equal(report(restored).count,0);
 assert.deepEqual(restored.faces.map(f=>f.covering),['membrane','membrane']);
 assert.equal(assigned.faces[1],restored.faces[1]);
 assert.throws(()=>applyPanelSelection(assigned,'roof',[ids[0],'missing'],custom),/changed/);
 const byName=wall.slice(0,4).map((r,i)=>({...r,label:(i<2?'Office':'Warehouse')+' / Wall '+(i+1)}));
 const nearby=detectPanelSection(base,byName,byName[0]).map(s=>s.id);
 assert.deepEqual(nearby,byName.slice(0,2).map(s=>s.id));
 const changes=applyPanelSelection(base,'wall',nearby,custom);
 assert.deepEqual(changes.wallPanels.overrides.map(v=>v.wallId),nearby);
 assert.deepEqual(parseProject({...base,...changes}).wallFinishes,base.wallFinishes);
 assert.throws(()=>applyPanelSelection(base,'wall',['missing'],custom),/changed/);
 assert.ok(!base.wallPanels.overrides);
}
console.log('PASS manual and automatic section selection, mixed reset and stale targets.');

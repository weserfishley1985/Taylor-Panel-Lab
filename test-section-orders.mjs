import assert from 'node:assert/strict';
import {FT,unproject,summarize} from './dist/geometry.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {panelSchedule,cutListCsv} from './dist/panel-cut-list.mjs';
import {pricingQuantities,quoteTotals,buildReportHtml} from './dist/report.mjs';

const state=createProjectState();
const point=(x,y)=>unproject({x:x*FT,y:y*FT},state.origin);
Object.assign(state.settings,{profileId:'ms-200',width:18,panStyle:'flat',allowance:0,maxLength:60});
state.materials={panelType:'MS-200',gauge:'24 ga',colorName:'Slate blue'};
state.faces=['Main','Office <A>','Office <A>','Membrane'].map((name,i)=>({
 id:'part-'+i,name,pitch:0,bearing:0,eave:10,edges:['Eave','Rake','Eave','Rake'],
 points:[[0,0],[24,0],[24,10],[0,10]].map(([x,y])=>point(x+26*i,y)),
 ...(i?{covering:'membrane'}:{})
}));
state.walls=['Main wall','Office wall'].map((name,i)=>({
 id:'wall-'+i,name,height:10,a:point(26*i,0),b:point(26*i+24,0)
}));
state.wallPanels={width:16,profileId:'board-batten',maxLength:60,show:true,
 overrides:[{wallId:'wall-1',width:12,profileId:'smoothwall-1-5',panStyle:'flat',color:'#999999'}]};
const measure=s=>summarize(s.faces,s.origin,s.settings);
const baseline=parseProject(state);
const original=cutListCsv(panelSchedule(baseline,measure(baseline))).split('\r\n');
const north={width:12,profileId:'versa-span-produced-in-salem',panStyle:'striated',allowance:2,maxLength:10,color:'#aa2233',colorName:'Barn Red',gauge:'24 ga'};
const south={width:16,profileId:'loc-rib',panStyle:'accent',allowance:4,maxLength:50,color:'#236611',colorName:'Forest Green',gauge:'26 ga'};
for(const [i,spec] of [north,south].entries()){
 const face=state.faces[i+1];
 face.panelSettings=spec;
 face.baseCovering=face.covering;
 delete face.covering;
}
const project=parseProject(state);
const summary=measure(project),schedule=panelSchedule(project,summary);
const csv=cutListCsv(schedule).split('\r\n');
assert.deepEqual(schedule.roof.surfaces.map(r=>r.qty),[16,24,18,0]);
assert.deepEqual(schedule.wall.surfaces.map(r=>r.qty),[18,24]);
assert.deepEqual(csv.filter(row=>!row.startsWith('"Office <A>"')),original);
assert.match(csv[2],/^"Office <A>",12,.*EXCEEDS MAX LENGTH.*VERIFY METAL IN PLACE OF MEMBRANE.*Versa-Span.*24 ga.*Striations.*Barn Red.*,122,.*2,10,/);
assert.match(csv[3],/^"Office <A>",16,.*Loc-Rib.*26 ga.*Accent ribs.*Forest Green.*,124,.*4,50,/);
assert.doesNotMatch(csv[3],/EXCEEDS MAX LENGTH/);
const q=pricingQuantities(project,summary);
assert.ok(Math.abs(q.items.Roof.lf-(16*10+24*122/12+18*124/12))<1e-7);
assert.ok(Math.abs(q.items.Roof.sqft-(240+244+248))<1e-7);
assert.equal(q.items.Roof.piece,58);
assert.equal(q.items.Wall.lf,420);
project.quote.pricing={Roof:{rate:2,unit:'lf'},Wall:{rate:1,unit:'piece'}};
assert.equal(quoteTotals(project,summary).total,1222);
const html=buildReportHtml({state:project,summary,edgeTotals:{},cutGroups:[],reportType:'material'});
for(const label of ['MS-200','Versa-Span','Loc-Rib','Barn Red','Forest Green','2″ end allowance','4″ end allowance','2 · Office &lt;A&gt;','3 · Office &lt;A&gt;','Replaces membrane','Board and Batten','SmoothWall']){
 assert.ok(html.includes(label),label);
}
assert.ok(!html.includes('Office <A>'));
console.log('PASS per-plane order exports, reference conversions, duplicate names, pricing and unchanged walls');

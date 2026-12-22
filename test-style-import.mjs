import assert from 'node:assert/strict';
import {paneStyle,readOpeningStyle,styleReference,tableStyles} from './dist/opening-styles.mjs';
import {typeDrawings} from './dist/type-drawings.mjs';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {openingDetails} from './dist/opening-fills.mjs';

const kind=(k,d)=>readOpeningStyle(k,d);
for(const [d,label] of [
 ['SH','Single-hung window'],['double hung','Double-hung window'],['Clerestory','Clerestory window'],
 ['fixed','Fixed window'],['csmt','Casement window'],['AWN','Awning window'],['XOX','3-panel sliding window'],
 ['bi-fold 4 panel','4-panel bi-fold window'],['fixed / sliding','Review'],['FIXED CASEMENT','Review'],
 ['transom','Transom 1x1'],['Sidelight','Sidelight 1x1'],['unconfirmed slider','Review']
])assert.equal(kind('Window',d),label,d);
for(const [d,label] of [
 ['3-panel patio slider','3-panel glass sliding door'],['solid pivot','Solid pivot door'],
 ['pair French','Paired French door'],['flush','Solid door'],['glass bi-fold','glass bi-fold door'],
 ['vision lite','Vision lite door'],['Glazed door with midrail','Glazed door with midrail'],
 ['sliding barn door',''],['without glazing','Review'],['solid or glazed','Review'],['window casement','']
])assert.equal(kind('Door',d),label,d);
assert.equal(kind('Garage door','rolling steel door'),'Roll-up door');
assert.equal(kind('Garage door','OVERHEAD SECTIONAL'),'Sectional overhead door');
assert.equal(kind('Garage door','Garage door'),'');
assert.equal(styleReference('Review','x'.repeat(400)).length,240);
const cells=(t,x,y,h=8)=>({text:t,x,right:x+12,height:h,y,axis:'x'});
const page=(number,rows)=>({number,width:840,height:640,lines:rows.map((t,i)=>cells(t,20,25+i*21))});
const dim=page(7,['Building width 60 ft','Building depth 32 ft','Eave height 15 ft','Gable roof','Roof pitch 4/12','Ridge E-W']);
const wall=page(16,['South Elevation','W7 4 ft x 4 ft offset 3 ft sill 2 ft','W8 4 ft x 4 ft offset 11 ft sill 2 ft','W7 4 ft x 4 ft offset 20 ft sill 2 ft','D2 9 ft x 8 ft offset 26 ft','D3 Door solid offset 42 ft width 3 ft height 7 ft']);
const schedule=page(4,['Window schedule','W8 Casement','W8 Fixed','W9 Awning']);
schedule.lines.push(cells('W-7',21,160),cells('VINYL',64,160.2),cells('Single-hung',163,160));
const doors=page(1,['Door Schedule','D2 Three panel glass sliding door','D9 Full lite door']);
const pages=[schedule,wall,dim,doors];
const index=tableStyles(pages);
assert.deepEqual(index.get('W7'),{sheet:4,style:'Single-hung window'});
assert.equal(index.get('W8').style,'Review');
const doc={pages,modelAttachment(){assert.fail('Drawing-only import cannot request a saved project');}};
const result=await analyzeBlueprint(doc,'never-seen.pdf');
assert.equal(result.ready.openings.length,5); // schedule-only marks never placed
const built=buildPlanProject(createProjectState(),result.ready,{lat:0,lng:0});
const reopened=parseProject(JSON.parse(JSON.stringify(built)));
assert.deepEqual(openingDetails(built),openingDetails(reopened));
const labels=[...openingDetails(reopened).values()].map(s=>s.split(' · ')[1]);
assert.deepEqual(labels.sort(),['Single-hung window','Single-hung window','Review','3-panel glass sliding door','Solid door'].sort());
const panes=[{l:0,r:44,sill:0,head:60},{l:46,r:90,sill:0,head:60},{l:0,r:44,sill:62,head:82},{l:46,r:90,sill:62,head:82}];
assert.equal(paneStyle(panes.reverse()),'Glazing 2x2 top 25%');
assert.equal(paneStyle(panes.slice(1)),'Review');
assert.equal(paneStyle([]),'Review');
assert.equal(paneStyle(panes.slice(0,2),'Transom'),'Transom 2x1');
// Arbitrary type letters, different sheet, plotted garage and vision panel.
// Never assume A, B, C, etc. have the same meaning in another drawing.
const types={number:5,width:1000,lines:[cells('DOOR TYPES',64,393,16),cells('Z',53,364),cells('G',256,364),cells('V',434,364)]};
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([x,y])=>({x,y}));
const paths=[rect(56,234,48,110),rect(259,234,105,110),rect(437,234,48,110),rect(445,241,10,45),
 ...[260,286,312].map(y=>[{x:259,y},{x:364,y}])];
const {doors:typesByMark}=await typeDrawings({pages:[types],paths:()=>paths});
assert.equal(typesByMark.get('Z').style,'blank');
assert.equal(typesByMark.get('G').style,'Sectional overhead door');
assert.equal(typesByMark.get('V').style,'Vision lite door');
assert.equal((await typeDrawings({pages:[types,types],paths:()=>paths})).doors.get('Z'),null);
console.log('PASS drawing-only style import, duplicate marks, conflicts, grids, independent type drawings and round-trip.');

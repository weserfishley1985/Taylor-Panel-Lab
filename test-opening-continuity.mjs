import assert from 'node:assert/strict';
import {detectOpenings} from './dist/auto-openings.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState, snapshotProject, parseProject} from './dist/project.mjs';
import {openingDetails, openingFills} from './dist/opening-fills.mjs';
import {getWalls} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

// Synthetic elevations in feet, plotted at three different scales.
const building = {width:40, depth:24, wallHeight:12, pitch:4, roofType:'gable', ridge:'EW', frontSide:'South'};
const label = (text,x,y,width=30) => ({text,x,y,right:x+width,height:8,axis:'x'});
function elevation(number,side,denominator,x,y,draw) {
  const width = ['North','South'].includes(side) ? building.width : building.depth;
  const scale = 72/denominator, center = x+width*scale/2;
  const lines = [label(side.toUpperCase()+' ELEVATION',center-40,y+24,80),
    label('1/'+denominator+'″ = 1′-0″',center-28,y+36,56)];
  const paths = [];
  const point = (a,b) => ({x:x+a*scale,y:y-b*scale});
  const line = (a,b,c,d) => paths.push([point(a,b),point(c,d)]);
  const box = (a,b,w,h) => paths.push([point(a,b),point(a,b+h),point(a+w,b+h),point(a+w,b),point(a,b)]);
  function frame(a,b,w,h) {
    box(a,b,w,h);
    box(a+.25,b+.25,w-.5,h-.5);
  }
  line(0,0,width,0);
  line(0,0,0,building.wallHeight);
  line(width,building.wallHeight,width,0);
  draw({frame,box,line});
  return {number,lines,paths};
}
function schedule(number,kind,rows) {
  const lines = [label(kind+' SCHEDULE',60,50),label('WIDTH',40,68),label('HEIGHT',88,68)];
  rows.forEach(([mark,w,h,qty,description],i) => {
    const y = 86+i*18;
    lines.push(label(mark,13,y,13),label(w+'′',40,y),label(h+'′',88,y),
      label(String(qty),142,y,13),label(description,170,y));
  });
  return {number,lines,paths:[]};
}
const pages = [
  schedule(1,'DOOR',[['D1',9,8,2,'3-PANEL SLIDING DOOR']]),
  schedule(2,'WINDOW',[
    ['A',9,2,2,'TRANSOM WINDOW'],['B',4,4,2,'SINGLE HUNG'],['C',4,4,2,'FIXED WINDOW'],
    ['D',5,3,1,'FIXED WINDOW'],['E',6,5,1,'3-PANEL BI-FOLD WINDOW']
  ]),
  elevation(3,'South',8,60,270,({frame,box}) => {
    for (const start of [4,22]) {
      for (let i=0;i<3;i++) {
        const x = start+3*i;
        frame(x,0,3,8);
        box(x+.35,.35,2.3,7.3);
      }
      frame(start,9,9,2);
    }
  }),
  elevation(4,'North',4,72,450,({frame,line}) => {
    for (const x of [5,21]) {
      frame(x,2,4,4);
      frame(x,6,4,4);
      // Only the lower window in each stack has a meeting rail.
      for (const y of [3.96,4.04]) line(x+.25,y,x+3.75,y);
    }
  }),
  elevation(5,'East',16,120,230,({frame}) => frame(8,4,5,3)),
  elevation(6,'West',8,36,310,({frame}) => {
    for (const x of [6,8,10]) frame(x,3,2,5);
  })
];
const drawing = {pages,paths:async number => pages.find(p=>p.number===number).paths,
  modelAttachment() { assert.fail('A new drawing must not use an attached model'); }};
const detected = await detectOpenings(drawing,building);
assert.equal(detected.complete,true);
const model = buildPlanProject(createProjectState(),
  {...building,...detected,roof:building.roofType,fileName:'Example.pdf'}, {lat:45,lng:-120});
const saved = JSON.parse(JSON.stringify(snapshotProject(model)));
// Rendering must follow opening IDs even if the serialized rows move.
saved.wallOpenings.reverse();
const reopened = parseProject(saved);
assert.deepEqual(openingDetails(reopened),openingDetails(model));

// Station, sill, width, height, kind, resolved style and rendered pane count.
const expected = [
  ...[4,22].flatMap(x => [[x,0,9,8,'Door','3-panel glass sliding door',3],[x,9,9,2,'Window','Transom 1x1',1]]),
  ...[5,21].flatMap(x => [[x,2,4,4,'Window','Single-hung window',2],[x,6,4,4,'Window','Fixed window',1]]),
  [8,4,5,3,'Window','Fixed window',1],
  [6,3,6,5,'Window','3-panel bi-fold window',3]
];
const station = (a,b) => a[0]-b[0] || a[1]-b[1];
const gross = 2*(40+24)*12+24*4;
const deductions = 2*(9*8+9*2)+4*4*4+5*3+6*5;
for (const state of [model,reopened]) {
  const details = openingDetails(state);
  assert.equal(details.size,expected.length);
  const walls = getWalls(state);
  const actual = state.wallOpenings.map(opening => {
    const wall = walls.find(w=>w.id===opening.wallId);
    const detail = details.get(opening.id);
    const panes = openingFills(wall,opening,1,detail).filter(face=>face.glass).length;
    const {offset,sill,width,height,kind} = opening;
    return [offset,sill,width,height,kind,detail.split(' · ')[1],panes];
  });
  assert.deepEqual(actual.sort(station),expected.sort(station));
  assert.ok(Math.abs(wallPanelLayout(state).area-(gross-deductions))<1e-5);
}
const cuts = state => wallPanelLayout(state).rows.map(row => row.panels.map(panel => panel.length));
assert.deepEqual(cuts(reopened),cuts(model));
console.log('PASS scaled elevations to saved and reopened 3D panes and wall takeoff');

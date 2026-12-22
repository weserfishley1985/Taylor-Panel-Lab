import assert from 'node:assert/strict';
import {FT,area} from './dist/geometry.mjs';
import {openingFills} from './dist/opening-fills.mjs';

const wall={a:{x:0,y:0},b:{x:32*FT,y:0},widthFeet:32,height:20};
const draw=(kind,style,params={})=>openingFills(wall,{kind,offset:0,sill:0,width:12,height:8,...params},1,
 style?'Style · '+style+' · Sheet 6 · possible slider or garage door':'');
const panes=faces=>faces.filter(f=>f.glass);
const paneArea=f=>area(f.points.map(p=>({x:p.x/FT,y:p.y/FT})));
for(const [style,count] of [['Glazing 3x2 top 30%',6],['Glazing 1x1',1],['Glazing 12x6 top 12%',72],
 ['Sidelight 2x1',2],['Transom 6x1',6],['Fixed window',1],['Single-hung window',2],['3-panel bi-fold window',3]]){
 const faces=draw('Window',style,{endHeight:10});
 assert.equal(panes(faces).length,count,style);
 assert.ok(Math.abs(faces.reduce((sum,f)=>sum+paneArea(f),0)-108)<1e-5,style);
}
const lights=panes(draw('Window','Glazing 3x2 top 30%'));
assert.ok(paneArea(lights[0])>2*paneArea(lights[3]));
for(const label of ['Casement window','Awning window']){
 const sash=draw('Window',label);
 assert.equal(panes(sash).length,1);
 assert.notDeepEqual(sash,draw('Window','Fixed window'));
}
for(const [style,count] of [['Solid door',0],['Paired solid door',0],['Solid pivot door',0],['Glazed door',1],
 ['Paired glazed door',2],['Paired glazed door with midrail',4],['3-panel glass sliding door',3],
 ['Paired French door',2],['French door',1],['Vision lite door',1],['Paired vision lite door',2]]){
 const faces=draw('Door',style,{width:6});
 assert.equal(panes(faces).length,count,style);
 for(const face of faces)for(const {x,y,z} of face.points){
  assert.ok(x>=-1e-7&&x<=6*FT+1e-7&&y>=0&&y<=8*FT&&Number.isFinite(z),style);
 }
}
assert.ok(paneArea(panes(draw('Door','Vision lite door'))[0])<paneArea(panes(draw('Door','Glazed door'))[0])*.2);
const courses=style=>draw('Garage door',style).filter(f=>f.color==='#819aa1');
const sections=courses('Sectional overhead door');
assert.ok(courses('Roll-up door').length>sections.length&&sections.length>=2);
assert.ok(sections.every(f=>f.points[1].x-f.points[0].x>11*FT));
for(const [kind,style] of [['Door','Review'],['Window','Review'],['Window','Transom 13x1'],
 ['Window','Glazing 3x2 top 101%'],['Window','3-panel glass sliding door'],['Infill','Glazing 6x2']]){
 assert.deepEqual(draw(kind,style),draw(kind,''),style);
}
console.log('PASS opening styles, mixed-height glazing grids, paired leaves, vision lites, horizontal courses and ambiguous evidence');

import assert from 'node:assert/strict';
import {previewWorkshop} from './dist/preview-workshop.mjs';
import {summarize} from './dist/geometry.mjs';
import {parseProject,snapshotProject} from './dist/project.mjs';
import {portableModel} from './dist/portable-model.mjs';
import {pricingQuantities,quoteTotals} from './dist/report.mjs';

const state=previewWorkshop(),edges={Ridge:32};
const measure=s=>summarize(s.faces,s.origin,s.settings);
const calc=s=>quoteTotals(s,measure(s),edges);
const rate=(p,unit,rate)=>({key:p.key,unit,rate});
const save=s=>parseProject(JSON.stringify(snapshotProject(s)));
state.faces[0].panelSettings={profileId:'ms-200',width:18,maxLength:34,allowance:2,
 gauge:'22 ga',color:'#ABCDEF',colorName:'Sky'};
state.wallPanels.overrides=[{wallId:'sample-workshop:0',profileId:'board-batten',width:16},
 {wallId:'sample-workshop:2',reference:true}];
state.wallFinishes=[{wallId:'sample-workshop:0',material:'masonry',height:2}];
state.quote.pricing={Roof:{unit:'lf',rate:1.5},Wall:{unit:'sqft',rate:1.25},Ridge:{unit:'lf',rate:4}};
state.quote.accessories=[{description:'Delivery',quantity:2,unitPrice:3.5}];
state.quote.taxRate=8.25;
const base=calc(state),[ms,easy,board,siding]=base.profiles;
assert.equal(base.rows.length,4);
assert.equal(base.profiles.length,4);
assert.match(ms.description,/Roof · MS-200™ · 18″/);
assert.match(ms.spec,/22 ga · Sky · Striations/);
assert.match(board.description,/Wall · Board and Batten/);
assert.deepEqual(base.profiles.map(p=>[p.piece,p.lf,p.sqft]),[
 [22,22*163/12,448.25],[24,322,322*16/12],[24,192,256],[48,636,636]
]);
assert.ok(base.profiles.every(p=>p.inherited));
assert.deepEqual(calc(save(state)),base);

// Mixed bases replace category defaults only on the assigned products.
const assignments=[rate(ms,'sqft',2.5),rate(board,'piece',7.25)];
state.quote.profilePricing=assignments;
const priced=calc(state);
assert.equal(priced.rows.length,6);
assert.deepEqual(priced.profiles.map(p=>[p.unit,p.amount,p.inherited]),[
 ['sqft',1120.63,false],['lf',483,true],['piece',174,false],['sqft',795,true]
]);
assert.equal(priced.notices.length,0);
assert.deepEqual(priced.categories,{roof:1603.63,wall:969,trim:128,extras:7});
assert.deepEqual([priced.subtotal,priced.tax,priced.total],[2707.63,223.38,2931.01]);
assert.deepEqual(priced.lines,base.lines);
assert.deepEqual(calc(save(state)),priced);
assert.equal(portableModel(state).quote.profilePricing,undefined);
const cached=pricingQuantities(state,measure(state),edges);
assert.deepEqual(quoteTotals(state,measure(state),edges,cached),priced);
state.quote.profilePricing=[...assignments,rate(easy,'piece',0),rate(siding,'lf',1.75)];
const zero=quoteTotals(state,measure(state),edges,cached);
assert.equal(zero.categories.roof,1120.63);
assert.equal(zero.categories.wall,1287);
assert.equal(zero.profiles[1].inherited,false);
assert.match(zero.notices.join(' '),/Easy-Lock.*no price/i);
assert.deepEqual(calc(save(state)),zero);

// Never carry a price to a different specification or to a reference surface.
const changed=save(state);
changed.faces[0].panelSettings.color='#000000';
delete changed.quote.pricing.Roof;
assert.equal(calc(changed).categories.roof,0);
assert.match(calc(changed).notices.join(' '),/MS-200.*no price/i);
delete changed.faces[0].panelSettings;
changed.faces[0].covering='membrane';
assert.ok(!calc(changed).profiles.some(p=>p.key===ms.key));
assert.equal(calc(changed).categories.roof,0);
state.quote.profilePricing=[];
assert.deepEqual(calc(state),base);

// A new project-wide price must not be required for matching products on
// multiple planes. The same catalog profile on walls has its own rate.
const same=previewWorkshop();
same.faces[1].panelSettings={...same.settings,...same.materials,color:'#34483B',
 colorName:'  ARMORTECH /  pine green ',allowance:2,maxLength:30};
same.wallPanels={...same.settings,...same.materials};
const joined=calc(same).profiles;
assert.equal(joined.length,2);
assert.equal(joined[0].piece,48);
assert.notEqual(joined[0].key,joined[1].key);
same.quote.profilePricing=[rate(joined[0],'piece',2)];
same.faces[1].name='Renamed';
same.faces.reverse();
assert.equal(calc(save(same)).categories.roof,96);
for(const patch of [{gauge:'26 ga'},{width:12},{panStyle:'flat'},{colorName:'Other'},
 {profileId:undefined,panStyle:undefined,panelType:'Custom "A"'}]){
 const other=structuredClone(same);
 Object.assign(other.faces[0].panelSettings,patch);
 const result=calc(save(other));
 assert.equal(result.profiles.length,3);
 assert.equal(result.categories.roof,48);
}

// Lowest supported legacy path retains aggregate rounding and measured trim.
const old=previewWorkshop();
old.quote.materialPricePerSqFt=3;
old.quote.trimPrices.Ridge=4;
old.quote.profilePricing=[rate(calc(old).profiles[1],'piece',2)];
assert.deepEqual(calc(old).categories,{roof:2576,wall:224,trim:128,extras:0});
assert.match(calc(old).rows[0].description,/Roof · Easy-Lock/);

const p=assignments[0];
for(const invalid of [null,{},[p,p],[{...p,unit:'roll'}],[{...p,rate:-1}],[{...p,rate:10001}],
 [{...p,rate:'3'}],[{...p,rate:NaN}],[{...p,key:'{}'}],[{...p,key:'__proto__'}]]){
 state.quote.profilePricing=invalid;
 assert.throws(()=>parseProject(state),/panel/i);
 assert.throws(()=>calc(state),/panel/i);
}
console.log('PASS mixed panel profile prices, inheritance, exclusions, tax, persistence, privacy and validation');

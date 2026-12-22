// Run from any directory with Node 22+. No customer files, browser, credentials
// or network required. Check the code people actually receive as well as dist/.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8').replace(/\r\n?/g,'\n');
const tests=[
 'test-elevation-styles.mjs','test-opening-continuity.mjs','test-auto-openings.mjs',
 'test-style-render.mjs','test-opening-fills.mjs','test-panel-cut-list.mjs',
 'test-wall-panel-cuts.mjs','test-style-import.mjs','test-opening-conflicts.mjs'
];
const pages=['index.html','share/index.html','woodcrafters-24076/index.html'];

// The offline planner and both project viewers embed modules as factory
// functions. Load only these local build artifacts, without booting a viewer.
function loadBundle(page){
 const html=read(page);
 const factories=Object.create(null);
 const sources=Object.create(null);
 const cache=Object.create(null);
 const use=id=>{
  assert.ok(Object.hasOwn(factories,id),page+' is missing '+id);
  return cache[id]??=factories[id]();
 };
 const blocks=html.matchAll(/^factories\["([\w-]+)"\]=function\(\)\{\n([\s\S]*?)^return \{([\w$, ]*)\};\n\};/gm);
 for(const [,id,body,exports] of blocks){
  assert.ok(!Object.hasOwn(factories,id),page+' repeats '+id);
  sources[id]=body;
  factories[id]=new Function('use',body+'\nreturn {'+exports+'};').bind(null,use);
 }
 // Neither a new theme nor a special camera for a shared project should
 // disable opening fills or silently drop the per-opening evidence.
 assert.ok(/<input[^>]*id="showOpeningFills"[^>]*\bchecked\b/.test(sources.app||''),page+' must show openings by default');
 for(const id of ['roof3d','roof3d-fallback']){
  const source=sources[id]||'';
  assert.ok(/openingDetails\(state\)/.test(source),page+' / '+id+' must read drawing details');
  assert.ok(/openingFills\([^;]+details\.get\(opening\.id\)/.test(source),page+' / '+id+' must pass the correct style to the renderer');
 }
 return use;
}

// Run the same assertions against each self-contained bundle. Only translate
// named planner imports and the assertion module. Unexpected imports fail.
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
async function runBundled(file,use){
 const body=read(file)
  .replace(/^import assert from 'node:assert\/strict';/m,'')
  .replace(/^import\s*\{([^}]+)\}\s*from\s*['"]\.\/dist\/([\w-]+)\.mjs['"];/gm,
   (_,names,id)=>'const {'+names.replace(/\s+as\s+/g,':')+'}=use("'+id+'");');
 await new AsyncFunction('assert','use','"use strict";\n'+body+'\n//# sourceURL='+file)(assert,use);
}

for(const target of ['dist',...pages]){
 console.log('\nChecking '+target);
 const use=target==='dist'?null:loadBundle(target);
 for(const file of tests){
  try{
   if(use)await runBundled(file,use);
   else await import(new URL(file,root));
  }catch(error){
   console.error('FAILED '+target+' / '+file);
   throw error;
  }
 }
}
console.log('\nPASS '+tests.length+' opening and takeoff suites on source and '+pages.length+' release pages.');

import {PRICING_ITEMS} from './project.mjs';
import {pricingQuantities,quoteTotals} from './report.mjs';

const money=value=>value.toLocaleString('en-US',{style:'currency',currency:'USD'});
const unitNames={sqft:'Sq ft',lf:'Linear ft',piece:'Piece'};
const fields={customerName:['customer','name'],customerCompany:['customer','company'],customerPhone:['customer','phone'],customerEmail:['customer','email'],projectName:['quote','projectName'],quoteNumber:['quote','number'],quoteDate:['quote','date'],validUntil:['quote','validUntil']};

export function setupPricing({getState,getSummary,getEdges,checkpoint,toast,download}){
 const el=id=>document.getElementById(id),dialog=el('quoteDialog'),controls=new Map();
 const profileControls=new Map();
 const live=el('livePrices');
 let quantities,edges,baseLines,queued=false;
 const groups=[['roof','Roof panels'],['wall','Wall panels'],['trim','Trim & flashing'],['extras','Additional items']];
 function refresh(){
  if(queued)return;
  queued=true;
  requestAnimationFrame(()=>{
   queued=false;
   const state=getState(),q=state.quote;
   live.replaceChildren();
   live.hidden=true;
   const priced=q.pricing?Object.values(q.pricing).some(v=>v.rate):q.materialPricePerSqFt||Object.values(q.trimPrices||{}).some(Boolean);
   if(!priced&&!q.profilePricing?.some(p=>p.rate>0)&&!q.accessories?.length)return;
   live.hidden=false;
   try{
    const result=quoteTotals(state,getSummary(),getEdges());
    const append=(label,value,cls='')=>{
     const row=document.createElement('div'),num=document.createElement('strong');
     row.className=cls;num.textContent=money(value);row.append(label,num);live.append(row);
    };
    for(const [key,name] of groups)if(result.categories[key]>0)append(name,result.categories[key]);
    if(result.tax)append('Tax',result.tax);
    append('Takeoff total',result.total,'live-grand');
    if(result.notices.length){
     const p=document.createElement('p');p.textContent='Check excluded items in Price calculator.';live.append(p);
    }
   }catch(error){live.textContent=error.message;}
  });
 }
 function makeRows(profiles){
  const container=el('priceRows');
  controls.clear();profileControls.clear();container.replaceChildren();
  function title(category,group){
   const heading=document.createElement('div'),amount=document.createElement('span');
   heading.className='price-group';amount.id='group-'+category;
   heading.append(group,amount);container.append(heading);
  }
  function addRow(parent,line,mode){
   const {key,description,unit,rate}=line;
   const profile=mode==='profile',fallback=mode==='default';
   const base=profile?(line.category==='roof'?'Roof':'Wall'):key;
   const units=PRICING_ITEMS.find(p=>p.key===base).units;
   const row=document.createElement('div'),name=document.createElement('span'),qty=document.createElement('span');
   const unitInput=document.createElement('select'),input=document.createElement('input'),cost=document.createElement('output');
   const tag=profile?'Profile'+profileControls.size:key;
   const label=fallback?base+' default':description;
   row.className='price-row price-'+mode;
   name.textContent=profile?label.replace(/^(?:Roof|Wall)\s*·\s*/i,''):label;
   const note=document.createElement('small');
   if(profile){
    const spec=document.createElement('small');
    spec.textContent=line.spec;
    name.append(spec,note);
    row.dataset.category=line.category;
   }
   const accessible=profile?[description,line.spec].filter(Boolean).join(', '):description;
   unitInput.id='unit'+tag;unitInput.setAttribute('aria-label',accessible+' unit');
   for(const u of units)unitInput.add(new Option(unitNames[u],u));
   unitInput.value=unit;
   input.type='number';input.inputMode='decimal';input.id=tag==='Roof'?'panelPrice':'price'+tag;
   input.setAttribute('aria-label',accessible+' unit price');input.placeholder='0.00';
   input.min='0';input.max='10000';input.step='any';
   input.value=profile?(line.inherited?'':String(rate)):(rate?String(rate):'');
   cost.setAttribute('aria-label',accessible+(fallback?' use':' amount'));
   const fixed=document.createElement('span');fixed.textContent=unitNames[unit];fixed.className='unit-fixed';
   row.append(name,units.length===1?fixed:unitInput,qty,input,cost);parent.append(row);
   const control={input,unitInput,qty,cost,row,note,base};
   if(profile){
    // Switching the unit first should preview the right quantity. It must
    // never silently turn the default square foot price into a piece price.
    unitInput.oninput=()=>{control.unitChosen=true;};
    unitInput.onchange=()=>{control.unitChosen=true;};
    input.oninput=()=>{if(!input.value&&!input.validity.badInput)control.unitChosen=false;};
    profileControls.set(key,control);
   }else controls.set(key,control);
  }
  for(const [category,group] of groups.slice(0,2)){
   const active=profiles.filter(line=>line.category===category);
   if(!active.length)continue;
   title(category,group);
   for(const line of active)addRow(container,line,'profile');
  }
  const defaults=document.createElement('details'),caption=document.createElement('summary');
  defaults.id='priceDefaults';defaults.open=!profiles.length;
  caption.textContent='Default panel prices';
  const help=document.createElement('p');
  help.className='price-basis';
  help.textContent=profiles.length?'These rates apply only to profiles with a blank price.':'Add panels to see individual profiles. You can set default prices now.';
  defaults.append(caption,help);container.append(defaults);
  const trim=[];
  for(const line of baseLines){
   if(line.category==='trim')trim.push(line);
   else addRow(defaults,line,'default');
  }
  title('trim','Trim & flashing');
  for(const line of trim)addRow(container,line,'trim');
 }
 function readQuote(){
  const state=getState(),pricing={},accessories=[];
  function value(input,label,max){
   if(input.validity.badInput||!input.validity.valid)throw Error('Check '+label+'. Enter a value from 0 to '+max+'.');
   const n=Number(input.value||0);
   if(!Number.isFinite(n)||n<0||n>max)throw Error('Check '+label+'.');
   return n;
  }
  for(const {key,description} of baseLines){
   const {input,unitInput}=controls.get(key);
   pricing[key]={unit:unitInput.value,rate:value(input,description+' price',10000)};
  }
  for(const [i,line] of el('accessories').value.split(/\r?\n/).entries()){
   if(!line.trim())continue;
   const parts=line.split('|').map(s=>s.trim());
   const [description,q,p]=parts,quantity=Number(q),unitPrice=Number(p);
   if(parts.length!==3||!description||!p||!Number.isFinite(quantity)||quantity<=0||quantity>100000||!Number.isFinite(unitPrice)||unitPrice<0||unitPrice>1000000)
    throw Error('Additional item '+(i+1)+' needs Description | Quantity | Unit price.');
   if(accessories.length>=100)throw Error('Use at most 100 additional items.');
   accessories.push({description:description.slice(0,120),quantity,unitPrice});
  }
  const quote={...state.quote,taxRate:value(el('taxRate'),'tax rate',100),accessories,notes:el('quoteNotes').value.slice(0,5000)};
  const profilePricing=(state.quote.profilePricing||[]).filter(p=>!profileControls.has(p.key));
  for(const profile of quantities.profiles){
   const {key,description}=profile;
   const {input,unitInput}=profileControls.get(key);
   const rate=value(input,description+' price',10000);
   if(input.value!=='')profilePricing.push({key,unit:unitInput.value,rate});
  }
  if(profilePricing.length)quote.profilePricing=profilePricing;
  else delete quote.profilePricing;
  // Preserve existing edge-based quotes until the user edits a rate or unit.
  if(quote.pricing||baseLines.some(l=>l.rate!==pricing[l.key].rate||l.unit!==pricing[l.key].unit)){
   quote.pricing=pricing;
   quote.materialPricePerSqFt=0;
   quote.trimPrices=Object.fromEntries(Object.keys(quote.trimPrices||{}).map(k=>[k,0]));
  }
  return quote;
 }
 function update(){
  const message=el('priceError');
  try{
   const quote=readQuote();
   const r=quoteTotals({...getState(),quote},getSummary(),edges,quantities);
   let missingRate='';
   const amount=(n,unit)=>n.toLocaleString('en-US',{maximumFractionDigits:3})+' '+(unit==='piece'?'pcs':unit==='sqft'?'ft²':'ft');
   for(const l of r.lines){
    const {qty,cost,row}=controls.get(l.key);
    if(l.category!=='trim'){
     const used=r.profiles.filter(p=>p.category===l.category&&p.inherited).length;
     qty.textContent='';
     cost.textContent=used+' profile'+(used===1?'':'s');
     continue;
    }
    qty.textContent=amount(l.quantity,l.unit);
    row.title=l.detail;row.classList.toggle('price-unavailable',!!l.notice);
    cost.textContent=l.rate>0&&l.quantity>0?money(l.amount):'—';
   }
   for(const p of r.profiles){
    const {input,unitInput,row,note,qty,cost,unitChosen,base}=profileControls.get(p.key);
    const defaultUnit=controls.get(base).unitInput.value;
    if(p.inherited&&!unitChosen)unitInput.value=defaultUnit;
    const changedUnit=p.inherited&&unitInput.value!==defaultUnit;
    const needsRate=changedUnit&&p.rate>0;
    input.placeholder=p.inherited&&!changedUnit&&p.rate?String(p.rate):'0.00';
    qty.textContent=amount(p[unitInput.value],unitInput.value);
    cost.textContent=!changedUnit&&p.rate>0?money(p.amount):'—';
    note.textContent=needsRate?'Enter price or select the default unit':p.inherited?(p.rate?'Default price':''):(p.rate?'':'Excluded');
    note.hidden=!note.textContent;
    row.title=changedUnit?'':p.detail;
    row.classList.toggle('price-unavailable',!!p.notice||needsRate);
    if(needsRate)missingRate='Enter a price for '+p.description+' or select '+unitNames[defaultUnit]+' to use the default.';
   }
   for(const [key] of groups){
    const total=el('group-'+key);if(total)total.textContent=money(r.categories[key]);
   }
   if(missingRate)throw Error(missingRate);
   el('priceWarnings').textContent=r.notices.join(' ');el('priceWarnings').hidden=!r.notices.length;
   el('priceSub').textContent=money(r.subtotal);el('priceTax').textContent=money(r.tax);el('priceTotal').textContent=money(r.total);
   message.hidden=true;
   return quote;
  }catch(e){
   message.textContent=e.message;message.hidden=false;
   for(const output of dialog.querySelectorAll('.price-group span,.price-row:not(.price-default) output'))output.textContent='—';
   for(const id of ['priceTotal','priceSub','priceTax'])el(id).textContent='—';
   return null;
  }
 }
 function page(prices){
  el('priceSheet').hidden=!prices;el('quoteProject').hidden=prices;
  el('showRates').setAttribute('aria-pressed',String(prices));
  el('showProject').setAttribute('aria-pressed',String(!prices));
  el('saveQuote').textContent=prices?'Save prices':'Save quote details';
  dialog.scrollTop=0;
 }
 function open(prices){
  const state=getState(),q=state.quote;
  for(const [id,[s,k]] of Object.entries(fields))el(id).value=state[s][k]||'';
  el('taxRate').value=q.taxRate||'';
  el('accessories').value=q.accessories.map(a=>[a.description,a.quantity,a.unitPrice].join(' | ')).join('\n');
  el('quoteNotes').value=q.notes;
  edges=getEdges();quantities=pricingQuantities(state,getSummary(),edges);
  const initial=quoteTotals(state,getSummary(),edges,quantities);
  baseLines=initial.lines;
  makeRows(initial.profiles);page(prices);update();
  el('pricePDF').hidden=!download;
  el('pricePDF').disabled=!state.faces.length&&!quantities.items.Wall.piece;
  dialog.showModal();dialog.scrollTop=0;
 }
 function save(pdf){
  const quote=update();
  if(!quote)return;
  const state=getState();
  checkpoint();state.quote=quote;
  for(const [id,[s,k]] of Object.entries(fields))state[s][k]=el(id).value.trim();
  dialog.close();refresh();
  if(pdf)download();
  else toast('Quote and prices updated. Save project to keep them in your file.');
 }
 el('quoteSetup').onclick=()=>open(false);
 el('priceSetup').onclick=()=>open(true);
 el('showProject').onclick=()=>page(false);
 el('showRates').onclick=()=>page(true);
 el('closeQuote').onclick=()=>dialog.close();
 el('saveQuote').onclick=()=>save(false);
 el('pricePDF').onclick=()=>save(true);
 dialog.addEventListener('input',update);
 dialog.addEventListener('change',update);
 return refresh;
}

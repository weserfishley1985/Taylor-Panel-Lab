// Styles are display evidence only. Never place an opening or change its
// dimensions from a style, a schedule quantity or a type key alone.
export function styleReference(label,source){
 return ('Style · '+(label||'Review')+' · '+(source||'Check opening type')).slice(0,240);
}

export function readOpeningStyle(kind,description,pair=false){
 const s=String(description||'').slice(0,900).toLowerCase().replace(/[‐‑–—_-]/g,' ').replace(/\s+/g,' ').trim();
 if(!s)return '';
 if(/\b(?:unconfirmed|not|without|omit|deleted|existing to remove|tbd|alternate|optional|typical detail|verify type)\b/.test(s))return 'Review';
 const paired=pair||/\b(?:pair(?:ed)?|dbl|pr|double (?:door|leaf|french))\b/.test(s);
 const leaves=paired?'Paired ':'';
 const panels=s.match(/\b(\d{1,3}|two|three|four|five|six)\s*(?:panel|lite|leaf|leaves)s?\b/);
 const count=panels&&(+panels[1]||['','','two','three','four','five','six'].indexOf(panels[1]));
 if(panels&&!(count>=1&&count<=12))return 'Review';
 const candidates=new Set();
 const add=(ok,style)=>{if(ok)candidates.add(style);};
 const slide=/\b(?:slider|sliding|glider|xo|ox|xox|oxxo|sgd)\b/.test(s);
 const fold=/\b(?:bi ?fold(?:ing)?|folding|multi ?fold)\b/.test(s);
 const noGlass=/\b(?:no (?:glass|glazing|lites?)|unglazed)\b/.test(s);
 const glass=/\b(?:glass|glazed|patio|sgd|storefront|full lite)\b/.test(s)&&!noGlass;
 const movable=kind==='Window'||(kind==='Door'&&glass&&!/\b(?:barn|pocket|rolling|shutter|garage|closet)\b/.test(s));
 const n=count||s.match(/\b(?:xo|ox|xox|oxxo)\b/)?.[0].length;
 const movement=(n?n+'-panel ':'')+(kind==='Door'?'glass ':'');
 add(movable&&slide,movement+'sliding '+kind.toLowerCase());
 add(movable&&fold,movement+'bi-fold '+kind.toLowerCase());
 if(kind==='Garage door'){
  add(/\b(?:sectional|sectioned)\b/.test(s),'Sectional overhead door');
  add(/\b(?:roll ?up|coiling|rolling (?:steel|sheet|door|shutter))\b/.test(s),'Roll-up door');
 }else if(kind==='Door'){
  const french=/\bfrench\b/.test(s),pivot=/\bpivot\b/.test(s);
  const vision=/\b(?:vision (?:lite|light|panel|glass)|narrow (?:lite|light))\b/.test(s);
  const solid=/\b(?:flush|solid)\b/.test(s)||noGlass;
  const door=name=>paired?leaves+name:name.charAt(0).toUpperCase()+name.slice(1);
  add(french,door('french door').replace(/french/,'French'));
  add(pivot&&solid,'Solid pivot door');
  add(vision,door('vision lite door'));
  if(!slide&&!fold&&!french&&!pivot&&!vision){
   add(solid,door('solid door'));
   add(glass&&!/\b(?:frame only|sidelight|transom|glass type)\b/.test(s),door('glazed door')+(/\bmid ?rail\b/.test(s)?' with midrail':''));
  }else if((noGlass&&(french||vision||slide||fold))||(pivot&&glass))return 'Review';
 }else if(kind==='Window'){
  add(/\b(?:single ?hung|sh)\b/.test(s),'Single-hung window');
  add(/\b(?:double ?hung|dh)\b/.test(s),'Double-hung window');
  add(/\b(?:casement|csmt)\b/.test(s),'Casement window');
  add(/\b(?:awning|awn)\b/.test(s),'Awning window');
  add(/\b(?:fixed|fx|picture(?: window)?)\b/.test(s),(count?count+'-lite ':'')+'Fixed window');
  if(!candidates.size){
   add(/\btransom\b/.test(s),'Transom '+(count||1)+'x1');
   add(/\bsidelight\b/.test(s),'Sidelight '+(count||1)+'x1');
   add(/\bclerestory\b/.test(s),'Clerestory window');
  }
 }
 return candidates.size>1?'Review':[...candidates][0]||'';
}

// Reassemble text cells on a shared baseline. Stop at the next opening
// mark or an unrelated table. These rows can supply style but no location.
export function tableStyles(pages){
 const styles=new Map();
 for(const {number,lines} of pages){
  if(!lines?.some(l=>/\b(?:door|window|opening)s?(?: and (?:door|window)s?)? schedule\b/i.test(l.text)))continue;
  const cells=lines.filter(l=>l.axis!=='y'&&Number.isFinite(l.x+l.y)&&l.height>0).sort((a,b)=>a.y-b.y);
  for(let i=0;i<cells.length;){
   const base=cells[i],row=[];
   while(i<cells.length&&cells[i].y-base.y<=base.height*.43)row.push(cells[i++]);
   row.sort((a,b)=>a.x-b.x);
   let tag='',words=[],end;
   function flush(){
    if(!tag||!words.length)return;
    const kind=tag[0]==='W'?'Window':tag[0]==='D'?'Door':'Garage door';
    const style=readOpeningStyle(kind,words.join(' '));
    if(!style)return;
    const other=styles.get(tag);
    styles.set(tag,{style:other&&other.style!==style?'Review':style,sheet:number});
   }
   for(const cell of row){
    const mark=/^((?:OHD|GD|D|W)[- .]?\d{1,5}[A-Z]?)\b\s*(.*)$/i.exec(cell.text.trim());
    if(mark||cell.x-end>cell.height*20){
     flush();words=[];tag=mark?mark[1].replace(/[- .]/g,'').toUpperCase():'';
    }
    if(tag&&words.length<18)words.push(mark?mark[2]:cell.text);
    end=cell.right??cell.x;
   }
   flush();
  }
 }
 return styles;
}

// Work in actual plotted pane coordinates (inches). Reject a non-rectangular
// grid rather than silently filling in a missing light above a door.
export function paneStyle(panes,name='Glazing'){
 if(!panes.length||panes.length>72)return 'Review';
 const rows=[];
 for(const p of [...panes].sort((a,b)=>a.sill-b.sill)){
  let row=rows.at(-1);
  if(!row||p.sill-row[0].sill>1){row=[];rows.push(row);}
  if(Math.abs(row[0]?.head-p.head)>1||!(p.head>p.sill&&p.r>p.l))return 'Review';
  row.push(p);
 }
 const cols=rows[0].length;
 if(cols>12||rows.length>6)return 'Review';
 for(const [i,row] of rows.entries()){
  row.sort((a,b)=>a.l-b.l);
  if(row.length!==cols||i&&row[0].sill<rows[i-1][0].head)return 'Review';
  for(const [j,p] of row.entries()){
   const a=rows[0][j];
   if(Math.abs(p.l-a.l)>1||Math.abs(p.r-a.r)>1||j&&p.l<row[j-1].r)return 'Review';
  }
 }
 const top=rows.at(-1)[0],h=top.head-top.sill;
 const pct=Math.round(100*h/rows.reduce((sum,[p])=>sum+p.head-p.sill,0));
 return name+' '+cols+'x'+rows.length+(rows.length>1&&Math.abs(pct-100/rows.length)>2?' top '+pct+'%':'');
}

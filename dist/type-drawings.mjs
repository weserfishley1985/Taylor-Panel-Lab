import {pairedFrame} from './opening-conflicts.mjs';
// Type letters are local to a set. Find the illustrated leaves above
// their callouts, then use the printed schedule to select the right type.
function plotted(paths){
 const rectangles=[],strokes=[];
 for(const path of paths){
  if(path.length===5&&path[0].x===path[4].x&&path[0].y===path[4].y){
   const xs=[...new Set(path.map(p=>p.x))],ys=[...new Set(path.map(p=>p.y))];
   if(xs.length===2&&ys.length===2&&path.slice(1).every((p,i)=>p.x===path[i].x||p.y===path[i].y)){
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    rectangles.push({l,r,t,b,w:r-l,h:b-t});
   }
  }
  for(let i=1;i<path.length;i++){
   const a=path[i-1],b=path[i];
   if(a.y===b.y)strokes.push({l:Math.min(a.x,b.x),r:Math.max(a.x,b.x),y:a.y});
  }
  if(rectangles.length>8000||strokes.length>50000)return null;
 }
 return {rectangles,strokes};
}
function leaf(tag,ink){
 const h=tag.height,x=(tag.x+tag.right)/2;
 const outlines=ink.rectangles.filter(q=>q.b<tag.y&&tag.y-q.b<4*h&&q.h>6*h&&q.h<32*h&&
  q.w>q.h*.28&&q.w<q.h*2&&x>=q.l-h&&x<q.r+h);
 if(outlines.length!==1)return;
 const q=outlines[0];
 const inside=ink.strokes.filter(s=>s.l>=q.l-.1&&s.r<=q.r+.1&&s.y>q.t+.03*q.h&&s.y<q.b-.03*q.h);
 if(inside.filter(s=>s.r-s.l>q.w*.94).length>=3)return 'Sectional overhead door';
 const heads=inside.filter(s=>s.r-s.l>.45*q.w&&s.y<q.t+q.h*.2);
 const bottom=inside.find(s=>s.r-s.l>.45*q.w&&s.y>q.b-q.h*.2);
 if(heads.length&&bottom){
  const rail=inside.some(s=>s.r-s.l>q.w*.5&&s.y>q.t+q.h*.25&&s.y<q.b-q.h*.25);
  return 'Glazed door'+(rail?' with midrail':'');
 }
 const lite=ink.rectangles.filter(r=>r.l>q.l&&r.r<q.r&&r.t>q.t&&r.b<q.b&&r.h>q.h*.25&&r.w<q.w*.42&&r.w>q.w*.1);
 if(lite.length===1)return 'Vision lite door';
 // An empty outline alone does not prove that the door is solid.
 if(!inside.length)return 'blank';
}

function tagsNear(lines,title){
 return lines.filter(l=>l.axis==='x'&&l.y<title.y&&title.y-l.y<3*title.height&&
  l.x>title.x-5*title.height&&l.height>=title.height*.32&&l.height<=title.height&&/^[A-Z0-9]{1,3}$/.test(l.text.trim()))
  .sort((a,b)=>a.x-b.x).slice(0,80);
}
function unique(map,key,value){map.set(key,map.has(key)?null:value);}

export async function typeDrawings(doc){
 const doors=new Map(),windows=new Map(),frames=new Map();
 let read=0;
 for(const page of doc.pages){
  const titles=page.lines.filter(l=>l.axis==='x'&&/^(?:DOOR|WINDOW|FRAME) TYPES$/i.test(l.text.trim()));
  if(!titles.length||titles.length>12||++read>8||page.lines.length>12000)continue;
  let ink,paths;
  try{paths=await doc.paths(page.number);ink=plotted(paths);}catch(error){if(error?.name==='AbortError')throw error;}
  if(!ink)continue;
  for(const title of titles){
   const next=titles.filter(t=>t.x>title.x&&Math.abs(t.y-title.y)<title.height).sort((a,b)=>a.x-b.x)[0];
   const labels=tagsNear(page.lines,title).filter(k=>!next||k.x<next.x-title.height*3);
   const most=labels.map(k=>labels.filter(l=>Math.abs(l.y-k.y)<k.height*.4)).sort((a,b)=>b.length-a.length)[0]||[];
   const keys=most.length>1||labels.length===1?most:[];
   for(const [i,k] of keys.entries()){
    const mark=k.text.trim().toUpperCase(),sheet=page.number;
    const end=keys[i+1]?.x||next?.x||page.width,h=k.height;
    if(/^DOOR/i.test(title.text)){
     const style=leaf(k,ink);
     if(style)unique(doors,mark,{style,sheet});
    }else if(/^WINDOW/i.test(title.text)){
     // The widest horizontal dimension in a type's column is its overall
     // width. Use only for cross-checks, never for changing measured cuts.
     const dims=page.lines.filter(l=>l.axis==='x'&&l.x>=k.x&&l.x<end&&l.y<k.y-h*4&&l.y>k.y-h*40)
      .map(l=>/^(\d+)[′']\s*-?\s*(\d+)[″"]$/.exec(l.text)).filter(Boolean).map(m=>+m[1]+m[2]/12);
     if(dims.length)unique(windows,mark,{width:Math.max(...dims),sheet});
    }else{
     const panes=ink.rectangles.filter(q=>q.l>k.x-h&&q.r<end&&q.b<k.y-7*h&&q.b>k.y-24*h&&q.w>2*h&&q.h>h&&q.h<6*h);
     if(panes.length&&panes.every(p=>Math.abs(p.t-panes[0].t)<1&&Math.abs(p.b-panes[0].b)<1))
      unique(frames,mark,{count:panes.length,sheet,mark,detail:pairedFrame(title,page.lines,panes,paths)});
    }
   }
  }
 }
 return {doors,windows,frames};
}


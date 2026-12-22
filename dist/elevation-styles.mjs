// Display evidence for rectangular buildings. Operate on existing, validated
// elevation openings only. Never create, move or resize a cut from a type mark.
import {drawingScale,linesOn} from './cad-measurements.mjs';
import {readOpeningStyle,styleReference} from './opening-styles.mjs';

const close=(a,b,tol=1/24)=>Math.abs(a-b)<=tol;
const middle=l=>(l.x+l.right)/2;

export function scheduleFeet(text){
 const m=/^(\d{1,2})\s*'(?:\s*-?\s*(\d{1,2})\s*")?$/.exec(text);
 if(!m||Number(m[2])>=12)return null;
 return Number(m[1])+Number(m[2]||0)/12;
}

// A double stroke across the clear opening is a meeting rail or mullion.
// Never classify an isolated hatch, outer jamb or single line as a rail.
function divider(f,strokes,vertical){
 if(!strokes)return 'unknown';
 const span=vertical?f.height:f.width;
 const rise=vertical?f.width:f.height;
 const a=vertical?f.y:f.x,b=vertical?f.x:f.y;
 const marks=[];
 for(const line of strokes){
  const [left,right,pos]=line;
  if(pos<b+rise*.2||pos>b+rise*.8||left<a-.025||right>a+span+.025||right-left<span*.65)continue;
  if(left-a>.5||a+span-right>.5)continue;
  marks.push(pos-b);
 }
 if(!marks.length)return 'none';
 if(marks.length!==2||!marks.every(x=>close(x,rise/2,rise*.08)))return 'unknown';
 const gap=Math.abs(marks[1]-marks[0]);
 return gap>=.02&&gap<=.2?'pair':'unknown';
}

export function elevationStrokes(paths,at,scale){
 const horizontal=[],vertical=[];
 for(const path of paths){
  if(path.length!==2)continue;
  const [a,b]=path;
  const x=(a.x-at.x)/scale,y=(at.y-a.y)/scale;
  const u=(b.x-at.x)/scale,v=(at.y-b.y)/scale;
  if(close(y,v,.01)&&Math.abs(x-u)>.6)horizontal.push([Math.min(x,u),Math.max(x,u),y]);
  if(close(x,u,.01)&&Math.abs(y-v)>.6)vertical.push([Math.min(y,v),Math.max(y,v),x]);
  if(horizontal.length+vertical.length>24000)return {};
 }
 return {horizontal,vertical};
}

function slidingStyle(frame,row,outer,frames){
 const note=row.note;
 // Some schedules omit "glass". Require an explicit sliding assembly
 // plus the plotted leaf count and two inset tall outlines per leaf.
 if(!/\bSLIDING DOOR\b/.test(note)||/\b(?:SOLID|BARN|POCKET|LOUVER\w*|NO|OPAQUE|METAL|WOOD|SHUTTER|CLOSET|STEEL|FLUSH|FIRE)\b/.test(note))return;
 const style=readOpeningStyle('Door',note+' glass');
 const n=Number(/^(\d+)-panel glass sliding door$/.exec(style)?.[1]);
 if(!(n>=2&&n<=12))return;
 const leaves=outer.filter(g=>g.x>=frame.x-.01&&g.right<=frame.right+.01&&close(g.y,frame.y)&&close(g.height,frame.height));
 if(leaves.length!==n)return;
 for(let i=0;i<n;i++){
  const leaf=leaves[i];
  if(!close(leaf.width,frame.width/n)||!close(leaf.x,frame.x+i*frame.width/n))return;
  const panes=frames.filter(g=>g.x>=leaf.x&&g.right<=leaf.right&&g.y>leaf.y+.04&&g.top<leaf.top-.04&&
   g.width>=leaf.width*.55&&g.height>=leaf.height*.7&&close(g.top,g.end));
  if(!panes.some(p=>panes.some(q=>q.x>=p.x&&q.right<=p.right&&q.y>p.y+.01&&q.top<p.top-.01)))return;
 }
 return style;
}

export function frameEvidence(f,kind,same,outer,frames,strokes,sectional,wall){
 const types=same.map(row=>({...row,style:readOpeningStyle(kind,row.note)}));
 const styles=new Set(types.map(r=>r.style));
 let style=styles.size===1?types[0].style:'';
 let reason=style&&style!=='Review'?'Type by size on sheet '+types[0].sheet:'';
 const clear=frames.some(g=>g.x>f.x&&g.right<f.right&&g.y>f.y&&g.top<f.top&&g.end<f.end&&
  g.width>=f.width*.65&&g.height>=f.height*.55);
 if(kind==='Door'&&!style&&types.length===1){
  style=slidingStyle(f,types[0],outer,frames);
  if(style)reason='Sliding schedule on sheet '+types[0].sheet+' and framed leaves in elevation. Glazing inferred.';
 }
 if(kind==='Garage door'&&sectional&&!style){
  if(!types.length)style='Sectional overhead door';
  else if(types.every(t=>/^(?:\d+\s+)?GARAGE DOOR$/.test(t.note))){
   style='Garage door';reason='Garage schedule on sheet '+types[0].sheet+' and repeated panels in elevation';
  }
 }
 let rail;
 if(kind==='Window'&&clear){
  if(!same.length&&f.y>=6.5&&Math.abs(f.top-f.end)>.15&&
    close((f.end-f.top)/f.width,(wall.right-wall.left)/wall.widthFeet,.01)&&
    Math.min(f.top,f.end)>=Math.min(wall.left,wall.right)-.5){
   style='Clerestory window';reason='Tapered glazed frame follows the roof slope in elevation';
  }
  if(style==='Fixed window'&&divider(f,strokes.vertical,true)==='pair'){
   style='2-lite Fixed window';reason+=' and center mullion in elevation';
  }
  if(styles.size===2&&styles.has('Fixed window')&&styles.has('Single-hung window')){
   rail=divider(f,strokes.horizontal,false);
  }
 }
 return {types,style,reason,rail};
}

// Register the floor independently from each marked door. Require one
// dimensioned plan and consistent overall dimensions outside opposite walls.
function floorRegistration(pages,values,front){
 const plans=[];
 for(const page of pages){
  const lines=linesOn(page);
  if(lines.length>4000||lines.filter(l=>l.axis==='x'&&/^(?:(?:MAIN|FIRST|GROUND|1ST) )?FLOOR PLAN$/.test(l.text)).length!==1)continue;
  const scale=drawingScale(lines);
  if(!scale)continue;
  const w=front%2?values.depth:values.width,h=front%2?values.width:values.depth;
  const dims=(axis,n)=>lines.filter(l=>l.axis===axis&&Number.isFinite(l.right)&&close(scheduleFeet(l.text)??-1,n));
  const xs=dims('x',w),ys=dims('y',h);
  if(xs.length<2||ys.length<2)continue;
  const cx=middle(xs[0]),cy=ys[0].y-(ys[0].right-ys[0].x)/2;
  if(xs.some(l=>!close(middle(l),cx,scale))||ys.some(l=>!close(l.y-(l.right-l.x)/2,cy,scale)))continue;
  const left=cx-w*scale/2,top=cy-h*scale/2;
  if(!xs.some(l=>l.y<top)||!xs.some(l=>l.y>top+h*scale)||!ys.some(l=>l.x<left)||!ys.some(l=>l.x>left+w*scale))continue;
  plans.push({sheet:page.number,lines,scale,w,h,left,top});
 }
 return plans.length===1?plans[0]:null;
}

function doorByMark(row,types,plan,side){
 if(!plan||types.length<2||types.some(t=>!t.mark||!t.style||t.style==='Review'||t.kind!==row.kind)||
    new Set(types.map(t=>t.mark)).size!==types.length)return;
 const {left,top,scale,w,h,lines}=plan;
 const matches=[];
 for(const l of lines){
  if(l.axis!=='x'||!Number.isFinite(l.right))continue;
  const x=(middle(l)-left)/scale,y=(l.y-l.height*.4-top)/scale;
  const along=[x,h-y,w-x,y][side],across=[h-y,w-x,y,x][side];
  if(Math.abs(across)>1.25||!close(along,row.offset+row.width/2,Math.min(row.width*.44,1.5)))continue;
  for(const type of types)if(type.mark===l.text)matches.push(type);
 }
 return matches.length===1?matches[0]:null;
}

export function resolveElevationStyles(items,pages,values,sides,front){
 const plan=items.some(t=>t.row.kind==='Door'&&!t.style&&t.types.length>1)
  ?floorRegistration(pages,values,sides.indexOf(front)):null;
 for(const t of items){
  const {row,types}=t;
  if(row.kind==='Door'&&!t.style&&plan){
   const tag=doorByMark(row,types,plan,(sides.indexOf(row.side)-sides.indexOf(front)+4)%4);
   if(tag){
    t.style=tag.style;
    t.reason='Floor mark '+tag.mark+' on sheet '+plan.sheet+' matches schedule on sheet '+tag.sheet;
   }
  }
  if(t.rail&&types.length===2&&types.every(r=>r.count>0)){
   const group=items.filter(u=>u.row.kind==='Window'&&close(row.width,u.row.width)&&close(row.height,u.row.height));
   const fixed=types.find(r=>r.style==='Fixed window'),hung=types.find(r=>r.style==='Single-hung window');
   // An absent rail alone is not proof of a fixed opening. Check the
   // entire group against both quantities and reject incomplete evidence.
   if(group.length===fixed.count+hung.count&&group.filter(u=>u.rail==='pair').length===hung.count&&
     group.filter(u=>u.rail==='none').length===fixed.count){
    const r=t.rail==='pair'?hung:fixed;
    t.style=r.style;t.reason='Elevation rail pattern and matching schedule counts on sheet '+r.sheet;
   }
  }
  row.source=styleReference(t.style,row.source+(t.reason?' · '+t.reason:''));
 }
}

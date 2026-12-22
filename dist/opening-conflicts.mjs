// Only choose between conflicting *descriptions* of an existing opening.
// A type, scale or rough opening alone cannot set the size of a cut.
const near=(a,b,t)=>Math.abs(a-b)<=t;
const mid=line=>(line.x+line.right)/2;

// Normalize a dimension chain to station along the wall and distance from
// it. Require a printed R.O. callout, a dimension rule and two extension
// lines returning to the wall, all on the registered floor plan.
export function confirmedRoughWidth(mark,center,width,ink){
 const {side,plan,registration:f,edge,at}=mark;
 if(!ink||!plan||!(f?.scale>0)||!near(at,center,.25))return false;
 const east=side==='East',scale=f.scale,origin=east?f.y:f.x;
 const wall=(east?f.x:f.y)+edge*scale;
 const labels=plan.lines.filter(l=>l.axis===(east?'y':'x')&&
  near(east?l.y-(l.right-l.x)/2:mid(l),origin+center*scale,.25*scale));
 if(labels.length>80)return false;
 const cross=l=>east?l.x:l.y;
 const ro=labels.filter(l=>/^(?:R\.?\s*O\.?|ROUGH OPENING)$/i.test(l.text.trim()));
 const dims=[];
 for(const label of labels){
  const match=/^(\d{1,2})[′']\s*-?\s*(\d{1,2})[″"]$/.exec(label.text.trim());
  if(!match||+match[2]>=12)continue;
  const y=cross(label),h=label.height;
  if(!ro.some(l=>Math.abs(cross(l)-y)<1.8*h&&Math.abs(cross(l)-y)>.5*h))continue;
  if((y-wall)*(side==='North'?-1:1)<scale)continue;
  dims.push({y,h,size:+match[1]+match[2]/12});
 }
 // A second annotated width at the same station is ambiguous.
 if(dims.length!==1||!near(dims[0].size,width,1e-5))return false;
 const {y,h}=dims[0],a=origin+(center-width/2)*scale,b=a+width*scale;
 const tol=scale/8;
 const witnessed=x=>east
  ?ink.horizontal.some(s=>near(s.y,x,tol)&&near(s.l,wall,scale)&&s.r>=y-h*.4)
  :ink.vertical.some(s=>near(s.x,x,tol)&&(side==='North'
   ?near(s.b,wall,scale)&&s.t<=y+h*.4:near(s.t,wall,scale)&&s.b>=y-h*.4));
 if(!witnessed(a)||!witnessed(b))return false;
 return east
  ?ink.vertical.some(s=>near(s.x,y,h*.6)&&near(s.t,a,scale)&&near(s.b,b,scale))
  :ink.horizontal.some(s=>near(s.y,y,h*.6)&&near(s.l,a,scale)&&near(s.r,b,scale));
}

// Recover a complete two-light frame from a scaled frame-type diagram.
// The outer path wraps around the open door below the transom. Derive
// the clear door and outside frame dimensions independently of the panes.
export function pairedFrame(title,lines,panes,paths){
 if(panes.length!==2||paths.length>100000)return;
 const scales=lines.filter(l=>l.axis==='x'&&l.x>=title.x-title.height&&l.x<=title.right+title.height&&
  l.y>title.y&&l.y<title.y+title.height*2)
  .map(l=>/^(?:SCALE\s*:?\s*)?(\d+)\s*\/\s*(\d+)\s*["″]\s*=\s*1[′'](?:\s*-?\s*0["″])?$/i.exec(l.text.trim())).filter(Boolean);
 if(scales.length!==1)return;
 const unit=6*scales[0][1]/scales[0][2]; // plotted points per inch
 if(!Number.isFinite(unit)||unit<.25||unit>12)return;
 const [a,b]=[...panes].sort((a,b)=>a.l-b.l),gap=b.l-a.r;
 const close=(x,y)=>near(x,y,unit*.35);
 if(!close(a.t,b.t)||!close(a.b,b.b)||!close(a.r-a.l,b.r-b.l)||gap<unit||gap>4*unit)return;
 let detail;
 for(const path of paths){
  if(path.length!==9||path[0].x!==path[8].x||path[0].y!==path[8].y)continue;
  const xs=[...new Set(path.map(p=>p.x))].sort((a,b)=>a-b);
  const ys=[...new Set(path.map(p=>p.y))].sort((a,b)=>a-b);
  if(xs.length!==4||ys.length!==3)continue;
  const [l,left,right,r]=xs,[t,head,base]=ys;
  if(!close(left,a.l)||!close(right,b.r)||!close(left-l,gap)||!close(r-right,gap)||
     !close(a.t-t,gap)||!close(head-a.b,gap))continue;
  const bar=(x1,x2,y)=>path.slice(1).some((p,i)=>p.y===y&&path[i].y===y&&
    Math.min(p.x,path[i].x)===x1&&Math.max(p.x,path[i].x)===x2);
  if(!bar(l,r,t)||!bar(left,right,head)||!bar(l,left,base)||!bar(right,r,base)||
     path.slice(1).some((p,i)=>p.x!==path[i].x&&p.y!==path[i].y))continue;
  if(detail)return; // multiple matching outlines
  detail={doorWidth:(right-left)/unit,doorHeight:(base-head)/unit,
   width:(r-l)/unit,height:(head-t)/unit};
 }
 return detail;
}

// A simplified elevation can omit a mullion. Only restore it for a
// uniquely scheduled, centered pair with the same clear and frame sizes.
export function usePairedFrame(door,opening){
 const d=door.design,q=d?.detail;
 if(!q||!d.mark||!door.schedulePage||!door.pair||!door.frameColumn||
    !/^Paired glazed door\b/.test(door.style)||d.count!==2||
    opening.lights||opening.count!==1)return false;
 return near(q.doorWidth,door.width*12,.5)&&near(q.doorHeight,door.height*12,.5)&&
  near(q.width,opening.width*12,.5)&&near(q.height,opening.height*12,.5)&&
  near(door.start+door.width/2,opening.start+opening.width/2,.5/12);
}

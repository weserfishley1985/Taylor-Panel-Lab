import {FT,project,unproject,area,validPolygon} from './geometry.mjs';

// Survey coordinates below are local feet, positive across and toward the front.
// Return an alternative for review, never a field measurement.
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const median=a=>a.filter(Number.isFinite).sort((a,b)=>a-b)[Math.floor(a.filter(Number.isFinite).length/2)];
const range=(a,b,step=1)=>Array.from({length:Math.max(0,Math.floor((b-a)/step)+1)},(_,i)=>a+i*step);
const round=x=>Math.round(x*2)/2;
const between=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const codes={E:'Eave',R:'Ridge',V:'Valley',H:'Hip',K:'Rake',F:'Flashing'};

// A tight, level photograph of one gable. Vote for two long, oppositely
// sloped edges with a common apex. Require support on both sides.
export function photoRise({width:w,height:h,data}){
 if(!between(w,96,640)||!between(h,36,640)||data?.length!==4*w*h)return null;
 const gray=new Float32Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=(data[4*i]+2*data[4*i+1]+data[4*i+2])/4;
 const energy=new Float32Array(w*h);
 for(let j=2*w;j<gray.length-2*w;j++)energy[j]=Math.min(1,Math.abs(gray[j+2*w]-gray[j-2*w])/55);
 let best=null,other=0;
 const fits=[];
 for(let r=2;r<=14;r+=.25){
  let score=0;
  for(let x=Math.floor(.36*w);x<=.64*w;x+=3){
   for(let y=2;y<h-.27*w*r/12;y+=2){
    let left=0,right=0;
    for(let k=1;k<=24;k++){
     const dx=Math.round(k*w/75),n=x+Math.round(y+dx*r/12)*w;
     left+=energy[n-dx]||0;right+=energy[n+dx]||0;
    }
    score=Math.max(score,Math.min(left,right)/24);
   }
  }
  fits.push({pitch:r,score});
  if(!best||score>best.score)best={pitch:r,score};
 }
 for(const f of fits)if(Math.abs(f.pitch-best.pitch)>1)other=Math.max(other,f.score);
 return best.score>.64&&best.score-other>.11?best:null;
}

function frame(hit,turn){
 const {origin,span,heightGrid:g,photo}=hit.evidence;
 const theta=turn*Math.PI/2,c=Math.round(Math.cos(theta)),s=Math.round(Math.sin(theta));
 const xy=([x,y])=>[(x*c-y*s),(x*s+y*c)];
 const geo=p=>{const [x,y]=xy(p);return unproject({x:x*FT,y:-y*FT},origin)};
 const pts=hit.points.map(p=>{const {x,y}=project(p,origin);return [(x*c-y*s)/FT,(-x*s-y*c)/FT]});
 if(pts.some(([x,y],i)=>{const [a,b]=pts[(i+1)%pts.length];return Math.min(Math.abs(x-a),Math.abs(y-b))>2.5}))return;
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
 const bounds=vs=>[round(Math.min(...vs)),round(Math.max(...vs))];
 const [l,r]=bounds(xs),[t,b]=bounds(ys);
 if(!between(r-l,24,135)||!between(b-t,16,120))return;
 const sample=(a,x,y,ch=0)=>{
  if(!a)return NaN;
  const [u,v]=xy([x,y]),i=Math.floor((.5+u*FT/span)*a.width),j=Math.floor((.5+v*FT/span)*a.height);
  if(i<0||i>=a.width||j<0||j>=a.height)return NaN;
  const k=j*a.width+i;
  return a===g?a.data[k]:a.data[4*k+ch];
 };
 const z=(x,y)=>sample(g,x,y);
 const light=(x,y)=>sample(photo,x,y);
 return {origin,geo,z,light,turn,l,r,t,b,pts};
}

function builder(f,pitch,eave){
 const faces=[],counts={ridge:0,hip:0,valley:0};
 function face(name,points,labels,bearing,rise=pitch,low=eave){
  const edges=Array.from(labels,ch=>codes[ch]);
  if(edges.length!==points.length||!edges.every(Boolean)||!between(low,2,100))throw Error('Invalid survey plane');
  for(const edge of edges)if(edge.toLowerCase() in counts)counts[edge.toLowerCase()]+=.5;
  faces.push({name,id:'survey-'+faces.length,points:points.map(f.geo),edges,bearing:(bearing+90*f.turn)%360,eave:low,pitch:rise});
 }
 function finish(ring,note){
  const footprint=ring.map(f.geo),plan=a=>a.map(p=>project(p,f.origin));
  if(![footprint,...faces.map(v=>v.points)].every(p=>validPolygon(plan(p))))return null;
  if(Math.abs(area(plan(footprint))-faces.reduce((s,v)=>s+area(plan(v.points)),0))>.01)return null;
  if(Object.values(counts).some(n=>!Number.isInteger(n)))return null;
  const all=faces.flatMap(v=>v.edges);
  return {origin:f.origin,footprint,faces,pitch,wallHeight:eave,counts,basis:'proposal',shape:'mixed',
   eaves:all.filter(x=>x==='Eave').length,rakes:all.filter(x=>x==='Rake').length,
   note:note+' Main pitch '+pitch+'/12. Verify projections, pitch and heights before use.'};
 }
 return {face,finish};
}

// Identify separate elevated runs beyond an eave, ignoring isolated returns.
function runs(start,end,ok){
 const out=[];let a=null;
 for(let x=start;x<=end+1;x++){
  if(x<=end&&ok(x)){a??=x;continue}
  if(a!=null&&x-a>=5)out.push([a,x-1]);
  a=null;
 }
 return out;
}
// Fit a common pitch from opposing slopes. Sample several sections
// inside the eaves so vegetation, gutters and a single noisy peak have
// limited influence. Reject sparse support and inconsistent transects.
function pairedRise(f){
 const {l,r,t,b,z}=f,mid=(t+b)/2,run=(b-t)/2;
 const estimates=[];
 for(const x of range(l+(r-l)*.2,r-(r-l)*.2,2)){
  const rows=range(Math.ceil(mid-run*.25),Math.floor(mid+run*.25));
  const peak=Math.max(...rows.map(y=>z(x,y)));
  if(!between(peak,8,24))continue;
  const y=mean(rows.filter(v=>z(x,v)>=peak-.15));
  const pairs=[];
  for(const d of range(Math.ceil(run*.4),Math.floor(run*.7))){
   const left=12*(peak-z(x,y-d))/d,right=12*(peak-z(x,y+d))/d;
   if(between(left,.5,14)&&between(right,.5,14))pairs.push((left+right)/2);
  }
  if(pairs.length>=3)estimates.push(median(pairs));
 }
 const rise=median(estimates);
 if(!between(rise,2,12)||estimates.length<Math.max(5,(r-l)*.15))return null;
 if(estimates.filter(n=>Math.abs(n-rise)<=.75).length<estimates.length*.7)return null;
 return round(rise);
}
function twin(f,photo){
 const {l,r,t:rear,b,z,pts}=f,width=r-l,depth=b-rear;
 if(pts.length!==4||width<1.4*depth||width>3*depth)return;
 const mid=(l+r)/2;
 const center=range(mid-3,mid+3);
 const ridge=median(center.map(x=>z(x,(rear+b)/2)));
 if(!between(ridge,8,23))return;
 const supportRear=range(rear,rear+7).find(y=>median(center.map(x=>z(x,y)))>=ridge*.65);
 if(!Number.isFinite(supportRear))return;
 const measured=pairedRise(f);
 const minFront=measured?Math.max(7,ridge-Math.max(ridge*.25,measured*depth/24)):ridge*.75;
 let front=range(0,6).map(n=>b-n).find(y=>median(center.map(x=>z(x,y)))>=minFront);
 if(!Number.isFinite(front))return;
 const full=range(l+3,r-3,2);
 const inRoof=v=>between(v,7,25);
 if(full.filter(x=>inRoof(z(x,front-3))).length<full.length*.54)return;
 const out=runs(l+2,r-2,x=>inRoof(z(x,b+3)));
 if(out.length!==2)return;
 const [[a,d],[e,h]]=out,gap=e-d;
 if(!between(gap,width*.14,width*.44)||Math.abs((d+e)/2-mid)>width*.1||Math.min(d-a,h-e)<width*.16)return;
 const support=runs(l+1,r-1,x=>between(z(x,b+3),ridge*.55,24));
 if(support.length!==2)return;
 const span=round(Math.min(d-a,h-e,...support.map(([p,q])=>q-p+1)));
 const half=span/2;
 if(!between(span,12,depth*.8))return;
 let end=round(median([d-half,e+half].map(x=>{
  let y=b+3;while(y<b+11&&between(z(x,y),ridge*.6,23))y++;return y-.5;
 })));
 if(!between(end-front,3,10))return;
 // A height threshold inside a sloping plane is not a new eave.
 // When the opposite edge also drifts, preserve the mapped envelope
 // and transfer the measured recess depth rather than translating the roof.
 const t=rear;
 const anchored=supportRear-rear>depth*.12&&end>b;
 if(anchored){
  front-=end-b;
  end=b;
 }
 const pitch=photo?.pitch??measured??4;
 const {face,finish}=builder(f,pitch,10);
 const y=(t+front)/2;
 const ring=[[l,t],[r,t],[r,front]],line=[[r,front]];
 face('Rear slope',[[l,t],[r,t],[r,y],[l,y]],'EKRK',0);
 for(const [u,v] of [[e,e+span],[d-span,d]]){
  const x=(u+v)/2,apex=[x,front-half],ridge=[x,end];
  if(u<=l||v>=r||front-half<=y)return;
  ring.push([v,front],[v,end],[u,end],[u,front]);
  line.push([v,front],apex,[u,front]);
  face('Cross gable left',[[u,front],apex,ridge,[u,end]],'VRKE',270);
  face('Cross gable right',[apex,[v,front],[v,end],ridge],'VEKR',90);
 }
 ring.push([l,front]);
 face('Front slope',[[l,y],[r,y],...line,[l,front]],'RKEVVEVVEK',180);
 return finish(ring,(anchored?'Mapped bounds retained. ':'')+'Two elevated projections. Symmetric gables and outer edges inferred.'+(photo?' Photo pitch.':measured?' Lidar average of opposing slopes. Verify each slope.':' Pitch assumed.'));
}

// Test an inset rear cover against the transverse ridge and the front edge.
// Two independently visible covers and a persistent gable peak are required.
function covered(f,photo){
 const {l,r,t,b,pts,z,light}=f;
 if(pts.length!==8||r-l<1.1*(b-t))return;
 const ys=pts.map(p=>p[1]).sort((a,b)=>a-b);
 const back=round(mean(ys.slice(2,6)));
 if(ys[5]-ys[2]>3||!between(back-t,5,18))return;
 const [u,v]=pts.filter(p=>Math.abs(p[1]-t)<2).map(p=>round(p[0])).sort((a,b)=>a-b);
 if(!(u>l+2&&v<r-2&&v-u>7&&light((u+v)/2,(t+back)/2)>178))return;
 const bands=runs(l+2,r-2,x=>light(x,b-3)>185&&light(x,b-5)>180);
 if(bands.length!==1)return;
 const [a,j]=bands[0];
 if(j-a<8||a<=l+2||j>=r-2)return;


 const peak=(x1,x2,y)=>{
  const candidates=range(x1+2,x2-2);
  const heights=candidates.map(x=>median([z(x,y-1),z(x,y),z(x,y+1)]));
  const max=Math.max(...heights.filter(Number.isFinite));
  const high=candidates.filter((x,i)=>heights[i]>max-.35);
  return {x:mean(high),max};
 };
 const wings=[];
 for(const [min,max,sign] of [[j,r,1],[l,a,-1]]){
  if(!between(max-min,12,34))continue;
  const p=peak(min,max,b-5),q=peak(min,max,b-2);
  if(!between(p.max,8,22)||Math.abs(p.x-q.x)>3||Math.abs(p.x-(min+max)/2)>3.5)continue;
  if(!between(q.max,8,22)||q.max-z(min+1,b-3)<1.1||q.max-z(max-1,b-3)<1.1)continue;
  wings.push(sign);
 }
 if(wings.length!==1)return;
 const flip=wings[0]===-1;
 const L=flip?-r:l,R=flip?-l:r,A=flip?-j:a,J=flip?-a:j,U=flip?-v:u,V=flip?-u:v;
 const profile=range(L+3,A-2).map(x=>{
  let y=b;while(y>b-9&&!between(z(flip?-x:x,y),7,17))y--;return y;
 });
 const front=round(median(profile));
 if(!between(b-front,2,8))return;
 const mid=(front+back)/2,run=(front-back)/2;
 const slopeSamples=range(L+3,A-2).flatMap(x=>[1,-1].map(sign=>{
  const Z=y=>z(flip?-x:x,y);
  return 12*(Z(mid+3*sign)-Z(mid+(run-2)*sign))/(run-5);
 }));
 const pitch=photo?.pitch??round(median(slopeSamples));
 if(!between(pitch,2,9))return;
 const low=round(median(range(u+2,v-2).map(x=>z(x,mid)))-pitch*run/12);
 if(!between(low,6,18))return;
 const coverRise=Math.min(2,pitch/2);
 const attach=front-(b-front)*coverRise/(pitch-coverRise);
 const width=R-J,apex=front-width/2;
 if(apex<=mid+1||width<10||width>30||attach<=apex+1)return;
 const ridge=R-width/2,join=J+front-attach;
 const ctx=flip?{...f,geo:([x,y])=>f.geo([-x,y])}:f;
 const {face,finish}=builder(ctx,pitch,low);
 const P=[ridge,apex],Q=[ridge,b],T=[join,attach];
 face('Rear main',[[L,back],[U,back],[V,back],[R,back],[R,mid],[L,mid]],'EFEKRK',0);
 face('Front main',[[L,mid],[R,mid],[R,front],P,T,[A,attach],[A,front],[L,front]],'RKVVFKEK',180);
 face('Cross gable inner',[P,Q,[J,b],T],'RKVV',flip?90:270);
 face('Cross gable outer',[P,[R,front],[R,b],Q],'VEKR',flip?270:90);
 face('Entry cover',[[A,attach],T,[J,b],[A,b]],'FVEK',180,coverRise,low);
 face('Rear cover',[[U,t],[V,t],[V,back],[U,back]],'EKFK',0,coverRise,low-(back-t)*coverRise/12);
 return finish([[L,back],[U,back],[U,t],[V,t],[V,back],[R,back],[R,b],[A,b],[A,front],[L,front]],
 'Cross gable with two bright covers. Cover pitch assumed '+coverRise+'/12.'+(photo?' Photo pitch.':' Lidar pitch.'));
}
export function surveyDraft(hit,photo=null){
 try{return reviewSurvey(hit,photo)}catch{return null}
}
function reviewSurvey(hit,photo){
 if(!hit?.inside||!hit.evidence?.heightGrid||hit.tuning||hit.tuned)return null;
 // Added side returns may hide the original courtyard topology.
 if(hit.originalPoints?.length===8&&hit.points.length>8&&hit.originalPick?.inside){
  const original={...hit,points:hit.originalPoints,originalPoints:null};
  const steps=[];
  for(let turn=0;turn<4;turn++){
   const f=frame(original,turn);
   const candidate=f&&courtyard(f,photo);
   if(candidate)steps.push(candidate);
  }
  if(steps.length===1)return steps[0];
 }
 if(hit.points.length>12)return null;
  const candidates=[];
  for(let turn=0;turn<4;turn++){
   const f=frame(hit,turn);
   if(!f)continue;
   const model=twin(f,photo)||covered(f,photo)||courtyard(f,photo);
   if(model)candidates.push(model);
  }
  return candidates.length===1?candidates[0]:null;
}

// A recessed courtyard between unequal wings. Require a height break along
// the ridge and a second, independently visible projection on the long wing.
function courtyard(f,photo){
 const {l,r,t,b,pts,z,light}=f;
 if(pts.length!==8||!f.origin)return;
 const pairs=pts.slice().sort((a,b)=>a[1]-b[1]);
 for(let i=0;i<8;i+=2)if(Math.abs(pairs[i][1]-pairs[i+1][1])>2)return;
 const level=i=>round(mean([pairs[i][1],pairs[i+1][1]]));
 const notch=level(2),short=level(4),top=level(0);
 const [inner,seam]=pairs.slice(2,4).map(p=>round(p[0])).sort((a,b)=>a-b);
 const west=round(mean([Math.min(pairs[0][0],pairs[1][0]),Math.min(pairs[6][0],pairs[7][0])]));
 if(Math.abs(Math.max(pairs[6][0],pairs[7][0])-inner)>2||Math.abs(Math.min(pairs[4][0],pairs[5][0])-seam)>2)return;
 const a=(notch-top)/2,w=(inner-west)/2,k=(r-seam)/2;
 if(!(b-short>10&&short-notch>5&&seam-inner>6&&w>6&&w<a&&k>a&&short-top>2*k+2&&a>8&&k<22))return;
 const y=top+a;
 const heights=range(west+a,seam-5).map(x=>z(x,y));
 const hi=median(heights),lo=median(range(seam+3,r-k).map(x=>z(x,top+k)));
 // Compare parallel strips below the ridge. Raster smoothing at the
 // crest can hide a step and bias pitch down on both wings.
 const strips=range(2,Math.floor(a*.7),2).map(offset=>{
  const row=top+offset;
  const upper=median(range(west+a,seam-4).map(x=>z(x,row)));
  const lower=median(range(seam+4,r-k).map(x=>z(x,row)));
  return {offset,upper,lower};
 });
 const step=median(strips.map(v=>v.upper-v.lower));
 if(!between(hi-lo,.2,4)||!between(lo,8,24)||!between(step,.75,4)||
    strips.filter(v=>Math.abs(v.upper-v.lower-step)<.65).length<3)return;
 const scan=range(short-1,b-5);
 const depth=round(median(scan.map(row=>{
  const inside=light(west+5,row);
  if(!between(inside,65,190)||!between(z(west-2,row),7,hi+2))return NaN;
  let d=0;
  while(d<12&&Math.abs(light(west-d,row)-inside)<32)d++;
  return d;
 })));
 if(!between(depth,3,10))return;
 const start=scan.find(row=>range(row,row+4).every(v=>Math.abs(light(west-depth/2,v)-light(west+5,v))<32));
 if(!Number.isFinite(start))return;
 const d=(b-start)/2,outer=west-depth;
 if(!(d>w&&d<w+depth/2&&start>notch))return;
 const gradients=strips.flatMap((v,i)=>strips.slice(i+1).flatMap(q=>
  ['upper','lower'].map(key=>12*(q[key]-v[key])/(q.offset-v.offset))));
 const slope=photo?.pitch??round(median(gradients));
 if(!between(slope,2,8))return;
 const upper=round(median(strips.map(v=>v.upper-v.offset*slope/12))),lower=round(upper-step);
 if(upper<=lower||lower<5)return;
 const {face,finish}=builder(f,slope,upper);
 const A=[west,top],B=[r,top],C=[r,short],D=[seam,short],E=[seam,notch],F=[inner,notch],
 G=[inner,b],H=[outer,b],I=[outer,start],J=[west,start],K=[west+a,y],L=[seam,y],
 M=[r-k,top+k],N=[r-k,short-k],O=[west+w,notch-w],P=[west+w,start+w],Q=[inner-d,b-d],
 R=[outer+d,b-d],T=[seam,top],V=[seam,top+k],W=[seam,top+2*k];
 face('Upper rear',[A,T,L,K],'EKRH',0);
 face('Upper entry',[E,F,O,K,L],'EVHRK',180);
 face('Courtyard slope',[F,G,Q,P,O],'EHHRV',90);
 face('Long wing hip',[G,H,R,Q],'EHRH',180);
 face('Return hip',[H,I,R],'EHH',270);
 face('Return slope',[I,J,P,Q,R],'EVHRH',0);
 face('Outer slope',[J,A,K,O,P],'EHHRV',270);
 face('Lower rear',[T,B,M,V],'EHRF',0,slope,lower);
 face('Lower return',[V,M,W],'RVF',180,slope,lower);
 face('Inner hip',[D,W,M,N],'EVRH',270,slope,lower);
 face('Short wing hip',[C,D,N],'EHH',180,slope,lower);
 face('Outer hip',[B,C,N,M],'EHRH',90,slope,lower);
 return finish([A,B,C,D,E,F,G,H,I,J],(photo?'Photo pitch. ':'Lidar pitch. ')+'Possible height step and side return. Lower eaves '+lower+' ft. Check wall flashing and the roof break.');
}

import { clamp, lerp } from './core.js?v=5';

export const BPM=172;
export const TOTAL_BEATS=64;
const TAU=Math.PI*2;
const wrap=t=>((t%TOTAL_BEATS)+TOTAL_BEATS)%TOTAL_BEATS;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};

export const SECTIONS=[
 {start:0,name:'Opening steps'},
 {start:8,name:'Point and sweep'},
 {start:16,name:'Hip sway'},
 {start:24,name:'Circle and point'},
 {start:32,name:'Reach and gather'},
 {start:40,name:'Hands up'},
 {start:48,name:'Lean and point'},
 {start:56,name:'Cross and finish'},
];

// Arm poses described for the character's left arm; right arm mirrors x.
const A={
 hip:[[20,4,13],[1,-.2,.05],[-.65,.1,-.75],'open'],
 head:[[9,-1,91],[1,.05,.25],[-.85,.05,.3],'open'],
 up:[[33,10,92],[1,-.1,0],[.38,.16,.91],'point',[1,-.55,0]],
 vee:[[46,2,87],[1,-.2,-.1],[.57,0,1],'open'],
 side:[[69,3,46],[0,-.4,-1],[1,0,.02],'open'],
 low:[[53,5,18],[.3,-.5,-1],[.8,0,-.6],'open'],
 down:[[23,4,-5],[.6,-.6,-.2],[0,.05,-1],'open'],
 fist:[[25,13,48],[1,-.2,-.8],[0,.1,1],'fist'],
 shoulder:[[32,7,66],[1,-.1,-.7],[.1,.1,1],'fist'],
 face:[[22,12,76],[1,-.1,-.6],[-.1,0,1],'open'],
 wave:[[43,6,73],[1,-.1,-.5],[.25,0,1],'open'],
 forward:[[38,32,47],[1,-.2,-.7],[1,.12,.20],'point',[0,0,1]],
 offer:[[12,39,35],[.8,-.2,-.8],[0,1,-.25],'open'],
 back:[[25,-12,27],[.7,-.5,-.5],[0,-.2,-1],'fist'],
 run:[[28,22,57],[.8,-.2,-1],[0,.4,1],'fist'],
};

function arm(spec,side){
 let a=typeof spec==='string'?A[spec]:spec;
 if(!a)throw new Error('Unknown arm '+spec);
 // Custom poses are given directly in absolute character coordinates.
 if(typeof spec!=='string')return {p:a[0],e:a[1],d:a[2],g:a[3]||'open',thumb:a[4]};
 const m=v=>[v[0]*side,v[1],v[2]];
 return {p:m(a[0]),e:m(a[1]),d:m(a[2]),g:a[3],thumb:a[4]?m(a[4]):undefined};
}
const Rcross=[[33,25,47],[-.35,.85,-.45],[1,.05,.08],'point',[-.0,.25,1]];
const Rover=[[2,23,93],[-.5,0,1],[.35,.05,1],'open'];
const Rupper=[[-43,8,86],[-.7,-.2,.5],[-.65,0,.8],'open'];
const Lcross=[[-10,22,43],[1,-.1,-.5],[-.65,.1,.75],'open'];
const Rcross2=[[10,25,43],[-1,-.1,-.5],[.65,.1,.75],'open'];

const keys=[];
function k(t,l,r,o={}){
 keys.push({t,l:arm(l,1),r:arm(r,-1),
   yaw:o.yaw||0,twist:o.twist||0,lean:o.lean||0,bend:o.bend||0,
   headTilt:o.tilt||0,headYaw:o.look||0,headNod:o.nod||0,
   drop:o.drop??3.5,expr:o.expr||'smile'});
}

// Opening: hand on head, running in place, crossing step.
k(0,'head','hip',{tilt:-.10,lean:.04});

k(1,[
 [43,18,73],[.5,-.6,-.7],[.5,.2,1],'open'
],[
 [-43,18,73],[-.5,-.6,-.7],[-.5,.2,1],'open'
],{twist:.08,tilt:.05});
k(2,[
 [48,18,24],[1,-.3,-.5],[.7,.2,-.7],'open'
],[
 [-48,18,24],[-1,-.3,-.5],[-.7,.2,-.7],'open'
],{twist:-.08,tilt:-.05});
k(3,'side','side',{twist:.08,tilt:.05});
k(4,'side','side',{lean:.05});
k(5,'shoulder','shoulder',{lean:-.06,tilt:.10});
k(6,'low','low',{lean:.06,tilt:-.1});
k(7,Lcross,Rcross2,{drop:5});

// Signature introduction: up, across, over the face, out to the side.
k(8,'hip','up',{lean:-.08,tilt:.12,look:-.08});
k(10,'hip',Rcross,{twist:-.30,look:-.18,lean:.08,tilt:-.10});
k(11.3,'hip',Rover,{twist:.12,look:.10,tilt:-.04});
k(12.6,'hip',Rupper,{twist:.02,tilt:.06});
k(14,'hip','side',{twist:.12,lean:.10,tilt:.12,look:.10});
k(15,'hip','side',{twist:-.12,lean:.07,tilt:.08,look:-.08});

// Chorus: both hands on hips, alternating hip shifts.
k(16,'hip','hip',{lean:-.13,tilt:.10,twist:.08});
k(18,'hip','hip',{lean:.13,tilt:-.10,twist:-.08});
k(20,'hip','hip',{lean:-.15,tilt:.12,twist:.10,drop:6.5});
k(22,'hip','hip',{lean:.13,tilt:-.12,twist:-.10,drop:5});

// Right hand circles in front, flicks outward, then points.
k(24,'hip',[[-30,17,68],[-1,-.2,-.6],[0,.1,1],'open'],{tilt:.06});
k(25,'hip',[[-8,23,75],[-1,-.2,-.4],[.2,.2,1],'open']);
k(26,'hip',[[0,25,55],[-1,-.2,-.6],[.5,.4,.3],'open']);
k(27,'hip',[[-25,23,32],[-1,-.2,-.5],[-.3,.5,-.5],'fist'],{drop:5});
k(28,'hip','side',{lean:.09,tilt:.1});
k(29,'hip','fist',{lean:.02});
k(30,'hip','wave',{lean:.09,tilt:.12});
k(31,'hip','forward',{bend:.08,twist:-.08,nod:-.03,expr:'wink'});

// Stretch wide, draw in, and shake hands beside the face.
k(32,'side','side',{tilt:-.06});
k(34,'side','side',{tilt:.06,drop:5});
k(36,'wave','wave',{drop:3});
k(37.5,'face',[[-5,20,79],[-1,-.1,-.5],[.1,0,1],'open'],{lean:.07,tilt:-.12});
const cheek=s=>[
 [[20+s,15,77],[1,-.1,-.5],[-.15,.1,1],'open'],
 [[-4+s,20,79],[-1,-.1,-.5],[-.1,.1,1],'open']
];
for(let j=0;j<4;j++){
 const [l,r]=cheek(j%2?3:-3);
 k(38+j*.5,l,r,{lean:.07,tilt:-.12,drop:j%2?4.5:3.5});
}

// Side steps with opening overhead arms and closing fists.
k(40,'fist','fist',{lean:-.08,drop:5});
k(42,'vee','vee',{lean:.08,tilt:-.08,drop:2.5});
k(44,'fist','fist',{lean:-.08,drop:5});
k(46,'vee','vee',{lean:.08,tilt:.08,drop:2.5});

// Alternating reach, forward lean, and pointing.
k(48,'face','forward',{twist:-.15,lean:.08,tilt:.08});
k(50,'forward','face',{twist:.15,lean:-.08,tilt:-.08});
k(52,'offer','offer',{bend:.28,drop:7,nod:-.18,tilt:.04});
k(54,'hip',[[-68,8,56],[-.5,-.3,-1],[-1,.1,.2],'point',[0,.3,1]],{twist:-.15,lean:.08,tilt:.1});
k(55,[[68,8,56],[.5,-.3,-1],[1,.1,.2],'point',[0,.3,1]],'hip',{twist:.15,lean:-.08,tilt:-.1});

// Cross, open, finish in the opening pose.
k(56,Lcross,Rcross2,{drop:5,tilt:.05});
k(58,'vee','vee',{drop:2.5,tilt:-.06});
k(60,'head','hip',{tilt:-.12,lean:.05,expr:'wink'});
k(62,'head','hip',{tilt:-.13,lean:.04,expr:'wink'});
k(63,'head','hip',{tilt:-.10,lean:.04});

// Each foot remains planted between distinct, lifted steps.
const feet={L:[],R:[]};
const rootKeys=[{t:0,x:0}];
let cur={L:[8,0],R:[-8,0]};
function step(side,start,end,x,y=0,h=4.5){
 const to=[x,y];
 feet[side].push({start,end,from:[...cur[side]],to,h});
 cur[side]=to;
}
// Jogging in place.
for(let i=0;i<3;i++){
 step(i%2?'R':'L',.7+i,1.7+i,i%2?-8:8,i%2?-1:1,6);
}
// Restore neutral feet before traveling.
for(const s of ['L','R']){
 if(cur[s][1]!==0)step(s,3.7,4.0,cur[s][0],0,1);
}

function travel(t,center,width=9){
 // Lead with the foot on the side of travel; follow with the other.
 const prev=(cur.L[0]+cur.R[0])/2;
 const lead=center>prev?'L':'R';
 const follow=lead==='L'?'R':'L';
 if(Math.abs(center-prev)<.01)return;
 step(lead,t,t+1,center+(lead===1?0:0)+(lead==='L'?width:-width),0,4.2);
 step(follow,t+1,t+2,center+(follow==='L'?width:-width),0,3.2);
}
travel(4,-6);
travel(6,0);

// Chorus footwork.
travel(16,5);
travel(18,-3);
travel(20,4);
travel(22,0);

// Small alternating taps while circling the arm.
step('R',24.5,25.5,-13,3,3.5);
step('R',25.5,26.5,-8,0,3);
step('L',28.5,29.5,13,3,3.5);
step('L',29.5,30.5,8,0,3);

// Widen stance as arms open, then close as hands gather.
step('L',31.2,32.2,14,0,4);
step('R',32.2,33.2,-14,0,4);
step('L',35.5,36.5,8,0,3);
step('R',36.5,37.5,-8,0,3);

travel(40,-6);
travel(42,0);
travel(44,6);
travel(46,0);

// Step out, switch, return.
step('R',47.2,48.2,-16,2,5);
step('L',49.2,50.2,16,2,5);
step('R',51,52,-12,-1,3);
step('L',53,54,8,0,3);
step('R',54,55,-8,0,3);

// Final small tapping steps.
step('L',56.5,57.5,11,0,3);
step('L',57.5,58.5,8,0,3);

function footAt(side,t){
 let pos=side==='L'?[8,0]:[-8,0];
 for(const e of feet[side]){
   if(t<e.start)break;
   if(t<e.end){
     const u=(t-e.start)/(e.end-e.start),q=smooth(u);
     return [lerp(e.from[0],e.to[0],q),lerp(e.from[1],e.to[1],q),Math.sin(Math.PI*u)*e.h];
   }
   pos=e.to;
 }
 return [pos[0],pos[1],0];
}

// Periodic smoothing creates a continuous weight shift.
const rootGrid=[];
for(let i=0;i<256;i++){
 const t=i/256*TOTAL_BEATS;
 let sum=0,ws=0;
 for(let j=-12;j<=12;j++){
   const o=j/6,w=Math.exp(-o*o/2);
   const tt=wrap(t+o);
   sum+=w*(footAt('L',tt)[0]+footAt('R',tt)[0])*.5;ws+=w;
 }
 rootGrid.push(sum/ws*.85);
}
function rootAt(t){
 const f=wrap(t)/TOTAL_BEATS*256,i=Math.floor(f);
 return lerp(rootGrid[i],rootGrid[(i+1)%256],f-i);
}

function interp(a,b,u){
 if(Array.isArray(a))return a.map((v,i)=>lerp(v,b[i],u));
 return lerp(a,b,u);
}
const scalar=['yaw','twist','lean','bend','headTilt','headYaw','headNod','drop'];

export function sampleDance(beat){
 const t=wrap(beat);
 let i=0;
 while(i<keys.length-1&&keys[i+1].t<=t)i++;
 const a=keys[i],b=keys[(i+1)%keys.length];
 const end=i===keys.length-1?TOTAL_BEATS:b.t;
 const u=clamp((t-a.t)/(end-a.t));
 // Arrive on the beat, with a short relaxed accent before the next movement.
 const q=smooth(clamp((u-.10)/.90));

 const p={};
 for(const f of scalar)p[f]=interp(a[f],b[f],q);
 for(const [s,n] of [['L','l'],['R','r']]){
   p['hand'+s]=interp(a[n].p,b[n].p,q);
   p['elbow'+s]=interp(a[n].e,b[n].e,q);
   const d=interp(a[n].d,b[n].d,q);
   p['dir'+s]=Math.hypot(...d)>.15?d:[...b[n].d];
   p['gesture'+s]=(q<.5?a[n].g:b[n].g);
   p['thumb'+s]=a[n].thumb&&b[n].thumb?interp(a[n].thumb,b[n].thumb,q):(a[n].thumb||b[n].thumb||null);
   p['foot'+s]=footAt(s,t);
 }
 p.x=rootAt(t);
 p.y=0;
 p.jump=0;

 // Soft continuous bounce: lowest on every second beat.
 const bounce=.5+.5*Math.cos(Math.PI*t);
 p.drop=p.drop+1.25*bounce;
 // Small secondary head motion.
 p.headYaw+=Math.sin(t/TOTAL_BEATS*TAU*16)*.025;
 p.headTilt+=-p.lean*.35;
 p.expr=q<.5?a.expr:b.expr;
 return p;
}

import {HEAD_SCALE,D,V,I,mm,mv,rx,ry,rz,orient,basis,ik,clamp,lerp} from './core.js?v=5';
import {sampleDance,TOTAL_BEATS} from './dance.js?v=5';

const TAU=Math.PI*2;
const add=V.add,sub=V.sub;

export function buildRig(beat){
 beat=((beat%TOTAL_BEATS)+TOTAL_BEATS)%TOTAL_BEATS;
 const p=sampleDance(beat);
 const out=[];
 const put=(name,M,pos)=>out.push({name,M,p:pos});
 const body=orient(p.yaw||0,(p.lean||0)*.45,(p.bend||0)*.25);
 const torso=orient((p.yaw||0)+(p.twist||0),p.lean||0,p.bend||0);
 const pelvis=[p.x||0,p.y||0,D.pelvisZ-(p.drop||0)*.23+(p.jump||0)];
 const T=v=>add(pelvis,mv(torso,v));
 put('pelvis',body,pelvis);
 put('torso',torso,pelvis);

 // Periodic secondary motion, deterministic when scrubbing.
 const prev=sampleDance((beat-.65+TOTAL_BEATS)%TOTAL_BEATS);
 const prev2=sampleDance((beat-1.35+TOTAL_BEATS)%TOTAL_BEATS);
 const inv=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
 const lagWorld=[
   ((prev.x||0)-(p.x||0))*.65+((prev2.x||0)-(p.x||0))*.35,
   ((prev.y||0)-(p.y||0))*.65+((prev2.y||0)-(p.y||0))*.35,
   ((prev.drop||0)-(p.drop||0))*.6-((prev.jump||0)-(p.jump||0))*.6
 ];
 const lag=mv(inv(torso),lagWorld);
 const phase=beat/TOTAL_BEATS*TAU;
 const flutter=Math.sin(phase*12);

 const head=mm(torso,orient(p.headYaw||0,p.headTilt||0,p.headNod||0));
 const headPos=T([0,0,D.headBase]);
 put('neck',torso,T([0,0,46]));
 const blinkCycle=beat%16;
 const blinking=blinkCycle>14.9&&blinkCycle<15.45;
 put(p.expr==='wink'?'headWink':blinking?'headBlink':'head',head,headPos);
 put('hairBack',mm(head,orient(0,clamp(-lag[0]*.012,-.12,.12),clamp(lag[1]*.01,-.1,.1))),headPos);

 for(const side of [1,-1]){
   const s=side===1?'L':'R';
   put('lock'+s,mm(head,orient(0,clamp(-lag[0]*.018+side*.015*flutter,-.18,.18),clamp(lag[1]*.012,-.12,.12))),headPos);
 }

 // High ponytail: three linked segments.
 let hp=add(headPos,mv(head,V.mul([-12,-11,29],HEAD_SCALE)));
 for(let k=0;k<3;k++){
   const delayed=sampleDance((beat-.4*(k+1)+TOTAL_BEATS)%TOTAL_BEATS);
   const dl=mv(inv(torso),[(delayed.x||0)-(p.x||0),(delayed.y||0)-(p.y||0),0]);
   const turn=((delayed.yaw||0)+(delayed.twist||0))-((p.yaw||0)+(p.twist||0));
   const turnWrap=Math.atan2(Math.sin(turn),Math.cos(turn));
   const lean=clamp(-dl[0]*.035-turnWrap*.32+Math.sin(phase*8-k*.8)*.055,-(.38+k*.08),.38+k*.08);
   const bend=-.20-k*.015 + clamp(dl[1]*.025+((delayed.drop||0)-(p.drop||0))*.012,-.18,.18);
   // High ponytail sweeping out to the character's right.
   const sideLean=[-.95,-.48,-.18][k]+lean+(p.lean||0)*.35;
   const back=[-.35,-.18,-.08][k];
   const localDir=[Math.sin(sideLean),back,-Math.cos(sideLean)];
   const bodyYaw=rz((p.yaw||0)+(p.twist||0)+(p.headYaw||0)*.6);
   const hm=basis(mv(bodyYaw,V.norm(localDir)),mv(bodyYaw,[0,1,0]));
   put('ponytail'+(k+1),hm,hp);
   hp=add(hp,mv(hm,[0,0,-D.ponytailSeg]));
 }

 for(const side of [1,-1]){
   const s=side===1?'L':'R';
   const shoulder=T([side*D.shoulderX,0,D.shoulderZ]);
   // Retarget gestures near the face and head to the smaller adult head.
   const original=p['hand'+s];
   const headWeight=(1-clamp((Math.abs(original[0])-27)/15))*clamp((original[2]-57)/12);
   const headTarget=[original[0]*HEAD_SCALE,original[1]*.9,D.headBase+(original[2]-53)*HEAD_SCALE];
   let adjusted=V.lerp(original,headTarget,headWeight);
   // Keep hands resting on the hips just outside the skirt waist.
   const hipW=(1-clamp((Math.abs(original[0])-22)/5))*clamp((original[2]-2)/4)*(1-clamp((original[2]-18)/7));
   adjusted=[adjusted[0]+side*2.8*hipW,adjusted[1]+1.0*hipW,adjusted[2]];
   const target=T(adjusted);
   const pole=mv(torso,p['elbow'+s]||[side*.8,-.35,-.6]);
   const arm=ik(shoulder,target,D.upperArm,D.foreArm,pole);
   const front=mv(torso,[0,1,0]);
   put('upperArm'+s,basis(sub(arm.mid,shoulder),front),shoulder);
   const fore=basis(sub(arm.end,arm.mid),front);
   put('foreArm'+s,fore,arm.mid);

   const hd=p['dir'+s];
   let hdir;
   const natural=V.norm(sub(arm.end,arm.mid));
   if(hd){
     // Blend toward an explicit gesture direction.
     const explicit=V.norm(mv(torso,hd));
     hdir=V.norm(V.lerp(natural,explicit,.82));
   }else hdir=natural;
   let hM=basis(hdir,front);
   if(p['gesture'+s]==='point'){
     // Keep the index/thumb edge outward when raised and upward for
     // horizontal points, turning the palm slightly so the thumb reads in depth.
     const hint=mv(torso,p['thumb'+s]||[side,0,1]);
     const zz=V.mul(hdir,-1);
     let lateral=V.sub(hint,V.mul(hdir,V.dot(hint,hdir)));
     if(V.len(lateral)<.05)lateral=mv(hM,[side,0,0]);
     lateral=V.norm(lateral);
     const xx=V.mul(lateral,side);
     const yy=V.cross(zz,xx);
     hM=[xx[0],yy[0],zz[0],xx[1],yy[1],zz[1],xx[2],yy[2],zz[2]];
   }
   put('hand'+s+'_'+(p['gesture'+s]||'open'),hM,arm.mid&&arm.end);

   const hip=add(pelvis,mv(body,[side*D.hipX,0,-1]));
   const f=p['foot'+s];
   const yawM=rz(p.yaw||0);
   // Feet are expressed in world space so planted steps don't drift with torso twist.
   const foot=[f[0],f[1],D.ankle+Math.max(0,f[2])+(p.jump||0)];
   const kneePole=mv(yawM,[side*.13,1,0]);
   const leg=ik(hip,foot,D.thigh,D.shin,kneePole);
   put('thigh'+s,basis(sub(leg.mid,hip),mv(yawM,[0,1,0])),hip);
   put('shin'+s,basis(sub(leg.end,leg.mid),mv(yawM,[0,1,0])),leg.mid);
   const footYaw=(p.yaw||0)+side*.13+(p['footYaw'+s]||0);
   put('foot'+s,orient(footYaw,0,(f[2]>1?-.12:0)),leg.end);
 }

 const skirtM=orient((p.yaw||0)+(p.twist||0)*.35,
   (p.lean||0)*.35+clamp(-lag[0]*.018,-.14,.14),
   (p.bend||0)*.2+clamp(lag[1]*.015,-.12,.12));
 put('skirt',skirtM,add(pelvis,mv(body,[0,0,8])));
 return {instances:out,pose:p,pelvis};
}

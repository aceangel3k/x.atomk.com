import { createVolume, createStage, drawVolumeInverse, makeLight, packRgba } from './vendor/ply2d/index.js?v=5';

// x: screen right (character's left), y: toward viewer (character's front), z: up.
export const D = {
  hipX: 8.0, thigh: 45, shin: 44, ankle: 8, pelvisZ: 97.8,
  shoulderX: 18, shoulderZ: 45, upperArm: 27, foreArm: 26,
  headBase: 57, ponytailSeg: 17 * .76,
};

export const HEAD_SCALE=.76;
export const clamp = (v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const lerp = (a,b,t)=>a+(b-a)*t;
export const mixColor = (a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
export function hex(h){ const n=parseInt(h.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }
export const V={
 add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],
 sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],
 mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],
 dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
 cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
 len:a=>Math.hypot(a[0],a[1],a[2]),
 norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];},
 lerp:(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)],
};
export const I=[1,0,0,0,1,0,0,0,1];
export function mm(a,b){const o=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[i*3+j]=a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j];return o;}
export const mv=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
export const rx=a=>{const c=Math.cos(a),s=Math.sin(a);return [1,0,0,0,c,-s,0,s,c];};
export const ry=a=>{const c=Math.cos(a),s=Math.sin(a);return [c,0,s,0,1,0,-s,0,c];};
export const rz=a=>{const c=Math.cos(a),s=Math.sin(a);return [c,-s,0,s,c,0,0,0,1];};
export const orient=(yaw=0,lean=0,bend=0)=>mm(rz(yaw),mm(ry(lean),rx(-bend)));
export function basis(dir,front=[0,1,0]){
 const z=V.norm(V.mul(dir,-1));
 let y=V.sub(front,V.mul(z,V.dot(front,z)));
 if(V.len(y)<.001){const f=Math.abs(z[0])<.8?[1,0,0]:[0,0,1];y=V.sub(f,V.mul(z,V.dot(f,z)));}
 y=V.norm(y);const x=V.cross(y,z);
 return [x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]];
}
export function ik(a,target,l1,l2,pole){
 let delta=V.sub(target,a), d=V.len(delta);
 if(d<1e-6){delta=[0,0,-1];d=1e-6;}
 const dir=V.norm(delta);
 const dist=clamp(d,Math.abs(l1-l2)+.1,l1+l2-.05);
 const end=V.add(a,V.mul(dir,dist));
 const along=(l1*l1-l2*l2+dist*dist)/(2*dist);
 const h=Math.sqrt(Math.max(0,l1*l1-along*along));
 let p=V.sub(pole,V.mul(dir,V.dot(pole,dir)));
 if(V.len(p)<.001)p=V.cross(dir,Math.abs(dir[1])<.8?[0,1,0]:[1,0,0]);
 p=V.norm(p);
 return {mid:V.add(a,V.add(V.mul(dir,along),V.mul(p,h))),end};
}

// Implicit modeling. Each function returns signed distance; negative is inside.
export const sdf={
 ell(x,y,z,cx,cy,cz,a,b,c){
   const X=(x-cx)/a,Y=(y-cy)/b,Z=(z-cz)/c;
   const k0=Math.sqrt(X*X+Y*Y+Z*Z);
   if(k0<1e-6)return -Math.min(a,b,c);
   const k1=Math.sqrt(X*X/(a*a)+Y*Y/(b*b)+Z*Z/(c*c));
   return k0*(k0-1)/k1;
 },
 cap(x,y,z,a,b,r1,r2=r1,flat=1){
   const px=x-a[0],py=(y-a[1])/flat,pz=z-a[2];
   const bx=b[0]-a[0],by=(b[1]-a[1])/flat,bz=b[2]-a[2];
   const t=clamp((px*bx+py*by+pz*bz)/(bx*bx+by*by+bz*bz||1));
   return Math.hypot(px-bx*t,py-by*t,pz-bz*t)*Math.min(1,flat)-lerp(r1,r2,t);
 },
 chain(x,y,z,pts,rs,flat=1){
   let d=Infinity;
   for(let i=0;i<pts.length-1;i++)d=Math.min(d,sdf.cap(x,y,z,pts[i],pts[i+1],rs[i],rs[i+1],flat));
   return d;
 },
 union(a,b,k=1.5){const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;},
 sub(a,b){return Math.max(a,-b);},
};

// field(x,y,z): distance. paint(x,y,z): [r,g,b] or {c:[r,g,b], e:true}.
// Quantize colors to keep a coherent pixel-art palette and control memory.
export const RES=1.5;
export function sculpt(name,min,max,field,paint,scale=1){
 const R=RES;
 if(/^(head|hairBack|lock|ponytail)/.test(name))scale=HEAD_SCALE;
 const w=Math.ceil((max[0]-min[0])*R*scale)+1,l=Math.ceil((max[1]-min[1])*R*scale)+1,h=Math.ceil((max[2]-min[2])*R*scale)+1;
 const vol=createVolume(w,l,h);
 for(let k=0;k<h;k++)for(let j=0;j<l;j++)for(let i=0;i<w;i++){
   const x=i/(R*scale)+min[0],y=j/(R*scale)+min[1],z=k/(R*scale)+min[2];
   if(field(x,y,z)<=0){
     let c=paint(x,y,z),e=false;
     if(!Array.isArray(c)){e=!!c.e;c=c.c;}
     const q=c.map(v=>clamp(Math.round(v/5)*5,0,255));
     vol.set(i,j,k,q,0,e);
   }
 }
 const pv=[-min[0]*R*scale,-min[1]*R*scale,-min[2]*R*scale];
 return {name,vol:vol.build({normals:true,name,pivot:pv}),pivot:pv};
}

export function createRenderer(){
 const aw=Math.round(240*RES),ah=Math.round(270*RES);
 const stage=createStage(aw,ah);
 const canvas=document.createElement('canvas');canvas.width=aw;canvas.height=ah;
 const ctx=canvas.getContext('2d');
 const img=ctx.createImageData(aw,ah);
 const originX=120*RES,originY=246*RES;

 function render(parts,instances,opts={}){
   const yaw=opts.yaw||0, squash=opts.squash??.27;
   const lift=Math.sqrt(1-squash*squash);
   const C=rz(yaw);
   const light=makeLight([-.48,.62,.68],squash,{ambient:1,emissiveBoost:1});
   stage.clear(0);
   const spread=opts.spread||0;
   let id=0;
   for(const ins of instances){
     if(!ins)continue;
     const part=parts[ins.name];
     if(!part)throw new Error('Missing character part: '+ins.name);
     id++;
     const M=mm(C,ins.M||I);
     let p=V.mul(mv(C,ins.p),RES);
     if(spread)p=[p[0],p[1],p[2]*(1+spread*.16)];
     const off=mv(M,part.pivot);
     const shade=(r,g,b,nx,ny,nz,mat,emi)=>{
       if(emi)return packRgba(r,g,b);
       const n=nx*light.lx+ny*light.ly+nz*light.lz;
       // Soft anime shading with warm light and cool violet shadows.
       const t=clamp((n+.75)/1.65);
       const s=.76+.29*t;
       const dark=(1-t)*.10;
       return packRgba(
         clamp(Math.round(r*s+dark*30),0,255),
         clamp(Math.round(g*s+dark*5),0,255),
         clamp(Math.round(b*s+dark*40),0,255));
     };
     drawVolumeInverse(stage,part.vol,{
       M,bx:p[0]-off[0],by:p[1]-off[1],bz:p[2]-off[2],partId:id,
     },{originX,originY,squash,lift,light,shadeFn:shade});
   }
   // Custom outlines: dark outer contour and softer internal separation.
   const src=stage.buf32.slice(), zb=stage.zBuf, ids=stage.idBuf;
   const out=new Uint32Array(img.data.buffer);
   out.set(src);
   for(let y=1;y<ah-1;y++)for(let x=1;x<aw-1;x++){
     const i=y*aw+x, c=src[i];
     if((c>>>24)===0){
       const n=[i-1,i+1,i-aw,i+aw].find(j=>(src[j]>>>24)!==0);
       if(n!==undefined){
         const q=src[n];
         out[i]=packRgba(Math.round(35+(q&255)*.22),Math.round(29+((q>>>8)&255)*.20),Math.round(39+((q>>>16)&255)*.23));
       }
     }else if(!((zb[i])< -1e8)){
       let diff=0;
       for(const j of [i-1,i+1,i-aw,i+aw]){
         if((src[j]>>>24)!==0 && (ids[j]>>7)!==(ids[i]>>7)){
           diff=Math.max(diff,zb[j]-zb[i]);
         }
       }
       if(diff>2.2*RES){
         const a=diff>6*RES?.28:.16;
         out[i]=packRgba(Math.round((c&255)*(1-a)+45*a),Math.round(((c>>>8)&255)*(1-a)+32*a),Math.round(((c>>>16)&255)*(1-a)+46*a));
       }
     }
   }
   ctx.putImageData(img,0,0);
   return canvas;
 }
 return {render,canvas,aw,ah,originX,originY,stage,project:(p,yaw=0,squash=.27)=>{
   const q=mv(rz(yaw),p);return [originX+RES*q[0],originY+RES*(q[1]*squash-q[2]*Math.sqrt(1-squash*squash))];
 }};
}

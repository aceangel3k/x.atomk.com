import { createStage, makeLight, packRgba } from './vendor/ply2d/index.js?v=5';
import { RES, mm, mv, rz, I, clamp, lerp } from './core.js?v=5';

// The assembled, dancing rig is cut into one shared set of horizontal planes.
// Every part uses the same plane offsets and the same depth buffer.
export const SLICE_STEP = 5;
export const SLICE_EXPANSION = .72;

const edges=[];
for(let a=0;a<8;a++)for(let b=1;b<=4;b*=2)if(!(a&b))edges.push([a,a|b]);
export const smooth = x => {x=clamp(x);return x*x*(3-2*x);};
export const easeInOutCubic = x => x<.5 ? 4*x*x*x : 1-Math.pow(-2*x+2,3)/2;

// One progress value drives every layer. Lower layers lead when opening;
// retracing the same path makes the upper layers settle first when closing.
export function layerProgress(t,z){
 if(t<=0)return 0;
 if(t>=1)return 1;
 const h=clamp(z/205),lag=.36;
 const delayed=smooth((t-lag*h)/(1-lag));
 return lerp(t,delayed,.78);
}
export function expandedHeight(z,t){
 return z*(1+SLICE_EXPANSION*layerProgress(t,z));
}

export function sliceView(t,yaw=0){
 const squash=lerp(.27,.47,t);
 return {yaw:yaw+.34*t,squash,lift:Math.sqrt(1-squash*squash)};
}

export function createSliceRenderer(){
 const aw=Math.round(320*RES),ah=Math.round(500*RES);
 const originX=Math.round(aw/2),originY=Math.round(450*RES);
 const stage=createStage(aw,ah);
 stage.clear(0);
 const canvas=document.createElement('canvas');
 canvas.width=aw;canvas.height=ah;
 const ctx=canvas.getContext('2d');
 const img=ctx.createImageData(aw,ah);
 const out=new Uint32Array(img.data.buffer);

 function render(parts,instances,t,yaw){
  const view=sliceView(t,yaw);
  const {squash,lift}=view;
  const wide=1+.28*t;
  const light=makeLight([-.48,.62,.68],squash,{ambient:1,emissiveBoost:1});
  const C=rz(view.yaw);
  stage.clear(0);
  const {buf32,zBuf,idBuf}=stage;
  let boundX0=aw,boundY0=ah,boundX1=-1,boundY1=-1;

  // Intermediate cuts gradually drop away near the closed state, leaving
  // clearly separated slices when the stack is open.
  const fine=SLICE_STEP/4;
  let id=0;
  for(const ins of instances){
   if(!ins)continue;
   const part=parts[ins.name];
   if(!part)throw new Error('Missing character part: '+ins.name);
   id++;
   const vol=part.vol;
   const {w,l,h,strideZ,voxId,vPal,vNorm,vMeta,palRgb}=vol;
   const M=mm(C,ins.M||I);
   const p=mv(C,ins.p),off=mv(M,part.pivot);
   const bx=p[0]*RES-off[0],by=p[1]*RES-off[1],bz=p[2]*RES-off[2];
   const corners=[];
   for(let c=0;c<8;c++){
    const q=mv(M,[(c&1)?w-.5:-.5,(c&2)?l-.5:-.5,(c&4)?h-.5:-.5]);
    corners.push([bx+q[0],by+q[1],bz+q[2]]);
   }
   let zmin=Infinity,zmax=-Infinity;
   for(const c of corners){zmin=Math.min(zmin,c[2]);zmax=Math.max(zmax,c[2]);}
   const first=Math.floor(zmin/RES/fine),last=Math.ceil(zmax/RES/fine);

   const lx=M[0]*light.lx+M[3]*light.ly+M[6]*light.lz;
   const ly=M[1]*light.lx+M[4]*light.ly+M[7]*light.lz;
   const lz=M[2]*light.lx+M[5]*light.ly+M[8]*light.lz;

   for(let k=Math.ceil(first/4)*4;k<=last;k+=4){
    const worldZ=k*fine*RES;
    const expandedZ=expandedHeight(worldZ/RES,t)*RES;
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(let e=0;e<12;e++){
     const a=corners[edges[e][0]],b=corners[edges[e][1]];
     const da=a[2]-worldZ,db=b[2]-worldZ;
     if((da>0&&db>0)||(da<0&&db<0))continue;
     if(Math.abs(a[2]-b[2])<1e-8){
      if(a[0]<x0)x0=a[0];if(a[0]>x1)x1=a[0];
      if(b[0]<x0)x0=b[0];if(b[0]>x1)x1=b[0];
      if(a[1]<y0)y0=a[1];if(a[1]>y1)y1=a[1];
      if(b[1]<y0)y0=b[1];if(b[1]>y1)y1=b[1];
     }else{
      const f=da/(a[2]-b[2]);
      const x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f;
      if(x<x0)x0=x;if(x>x1)x1=x;
      if(y<y0)y0=y;if(y>y1)y1=y;
     }
    }
    if(x0>x1)continue;
    const minX=Math.max(1,Math.floor(originX+x0*wide)),maxX=Math.min(aw-2,Math.ceil(originX+x1*wide));
    const screenY=originY-expandedZ*lift;
    const minY=Math.max(2,Math.floor(screenY+y0*squash*wide)),maxY=Math.min(ah-3,Math.ceil(screenY+y1*squash*wide));
    if(minX>maxX||minY>maxY)continue;

    // Store the slice level so neighboring slices retain a readable rim.
    const sid=((id&31)<<10)|((k+32)&1023);
    const dz=worldZ-bz;
    const baseX=M[6]*dz-M[0]*bx-M[3]*by;
    const baseY=M[7]*dz-M[1]*bx-M[4]*by;
    const baseZ=M[8]*dz-M[2]*bx-M[5]*by;

    for(let sy=minY;sy<=maxY;sy++){
     const y=(sy-screenY)/(squash*wide);
     const row=sy*aw;
     const depth=y*light.cosE+expandedZ*light.sinE;
     let x=(minX-originX)/wide;
     let a=baseX+M[3]*y+M[0]*x;
     let b=baseY+M[4]*y+M[1]*x;
     let c=baseZ+M[5]*y+M[2]*x;
     for(let sx=minX;sx<=maxX;sx++,a+=M[0]/wide,b+=M[1]/wide,c+=M[2]/wide){
      const i=row+sx;
      if(!(depth>zBuf[i]))continue;
      const u=Math.round(a),v=Math.round(b),z=Math.round(c);
      if(u<0||v<0||z<0||u>=w||v>=l||z>=h)continue;
      const voxel=voxId[z*strideZ+v*w+u];
      if(!voxel)continue;
      const po=vPal[voxel]*3;
      const r=palRgb[po],g=palRgb[po+1],bl=palRgb[po+2];
      let color;
      if(vMeta&&(vMeta[voxel]&4))color=packRgba(r,g,bl);
      else{
       let n=lz;
       if(vNorm){const ni=voxel*3;n=(vNorm[ni]*lx+vNorm[ni+1]*ly+vNorm[ni+2]*lz)/127;}
       const s=clamp((n+.75)/1.65);
       const shade=.76+.29*s,dark=(1-s)*.10;
       color=packRgba(
        Math.min(255,Math.round(r*shade+dark*30)),
        Math.min(255,Math.round(g*shade+dark*5)),
        Math.min(255,Math.round(bl*shade+dark*40)));
      }
      zBuf[i]=depth;buf32[i]=color;idBuf[i]=sid;
      if(sx<boundX0)boundX0=sx;if(sx>boundX1)boundX1=sx;
      if(sy<boundY0)boundY0=sy;if(sy>boundY1)boundY1=sy;
     }
    }
   }
  }

  if(boundX1>=boundX0)stage.markDirty(boundX0,boundY0,boundX1,boundY1);
  out.set(buf32);
  if(boundX1>=boundX0){
   for(let y=Math.max(1,boundY0-1);y<=Math.min(ah-2,boundY1+2);y++){
    for(let x=Math.max(1,boundX0-1);x<=Math.min(aw-2,boundX1+1);x++){
     const i=y*aw+x,c=buf32[i];
     if((c>>>24)===0){
      const n=(buf32[i-aw]>>>24)?i-aw:(buf32[i+aw]>>>24)?i+aw:(buf32[i-1]>>>24)?i-1:(buf32[i+1]>>>24)?i+1:-1;
      if(n>=0){
       const q=buf32[n];
       out[i]=packRgba(Math.round(39+(q&255)*.36),Math.round(33+((q>>>8)&255)*.34),Math.round(42+((q>>>16)&255)*.36));
      }
     }else{
      const below=i+aw;
      if((buf32[below]>>>24)!==0&&(idBuf[i]&1023)!==(idBuf[below]&1023)){
       {const a=.36*smooth(t/.35);
       out[i]=packRgba(Math.round((c&255)*(1-a)+35*a),Math.round(((c>>>8)&255)*(1-a)+29*a),Math.round(((c>>>16)&255)*(1-a)+39*a));}
      }else if((buf32[below]>>>24)!==0&&(idBuf[i]>>10)!==(idBuf[below]>>10)&&Math.abs(zBuf[i]-zBuf[below])>3*RES){
       out[i]=packRgba(Math.round((c&255)*.82+7),Math.round(((c>>>8)&255)*.82+5),Math.round(((c>>>16)&255)*.82+8));
      }
     }
    }
   }
  }
  ctx.putImageData(img,0,0);
  return canvas;
 }
 return {render,canvas,aw,ah,originX,originY,stage};
}

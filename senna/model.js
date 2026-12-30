import { D, HEAD_SCALE, sdf, sculpt, hex, mixColor, clamp, lerp } from './core.js?v=5';

/* ------------------------------------------------------------------ *
 *  SENNA  —  original adult anime performer, sakura-pink side ponytail, magenta and pearl stage costume
 * ------------------------------------------------------------------ */

const C = {
  skin:      hex('#f6d3b8'),
  skinShade: hex('#e8b795'),
  skinDeep:  hex('#d99a76'),
  blush:     hex('#f2a08c'),

  hairRoot:  hex('#0d3b40'),
  hairMid:   hex('#1c6b6e'),
  hairLite:  hex('#3fa39a'),
  hairTip:   hex('#a8e6d6'),
  hairHi:    hex('#d6fff4'),

  knit:      hex('#d2601f'),
  knitDark:  hex('#a8430f'),
  knitLite:  hex('#e8803a'),
  cream:     hex('#f4e6cd'),
  creamSh:   hex('#dcc7a4'),
  burgundy:  hex('#6d1f2e'),
  gold:      hex('#e8b64c'),
  goldDark:  hex('#b8862a'),

  skirt:     hex('#0f4a4e'),
  skirtDark: hex('#0a3236'),
  skirtLite: hex('#1d6b6c'),

  boot:      hex('#123c40'),
  bootDark:  hex('#0a282b'),
  sole:      hex('#efe2c8'),

  eyeWhite:  hex('#fffaf2'),
  iris:      hex('#e8a52c'),
  irisDeep:  hex('#a85f10'),
  irisLite:  hex('#ffd977'),
  pupil:     hex('#2a1608'),
  lash:      hex('#2b1a12'),
  brow:      hex('#a85b78'),
  mouth:     hex('#8e2f3a'),
  mouthIn:   hex('#5c1a24'),
  tongue:    hex('#e07a86'),
  teeth:     hex('#fffdf6'),
};

/* ---------- small utilities ---------- */

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// deterministic pseudo-noise (no Math.random)
function hash3(x, y, z) {
  let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  const x00 = lerp(c(0,0,0), c(1,0,0), u);
  const x10 = lerp(c(0,1,0), c(1,1,0), u);
  const x01 = lerp(c(0,0,1), c(1,0,1), u);
  const x11 = lerp(c(0,1,1), c(1,1,1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/* ---------- shared hair painting ---------- */

// t: 0 at root .. 1 at tip
function hairColor(t,strand,hi){
 let c;
 if(t<.35)c=mixColor(hex('#dd8eaf'),hex('#efaccc'),t/.35);
 else if(t<.72)c=mixColor(hex('#efaccc'),hex('#f6bdd2'),(t-.35)/.37);
 else c=mixColor(hex('#f6bdd2'),hex('#fad3e0'),(t-.72)/.28);
 // Deeper petal-pink grooves keep the locks distinct without looking gray.
 if(strand<.5)c=mixColor(c,hex('#d982a5'),(.5-strand)*.48);
 else c=mixColor(c,hex('#fbd9e5'),(strand-.5)*.35);
 if(hi>0)c=mixColor(c,hex('#fff3f5'),clamp(hi*.85,0,.8));
 return c;
}

/* ================================================================== *
 *  HEAD
 * ================================================================== */

function headField(x,y,z){
 let d=sdf.ell(x,y,z,0,-1,23,14.5,13.7,17.5);
 const zz=clamp((z-1)/21);
 const width=2.5+11.6*Math.pow(zz,.90);
 const depth=4.3+9.5*Math.pow(zz,.70);
 const cy=5.0-4.0*zz;
 const fx=Math.abs(x)/width,fy=Math.abs(y-cy)/depth;
 const q=Math.pow(Math.pow(fx,2.5)+Math.pow(fy,2.5),1/2.5);
 const lower=Math.max((q-1)*Math.min(width,depth),1-z,z-23);
 d=sdf.union(d,lower,2.2);
 d=sdf.union(d,sdf.ell(x,y,z,0,13.4,12.0,1.2,1.7,2.1),1);
 // Narrow the sides of the lower face.
 if(z<17){
   const limit=lerp(4.0,13.8,clamp((z-1)/16)**.72);
   d=Math.max(d,(Math.abs(x)-limit)*.8);
 }
 return d;
}

function earringDist(x,y,z){
 const ax=Math.abs(x);
 return Math.min(
   sdf.cap(ax,y,z,[15.0,1.0,15],[15.3,1.5,10.5],.65,.65),
   sdf.ell(ax,y,z,15.3,1.5,9.3,1.5,1.3,2.3)
 );
}
function hairShellField(x,y,z){
 let d=sdf.ell(x,y,z,0,-1.4,22.2,16.8,15.5,19.1);
 const front=clamp((y+2)/13);
 return Math.max(d,lerp(3,29,front)-z);
}
const bangs=[
 [[-3,7,39],[-5,14.1,32],[-10.5,12.8,24.5],[-13.4,9.5,19]],
 [[-1,8,39],[0,15.1,32],[-3.4,15.1,26],[-6.8,14.1,22.8]],
 [[1,8,39],[3.4,15.0,32],[2.7,15.3,27],[.1,15.0,23.8]],
 [[2.5,7,38.5],[7,13.5,32],[8.2,14,27],[6.6,14.1,23.5]],
 [[5,5,37],[11,10.5,31],[13.6,10.5,25],[14.4,8.2,18.5]]
];
function bangsField(x,y,z){
 let d=Infinity;
 for(const p of bangs)d=Math.min(d,sdf.chain(x,y,z,p,[3.8,3.6,2.5,.55],1));
 return d;
}
function flowerDist(x,y,z){
 const cx=13.4,cy=9.4,cz=32.5;
 if(Math.abs(x-cx)>8||Math.abs(y-cy)>8||Math.abs(z-cz)>8)return 10;
 let d=sdf.ell(x,y,z,cx,cy+1.5,cz,1.9,1.9,1.9);
 for(let k=0;k<5;k++){
  const a=k*Math.PI*2/5+Math.PI/2;
  d=Math.min(d,sdf.ell(x,y,z,cx+Math.cos(a)*3.2,cy-Math.cos(a)*1.1,cz+Math.sin(a)*3.2,2.45,2.1,2.45));
 }
 return d;
}
function headPaint(x,y,z,variant='normal'){
 const front=y>5,ax=Math.abs(x),e=c=>({c,e:true});
 if(front){
   const dx=(x-(x<0?-5.9:5.9)),u=Math.abs(x)-5.9,dz=(z-16.6)*1.32;
   const closed=variant==='blink'||(variant==='wink'&&x<0);
   if(Math.abs(dx)<4.6){
    if(closed){
      const curve=-.5+1.8*(1-(dx/4.6)**2);
      if(Math.abs(dx)<4.7&&Math.abs(dz-curve)<.85)return e(C.lash);
    }else{
      const q=dx/4.15;
      const shape=Math.sqrt(Math.max(0,1-q*q));
      const top=3.7*shape+.20*u,bot=-3.5*shape;
      if(Math.abs(q)<1.08&&dz<=top+1.25&&dz>=top-.25)return e(C.lash);
      if(u>3.6&&u<5.3&&Math.abs(dz-(1.5+(u-3.6)*.65))<.8)return e(C.lash);
      if(Math.abs(q)<=1&&dz<top&&dz>bot){
        if((dx+.9)**2/1.25+(dz-1.45)**2/1.5<1)return e(C.eyeWhite);
        if((dx-1.2)**2+(dz+2)**2<.48)return e(hex('#fff0c5'));
        if((dx/2.55)**2+(dz/4.35)**2<=1){
          if((dx/1.35)**2+((dz-.3)/2.5)**2<1)return e(hex('#39251d'));
          if(dz>1.4)return e(hex('#87501e'));
          return e(mixColor(hex('#f2c15b'),hex('#c98226'),clamp((dz+3)/5)));
        }
        return e(dz>2.1?hex('#e8ddd5'):C.eyeWhite);
      }
    }
    const brow=21.8+.8*Math.cos((u-1)/4.6*1.5)+(x>0?.45:0);
    if(Math.abs(dx)<4.5&&Math.abs(z-brow)<.65)return e(C.brow);
   }
   if(ax<3.8){
     const center=9.0+.10*x+.055*x*x;
     const lips=1.15*Math.sqrt(Math.max(0,1-(x/3.6)**2));
     if(Math.abs(z-center)<.38)return e(hex('#773448'));
     if(Math.abs(z-center)<=lips)return e(z>center?hex('#b95770'):hex('#ca6980'));
   }
   if(ax<.8&&Math.abs(z-11.6)<.55&&y>14)return C.skinShade;
 }
 if(ax>14&&z>8.5&&z<11.6&&Math.abs(y)<1.7)return hex('#dfad91');
 let base=C.skin;
 const blush=Math.exp(-(((ax-10)/3.5)**2)-(((z-10.5)/1.8)**2));
 if(front)base=mixColor(base,C.blush,.30*blush);
 if(z<4.5)base=mixColor(base,C.skinShade,.2);
 return base;
}
function headHairPaint(x,y,z){
 const ang=Math.atan2(x,y);
 const strand=.5+.5*Math.sin(ang*14+Math.sin(z*.12));
 const band=Math.exp(-Math.pow((z-33-1.6*Math.cos(ang*3))/2.1,2));
 return hairColor(.20+clamp((35-z)/75,0,.28),strand,band*.65);
}
function buildHead(variant){
 const field=(x,y,z)=>{
   let d=headField(x,y,z);
   d=sdf.union(d,hairShellField(x,y,z),.8);
   d=sdf.union(d,bangsField(x,y,z),.65);
   return Math.min(d,flowerDist(x,y,z),earringDist(x,y,z));
 };
 const paint=(x,y,z)=>{
   if(earringDist(x,y,z)<=.1 && z<17)return {c:hex('#e8b99e'),e:true};
   if(flowerDist(x,y,z)<=.15){
     if((x-13.4)**2+(z-32.5)**2<3.6&&y>8.5)return {c:hex('#c99545'),e:true};
     return mixColor(hex('#fffaf0'),hex('#f4e7d4'),.3+.3*Math.sin(x+z));
   }
   const hd=headField(x,y,z),hair=Math.min(hairShellField(x,y,z),bangsField(x,y,z));
   if(hair<.7&&hair<=hd+.25)return headHairPaint(x,y,z);
   return headPaint(x,y,z,variant);
 };
 return sculpt('head'+(variant==='normal'?'':variant[0].toUpperCase()+variant.slice(1)),[-20,-19,-2],[21,20,43],field,paint);
}

/* ================================================================== *
 *  HAIR BACK / LOCKS / PONYTAIL
 * ================================================================== */

function hairBackField(x,y,z){
 let d=sdf.ell(x,y,z,0,-5.5,23,16.7,12.1,18.6);
 for(let k=-2;k<=2;k++){
   const a=k*.48,x0=Math.sin(a)*14,y0=-5-Math.cos(a)*9;
   d=sdf.union(d,sdf.chain(x,y,z,[[x0*.75,y0*.8,28],[x0,y0-1,15],[x0*1.04,y0-1.5,6],[x0*.9+1,y0-2,1-Math.abs(k%2)*2]],[4.8,4.7,3.4,.8]),1.5);
 }
 return d;
}
function hairBackPaint(x,y,z){
 const a=Math.atan2(x,-y);
 const strand=.5+.5*Math.sin(a*24+z*.08);
 const band=Math.exp(-Math.pow((z-30+Math.sin(a*3))/2.4,2));
 return hairColor(.15+clamp((35-z)/65,0,.5),strand,band*.55);
}
function lockField(side){
 const s=side;
 return (x,y,z)=>sdf.union(
   sdf.chain(x,y,z,[[s*14,2,29],[s*16,3.5,18],[s*15.8,4,6],[s*14.8,4,-6],[s*16,3,-16]],[3.2,3.0,2.5,1.7,.55]),
   sdf.chain(x,y,z,[[s*15,-1,24],[s*17,0,10],[s*16.5,1,-2],[s*18,-1,-10]],[3,2.6,1.8,.5]),1.2);
}
function lockPaint(x,y,z){
 return hairColor(.22+clamp((26-z)/48,0,1)*.73,.5+.5*Math.sin(x*1.2+y*.8+z*.15),Math.exp(-Math.pow((z-20)/4,2))*.35);
}
function ponyField(seg){
 return (x,y,z)=>{
   const wave=.8*Math.sin((z-seg*3)*.16);
   if(seg===0){
     const d=sdf.chain(x,y,z,[[0,0,1],[0,0,-4],[0,0,-10],[0,0,-18]],[3.6,6.8,7.5,6.8]);
     return d;
   }
   if(seg===1)return sdf.chain(x,y,z,[[0,0,2],[0,0,-6],[0,0,-12],[0,0,-18]],[6.9,6.7,5.8,4.9]);
   let d=sdf.chain(x,y,z,[[0,0,2],[0,0,-5],[1+wave,0,-12],[3,0,-21]],[5.2,4.8,3,.5]);
   d=sdf.union(d,sdf.chain(x,y,z,[[-2.7,0,0],[-3.7,0,-7],[-3,0,-15]],[2.8,2.4,.5]),1.2);
   return sdf.union(d,sdf.chain(x,y,z,[[2.7,-1,0],[4,-1,-7],[6,-1,-13]],[2.6,1.9,.5]),1.2);
 };
}
function ponyPaint(seg){
 return (x,y,z)=>{
   if(seg===0&&z>-2.5)return mixColor(hex('#963353'),hex('#b84469'),.45+.25*Math.sin(z*1.5));
   const t=clamp((seg+clamp(-z/18,0,1))/3);
   const strand=.5+.5*Math.sin(x*1.35+y*.8+Math.sin(z*.18));
   const band=Math.exp(-Math.pow((z-(seg===0?-1:-3))/4,2))*(seg<2?.4:.1);
   return hairColor(.18+t*.82,strand,band);
 };
}

/* ================================================================== *
 *  TORSO  (sequined stage bodice)
 * ================================================================== */

const ST={
 pearl:hex('#f8f1e9'), pearlShade:hex('#dfd3d6'),
 mag:hex('#a51d60'), magDark:hex('#741447'), magLite:hex('#ce327e'),
 gold:hex('#dba58c'), goldLite:hex('#f6d4bb'), goldDark:hex('#af7765'),
 black:hex('#28232d'), blackLite:hex('#403545')
};
function sequin(x,y,z,base=ST.mag){
 const ang=Math.atan2(x,y);
 const row=Math.floor((z+60)/1.65);
 const u=ang*12+(row%2? .5:0);
 const col=Math.floor(u+100);
 const n=hash3(col,row,3.7);
 const fx=(u+100)-col, fz=((z+60)/1.65)-row;
 if(n>.955 && fx>.15 && fx<.8)return {c:n>.985?hex('#fff1db'):hex('#f3c9b5'),e:true};
 let c;
 if(n<.22)c=mixColor(base,ST.magDark,.42);
 else if(n<.58)c=base;
 else if(n<.86)c=mixColor(base,ST.magLite,.58);
 else c=mixColor(base,ST.goldLite,.34);
 if(fz<.18)c=mixColor(c,ST.magDark,.22);
 return c;
}
function star2(x,z){
 // Four-point stage star.
 const ax=Math.abs(x),az=Math.abs(z);
 return Math.sqrt(ax)+Math.sqrt(az);
}

function bodyField(x,y,z){
 const rings=[
 [-2,14.8,9.4],[3,15.2,9.6],[7,13.5,8.7],[12,10.9,7.4],
 [17,11.3,7.6],[23,13.1,8.4],[30,14.3,8.7],[36,15.0,8.5],
 [41,15.8,7.7],[44.5,14.9,6.8],[47,10.2,5.5],[49,5.0,4.3]
 ];
 let d=10;
 if(z<=rings[0][0])d=sdf.ell(x,y,z,0,0,-2,14.8,9.4,3);
 else if(z>=49)d=(z-49);
 else for(let i=0;i<rings.length-1;i++){
   const a=rings[i],b=rings[i+1];
   if(z<=b[0]){
     const t=smooth(a[0],b[0],z);
     const rx=lerp(a[1],b[1],t),ry=lerp(a[2],b[2],t);
     d=(Math.sqrt((x/rx)**2+(y/ry)**2)-1)*Math.min(rx,ry)*.95;
     break;
   }
 }
 for(const side of [-1,1]){
   d=sdf.union(d,sdf.ell(x,y,z,side*6.4,4.8,31.3,6.4,7.1,6.5),2.5);
 }
 return d;
}
function bodiceNeck(x,y){
 const ax=Math.abs(x);
 return y>=0 ? 37.0+1.0*Math.cos(Math.min(ax,12)/6*Math.PI)*-1+1.0 : 36.0;
}
function isStrap(x,z){
 const ax=Math.abs(x);
 return ax>=8.4&&ax<=11.5&&z>=35&&z<=48.5;
}
function starCharm(x,y,z){
 if(y<5||Math.abs(x)>5||z<7||z>16)return 10;
 return Math.max((star2(x,z-11.5)-2.05)*1.2,Math.abs(y-8.2)-1.1);
}
function torsoField(x,y,z){
 let d=bodyField(x,y,z);
 if(z>9.3&&z<12.8)d-=.65;
 return Math.min(d,starCharm(x,y,z));
}
function torsoPaint(x,y,z){
 if(starCharm(x,y,z)<.15)return {c:ST.goldLite,e:true};
 if(z>9.3&&z<12.8){
   return (z>9.3&&z<10.0)||(z>12.1&&z<12.8)?ST.goldLite:ST.black;
 }
 if(z<=9.3)return ST.magDark;
 const ax=Math.abs(x),neck=bodiceNeck(x,y);
 if(z>neck){
   if(isStrap(x,z)){
     return (ax<9.0||ax>10.9)?ST.gold:ST.pearl;
   }
   return C.skin;
 }
 if(z>neck-1.15)return ST.goldLite;

 // Pearl side panels with rose-gold piping.
 const sideLine=10.3+(z-12)*.10;
 if(Math.abs(ax-sideLine)<.65)return ST.gold;
 if(ax>sideLine)return mixColor(ST.pearl,ST.pearlShade,.12+.08*Math.sin(z*.5));

 // Back seam and a small rose-gold star between the shoulder blades.
 if(y<0){
   if(star2(x*.9,(z-27)*.9)<2.65)return {c:ST.goldLite,e:true};
   if(ax<.45)return ST.gold;
 }
 if(y>0){
   // Rose-gold accents sweep from the waist toward the bodice.
   const seam=4.2+(z-13)*.30;
   if(Math.abs(ax-seam)<.48&&z<29)return ST.gold;
   if(star2(x*.95,(z-30.5)*.95)<2.8){
      return {c:(Math.abs(x)<.8||Math.abs(z-30.5)<.8)?hex('#fff5e7'):ST.goldLite,e:true};
   }
 }
 return sequin(x,y,z);
}

/* ================================================================== *
 *  PELVIS
 * ================================================================== */

function pelvisField(x,y,z){
 return sdf.ell(x,y,z,0,-.3,0,15.3,9.8,10.0);
}

function pelvisPaint(x,y,z){return ST.magDark;}

/* ================================================================== *
 *  NECK
 * ================================================================== */

function neckField(x,y,z){
 let d=sdf.cap(x,y,z,[0,0,-3],[0,.3,13],4.5,3.9);
 const choker=Math.max(sdf.cap(x,y,z,[0,0,5],[0,.1,8],4.8,4.7),Math.abs(z-6.5)-1.35);
 const pendant=sdf.ell(x,y,z,0,4.8,4.3,1.3,1.0,1.8);
 return Math.min(d,choker,pendant);
}

function neckPaint(x,y,z){
 if(y>3.5&&Math.abs(x)<1.5&&z>2.5&&z<5.8)return {c:ST.goldLite,e:true};
 if(Math.abs(z-6.5)<=1.4)return ST.black;
 return C.skin;
}

/* ================================================================== *
 *  ARMS
 * ================================================================== */

function upperArmField(x,y,z){
 let d=sdf.chain(x,y,z,[[0,0,0],[0,0,-8],[0,.2,-16],[0,0,-27]],[4.8,4.9,4.3,3.6]);
 d=sdf.union(d,sdf.ell(x,y,z,0,0,-2.5,5.3,5.1,6.0),1.8);
 return sdf.union(d,sdf.ell(x,y,z,0,.6,-10,4.7,4.8,7.5),2);
}

function upperArmPaint(x,y,z){
 // Opera gloves begin just above the elbow.
 if(z<-17){
   if(z>-18.6)return ST.gold;
   return mixColor(ST.black,ST.blackLite,.25+.15*Math.sin(x*.8+z*.2));
 }
 return C.skin;
}

function foreArmField(x,y,z){
 return sdf.chain(x,y,z,[[0,0,0],[0,0,-6],[0,0,-13],[0,0,-21],[0,0,-26]],[3.7,4.6,4.1,3.2,3.0]);
}

function foreArmPaint(x,y,z){
 if(z<-23.5&&z>-22.0-2.0)return ST.gold;
 const n=hash3(Math.floor(x*1.2+30),Math.floor(y*1.2+30),Math.floor(z*.8+40));
 if(n>.975)return {c:ST.goldLite,e:true};
 return mixColor(ST.black,ST.blackLite,.25+.2*Math.max(0,Math.sin(x*.7+1)));
}

/* ================================================================== *
 *  HANDS
 * ================================================================== */

function handField(gesture, side) {
  const s = side; // +1 left, -1 right
  return (x, y, z) => {
    // palm
    let d = sdf.ell(x, y, z, 0, 0, -4.5, 4.4, 2.6, 4.6);
    // wrist
    d = sdf.union(d, sdf.ell(x, y, z, 0, 0, 0.5, 3.5, 3.1, 2.5), 1.5);
    d = Math.min(d, sdf.ell(x,y,z,0,0,0,3.4,3.0,3.2));

    const finger = (fx, len, r) => sdf.cap(x, y, z, [fx, 0.4, -8.0], [fx, 0.8, -8.0 - len], r, r * 0.72, 1);

    if (gesture === 'open') {
      d = sdf.union(d, finger(-2.8, 4.6, 1.35), 1.6);
      d = sdf.union(d, finger(-0.9, 5.2, 1.4), 1.6);
      d = sdf.union(d, finger(1.0, 5.0, 1.35), 1.6);
      d = sdf.union(d, finger(2.8, 4.2, 1.25), 1.6);
      // thumb
      d = sdf.union(d, sdf.cap(x, y, z, [s * 3.6, 0.6, -3.0], [s * 5.6, 1.2, -6.4], 1.5, 1.1, 1), 1.8);
    } else if (gesture === 'fist') {
      d = sdf.union(d, sdf.ell(x, y, z, 0, 1.2, -8.4, 3.9, 2.8, 3.0), 2.2);
      d = sdf.union(d, sdf.cap(x, y, z, [s * 3.2, 1.0, -4.0], [s * 3.6, 2.2, -7.4], 1.5, 1.2, 1), 1.8);
    } else { // peace
      d = sdf.union(d, sdf.cap(x, y, z, [-1.6, 0.4, -8.0], [-3.4, 0.8, -13.4], 1.4, 1.0, 1), 1.6);
      d = sdf.union(d, sdf.cap(x, y, z, [0.6, 0.4, -8.0], [2.4, 0.8, -13.4], 1.4, 1.0, 1), 1.6);
      d = sdf.union(d, sdf.ell(x, y, z, 1.8, 1.4, -9.2, 2.2, 2.0, 2.0), 2.0);
      d = sdf.union(d, sdf.cap(x, y, z, [s * 3.2, 1.0, -4.0], [s * 3.4, 2.4, -7.0], 1.5, 1.2, 1), 1.8);
    }
    return d;
  };
}

// Index-finger point. Positive u is the edge carrying the index finger
// and thumb; the three curled fingers sit together on the opposite edge.
function pointGeometry(x,y,z,side){
 const u=x*side;
 const cap=(a,b,r1,r2=r1)=>sdf.cap(u,y,z,a,b,r1,r2);
 let palm=sdf.ell(u,y,z,-1.1,0,-4.2,4.9,3.1,4.6);
 palm=sdf.union(palm,sdf.ell(u,y,z,0,0,-.3,3.3,3.0,3.2),1.5);
 const curled=Math.min(
   sdf.ell(u,y,z,.1,1.0,-8.0,1.65,2.7,1.8),
   sdf.ell(u,y,z,-2.6,1.0,-7.5,1.65,2.6,1.9),
   sdf.ell(u,y,z,-4.9,.7,-6.2,1.6,2.4,1.9)
 );
 palm=sdf.union(palm,curled,.65);
 const index=cap([2.4,.2,-5.0],[6.7,2.2,-13.8],1.85,1.45);
 const thumb=cap([2.6,.8,-2.7],[8.5,3.0,-1.8],1.9,1.5);
 return {palm,index,thumb};
}

function pointField(x,y,z,side){
 const g=pointGeometry(x,y,z,side);
 return Math.min(sdf.union(g.palm,g.index,.8),sdf.union(g.palm,g.thumb,.8));
}

function pointPaint(x,y,z,side){
 const g=pointGeometry(x,y,z,side),u=x*side;
 if(g.index<=.45 && g.index<=g.palm+.5){
   // Distance along the diagonal index finger.
   const t=((u-2.4)*4.3+(y-.2)*2+(z+5)*-8.8)/(4.3**2+2**2+8.8**2);
   if(t>.36)return C.skin;
   if(t>.24)return ST.gold;
 }
 if(g.thumb<=.45 && u>5.7){
   return u>6.7?C.skin:ST.gold;
 }
 // Subtle lines separate the folded fingers on both sides of the hand.
 if(u<.9&&z<-5.0){
   const fold1=Math.abs((u+1.25)+(z+7.8)*.12);
   const fold2=Math.abs((u+3.75)+(z+7)*.2);
   if((fold1<.38||fold2<.38)&&z<-5.8)return hex('#806875');
   if(z<-8.0||u<-5.2)return C.skin;
   if(z<-7.2||u<-4.5)return ST.gold;
   return hex('#51414f');
 }
 return mixColor(ST.black,hex('#4c3d50'),.55);
}

function handPaint(x,y,z){
 if(z<-9.0)return C.skin;
 if(z<-8.2)return ST.gold;
 return ST.black;
}

/* ================================================================== *
 *  SKIRT  (tiered pearl and magenta stage skirt)
 * ================================================================== */

function skirtTier(x,y,z,top,bottom,tx,ty,bx,by,waves,amp){
 const t=clamp((top-z)/(top-bottom));
 const a=Math.atan2(y/.75,x);
 const wave=Math.sin(a*waves);
 const rx=lerp(tx,bx,Math.pow(t,.78)),ry=lerp(ty,by,Math.pow(t,.78));
 const rr=Math.sqrt((x/rx)**2+(y/ry)**2);
 const hem=bottom+1.0*Math.cos(a*waves)*t;
 return Math.max((rr-1)*Math.min(rx,ry)-wave*amp*(.2+.8*t),z-top,hem-z);
}
function skirtField(x,y,z){
 const lower=skirtTier(x,y,z,-18,-33,17,12,27.5,20,18,1.5);
 const middle=skirtTier(x,y,z,-7,-26,15,11,25.5,18.5,14,1.15);
 const upper=skirtTier(x,y,z,3,-17,12.2,8.5,22.5,16.5,10,1.1);
 return Math.min(lower,middle,upper);
}

function skirtPaint(x,y,z){
 const a=Math.atan2(y/.75,x);
 const upper=skirtTier(x,y,z,3,-17,12.2,8.5,22.5,16.5,10,1.1);
 const middle=skirtTier(x,y,z,-7,-26,15,11,25.5,18.5,14,1.15);
 if(upper<=.25){
   const hem=-17+Math.cos(a*10)*clamp((3-z)/20);
   if(z<hem+1.1)return mixColor(ST.pearl,ST.gold,.65);
   const fold=.5+.5*Math.sin(a*10);
   return mixColor(hex('#e5d9df'),ST.pearl,.35+.65*fold);
 }
 if(middle<=.25){
   const hem=-26+Math.cos(a*14)*clamp((-7-z)/19);
   if(z<hem+1.0)return ST.goldLite;
   return sequin(x,y,z,ST.mag);
 }
 const hem=-33+Math.cos(a*18)*clamp((-18-z)/15);
 if(z<hem+1.0)return ST.gold;
 const fold=.5+.5*Math.sin(a*18);
 return mixColor(hex('#dfd0d9'),ST.pearl,.3+.7*fold);
}

/* ================================================================== *
 *  LEGS
 * ================================================================== */

function thighField(x,y,z){
 return sdf.chain(x,y,z,[[0,0,0],[0,.4,-14],[0,.2,-30],[0,0,-45]],[6.7,6.2,4.8,4.1]);
}

function thighPaint(x,y,z){return C.skin;}

function shinField(x,y,z){
 let d=sdf.chain(x,y,z,[[0,0,0],[0,-.6,-9],[0,-1,-17],[0,0,-32],[0,0,-44]],[4.1,4.5,4.4,3.2,2.9]);
 const boot=sdf.cap(x,y,z,[0,0,-32],[0,0,-44],3.9,3.7);
 return Math.min(d,boot);
}

function shinPaint(x,y,z){
 if(z<-31.5){
   if(z>-33)return ST.gold;
   if(z<-36&&z>-37.8){
      if(x>2.5)return {c:ST.goldLite,e:true};
      return ST.mag;
   }
   return mixColor(ST.black,ST.blackLite,.25+.25*Math.max(0,1-Math.abs(x+1)/3));
 }
 return C.skin;
}

/* ================================================================== *
 *  FOOT / BOOT
 * ================================================================== */

function footField(x,y,z){
 const ankle=sdf.cap(x,y,z,[0,0,2],[0,.2,-3.5],3.7,3.8);
 // Instep slopes down toward a tapered pointed toe.
 const upper=sdf.chain(x,y,z,[[0,-1,-2.5],[0,3,-3.5],[0,7,-5.3],[0,11.5,-6.2]],[3.8,4.0,3.0,1.2],1);
 const sole=Math.max(sdf.ell(x,y,z,0,7,-6.8,3.8,5.5,1.5),-8-z);
 const heel=sdf.cap(x,y,z,[0,-2.8,-2.5],[0,-3.5,-8],2.0,1.15);
 return Math.max(Math.min(ankle,upper,sole,heel),-8-z);
}

function footPaint(x,y,z){
 if(y<-1.1&&z<-3.8)return mixColor(ST.gold,ST.goldLite,.35);
 if(z<-6.7)return ST.gold;
 if(z>-1.8&&z<-.2)return ST.mag;
 const shine=Math.exp(-Math.pow(x/1.8,2)-Math.pow((y-6)/3,2));
 return mixColor(ST.black,hex('#665164'),.15+.65*shine);
}

/* ================================================================== *
 *  EXPORT
 * ================================================================== */

export function createCharacter() {
  const parts = {};

  /* ---- head variants ---- */
  parts.head = buildHead('normal');
  parts.headBlink = buildHead('blink');
  parts.headWink = buildHead('wink');

  /* ---- hair ---- */
  parts.hairBack = sculpt('hairBack', [-19, -20, -4], [19, 12, 42], hairBackField, hairBackPaint);

  parts.lockL = sculpt('lockL', [8, -2, -19], [20, 12, 30], lockField(1), lockPaint);
  parts.lockR = sculpt('lockR', [-20, -2, -19], [-8, 12, 30], lockField(-1), lockPaint);

  parts.ponytail1 = sculpt('ponytail1', [-11, -20, -19], [11, 9, 12], ponyField(0), ponyPaint(0));
  parts.ponytail2 = sculpt('ponytail2', [-10, -15, -20], [10, 7, 4], ponyField(1), ponyPaint(1));
  parts.ponytail3 = sculpt('ponytail3', [-9, -10, -23], [9, 7, 4], ponyField(2), ponyPaint(2));

  /* ---- body ---- */
  parts.pelvis = sculpt('pelvis', [-17, -12, -12], [17, 12, 11], pelvisField, pelvisPaint);
  parts.torso = sculpt('torso', [-20, -12, -4], [20, 14, 50], torsoField, torsoPaint);
  parts.neck = sculpt('neck', [-7, -7, -4], [7, 7, 14], neckField, neckPaint);

  /* ---- arms ---- */
  parts.upperArmL = sculpt('upperArmL', [-8, -8, -30], [8, 8, 4], upperArmField, upperArmPaint);
  parts.upperArmR = sculpt('upperArmR', [-8, -8, -30], [8, 8, 4], upperArmField, upperArmPaint);
  parts.foreArmL = sculpt('foreArmL', [-7, -7, -29], [7, 7, 4], foreArmField, foreArmPaint);
  parts.foreArmR = sculpt('foreArmR', [-7, -7, -29], [7, 7, 4], foreArmField, foreArmPaint);

  /* ---- hands ---- */
  const gestures = ['open', 'fist', 'point', 'peace'];
  for (const g of gestures) {
    const cap = g[0].toUpperCase() + g.slice(1);
    if (g === 'point') {
      parts.handL_point = sculpt('handL_Point', [-9, -5, -17], [12, 7, 4], (x,y,z)=>pointField(x,y,z,1), (x,y,z)=>pointPaint(x,y,z,1));
      parts.handR_point = sculpt('handR_Point', [-12, -5, -17], [9, 7, 4], (x,y,z)=>pointField(x,y,z,-1), (x,y,z)=>pointPaint(x,y,z,-1));
    } else {
      parts['handL_' + g] = sculpt('handL_' + cap, [-7, -4, -16], [8, 5, 4], handField(g, 1), handPaint);
      parts['handR_' + g] = sculpt('handR_' + cap, [-8, -4, -16], [7, 5, 4], handField(g, -1), handPaint);
    }
  }

  /* ---- skirt ---- */
  parts.skirt = sculpt('skirt', [-31, -23, -36], [31, 23, 4], skirtField, skirtPaint);

  /* ---- legs ---- */
  parts.thighL = sculpt('thighL', [-10, -10, -49], [10, 10, 4], thighField, thighPaint);
  parts.thighR = sculpt('thighR', [-10, -10, -49], [10, 10, 4], thighField, thighPaint);
  parts.shinL = sculpt('shinL', [-8, -8, -47], [8, 8, 4], shinField, shinPaint);
  parts.shinR = sculpt('shinR', [-8, -8, -47], [8, 8, 4], shinField, shinPaint);

  /* ---- feet ---- */
  parts.footL = sculpt('footL', [-7, -8, -9], [7, 14, 6], footField, footPaint);
  parts.footR = sculpt('footR', [-7, -8, -9], [7, 14, 6], footField, footPaint);

  return parts;
}

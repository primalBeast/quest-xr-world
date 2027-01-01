import type { LodBand } from "./lod.ts";
import type { AssetTemplate } from "./schema.ts";

export const summit={x:-3970,y:86,z:-2490};
export const weathertopSites=[{id:"weathertop-ruins",name:"Amon Sûl",...summit,radius:130}];
export const weathertopSite=(id:string)=>id===weathertopSites[0].id?weathertopSites[0]:undefined;
export const weathertopArrivals=[{id:"weathertop",name:"Weathertop",at:{...summit,z:-2482},look:{x:summit.x,z:-2512}}];
export const weathertopLod:LodBand={near:150,mid:540,far:1650,hide:5200,hysteresis:9,crossfade:22};
const {near,mid,far,hide}=weathertopLod;
export const weathertopTemplates:AssetTemplate[]=weathertopSites.map(({id,name})=>({
  id,name,version:1,category:"building",interactive:true,movable:false,color:"#77776D",roughness:.94,metalness:0,
  lod:[near,mid,far,hide].map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));

const {sin,cos,abs,hypot,min,max,floor,PI}=Math;
const clamp=(v:number)=>max(0,min(1,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t);};

// Local X/Z, absolute height. Measure the cubic bends once, so steps and
// landings are spaced in metres even around the three hairpins.
function trace(){
  const points=[{x:0,z:115,s:0}];
  for(const [a,b,c,d,e,f] of [
    [6,94,46,107,74,62],[86,43,84,25,84,14],
    [84,2,70,3,70,14],[70,38,47,59,-9,59],
    [-24,59,-22,45,-10,45],[14,45,24,39,31,30],
    [39,20,31,16,23,23],[15,31,0,35,0,27]
  ]){
    const start=points.at(-1)!;
    for(let i=1;i<=64;i++){
      const t=i/64,u=1-t;
      const cubic=(p:number,q:number,r:number,w:number)=>u**3*p+3*u*u*t*q+3*u*t*t*r+t**3*w;
      const x=cubic(start.x,a,c,e),z=cubic(start.z,b,d,f),prev=points.at(-1)!;
      points.push({x,z,s:prev.s+hypot(x-prev.x,z-prev.z)});
    }
  }
  return points;
}
const curve=trace();
export const pathLength=curve.at(-1)!.s;
export const flights=[186,235,302];
export const tread=.8,steps=35;
export function grade(s:number){
  // Four metres of level paving at both ends of each flight.
  let start=0,y=17;
  for(const a of flights){
    const landing=a-4,slope=start ? .2 : .158;
    if(s<landing)return y+(s-start)*slope;
    y+=(landing-start)*slope;
    if(s<a+steps*tread+4)return y+7*clamp((s-a)/(steps*tread));
    y+=7;start=a+steps*tread+4;
  }
  return y+(86-y)*clamp((s-start)/(pathLength-7-start));
}
export function pathPoint(s:number){
  let lo=0,hi=curve.length-1;
  while(hi-lo>1){
    const i=(hi+lo)>>1;
    if(curve[i].s<s)lo=i;else hi=i;
  }
  const a=curve[lo],b=curve[hi],t=clamp((s-a.s)/(b.s-a.s));
  return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:grade(s),yaw:Math.atan2(b.x-a.x,b.z-a.z)};
}

// Only project onto nearby segments during tile generation and physics queries.
const cells=new Map<number,number[]>();
const key=(x:number,z:number)=>floor(x/8)+64*floor(z/8);
for(let i=1;i<curve.length;i++){
  const a=curve[i-1],b=curve[i];
  for(let x=floor((min(a.x,b.x)-6)/8);x<=floor((max(a.x,b.x)+6)/8);x++)
    for(let z=floor((min(a.z,b.z)-6)/8);z<=floor((max(a.z,b.z)+6)/8);z++){
      const k=x+64*z,list=cells.get(k)??[];
      list.push(i);cells.set(k,list);
    }
}
export function pathDistance(x:number,z:number){
  let best=36,s=0;
  const list=cells.get(key(x,z));
  if(list)for(const i of list){
    const a=curve[i-1],b=curve[i],dx=b.x-a.x,dz=b.z-a.z;
    const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz));
    const d=(x-a.x-t*dx)**2+(z-a.z-t*dz)**2;
    if(d<best){best=d;s=a.s+t*(b.s-a.s);}
  }
  return {d:Math.sqrt(best),s};
}
export const nearWeathertop=(x:number,z:number)=>abs(x-summit.x)<130 && abs(z-summit.z)<130;
export function weathertopHeight(wx:number,wz:number,raw:number){
  const x=wx-summit.x,z=wz-summit.z,r=hypot(x,z);
  if(r>=130)return raw;
  if(r<=27)return 86;
  const a=Math.atan2(x,z),fold=sin(5*a+r*.04)+.74*cos(9*a-.6)+.36*sin(19*a+r*.08);
  const ribs=fold*4.3-4*max(0,cos(14*a+r*.055))**8+sin(x*.42)*cos(z*.31);
  const u=clamp((r-27)/99);
  const flank=17+69*(1-u)**1.32;
  const ledges=.49*sin(flank*1.7+fold)+.18*cos(flank*3.8+x*.13);
  const rock=(ribs+ledges)*smooth((r-27)/9)*smooth((117-r)/41);
  let h=raw+(min(85.9,flank+rock)-raw)*smooth((130-r)/29);
  const {d,s}=pathDistance(x,z);
  if(d<6)h+=(grade(s)-h)*smooth((6-d)/3.55);
  return 86+(h-86)*smooth((r-27)/1.8);
}

// Angles run east from south. Leave gaps on the west, northeast and south.
export const ramparts=Array.from({length:64},(_,i)=>{
  const yaw=(i+.5)*PI/32;
  const courses=[2,5,8,13,11,6,3,1,4,7,12,15,10,5,2,0,0,4,7,11,16,13,10,17,19,14,9,4,
    0,0,0,0,0,0,0,0,6,10,16,20,17,11,8,3,1,5,9,14,11,6,0,0,2,6,10,8,4,3,9,6,3,2,1,1];
  // Two high shoulders survive on either side of the southern breach.
  const remnant=[0,0,8.1,10.35,9.4,6.3,4.8,2.3];
  const edge=min(i,63-i);
  const height=edge<remnant.length ? remnant[edge]*(i<32?1:.89) : courses[i]*.46;
  return {x:22*sin(yaw),z:22*cos(yaw),yaw,height,depth:2+.23*cos(7*yaw)};
}).filter(p=>p.height);
const pillars=[6.6,2.4,4.8,1.5,5.7,3,6.9,2.1,4.4,1.3,6.1,2.7].map((height,i)=>{
  const a=(i+.5)*PI/6+.04*sin(i*4),r=16.4+.8*cos(i*3);
  return {x:r*sin(a),z:r*cos(a),y:height/2,height,width:1.55+.18*sin(i),depth:1.6};
});
export const weathertopPosts=()=>pillars;
// Surviving arch and the two severed springers share oriented collision boxes.
export const arcade=[-1,1].flatMap(sign=>[
  {x:sign*4,y:3.1,w:2.1,h:6.2,roll:0},
  ...Array.from({length:12},(_,i)=>{
    const stub=i>=8,a=((stub?i-8:i)+.5)*PI/16;
    return {x:sign*(stub?8-4*cos(a):4*cos(a)),y:6.2+4*sin(a),w:1.9+.23*cos(i*4),h:1,roll:sign*(stub?-a:a)};
  })
]);
export function weathertopBlocked(x:number,y:number,z:number,mask=0){
  if(abs(x)>25 || abs(z)>25 || y>12 || y< -2)return false;
  if(pillars.some((p,i)=>!(mask&1<<i) && y<p.height && hypot(x-p.x,z-p.z)<p.width/2+.24))return true;
  if(abs(z+21)<1.5 && arcade.some(p=>{
    const c=cos(p.roll),s=sin(p.roll),dx=x-p.x,dy=y+.9-p.y;
    return abs(c*dx+s*dy)<p.w/2+.2+.9*abs(s) && abs(c*dy-s*dx)<p.h/2+.2+.9*abs(c);
  }))return true;
  return ramparts.some(p=>{
    const dx=x-p.x,dz=z-p.z,c=cos(p.yaw),s=sin(p.yaw);
    return y<p.height && abs(dx*c-dz*s)<1.39 && abs(dx*s+dz*c)<p.depth/2+.22;
  });
}
export function weathertopDeck(x:number,z:number){
  const {d,s}=pathDistance(x,z);
  if(d>1.68)return;
  for(const start of flights)if(s>=start && s<start+steps*tread)
    return grade(start)+.2*(1+floor((s-start)/tread))-summit.y;
}

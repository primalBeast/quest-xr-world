import { cirithTemplate } from "./cirithUngol.ts";
import type { LodBand } from "./lod.ts";

const {abs,max,min,sin,cos,PI}=Math;
const clamp=(v:number)=>max(0,min(1,v));
function ease(v:number){const t=clamp(v);return t*t*(3-2*t);}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
export const osgiliathTemplate=cirithTemplate;
export const west="osgiliath-west",east="osgiliath-east",bridge="osgiliath-great-bridge",dome="osgiliath-stone";
export const osgiliathSites=[
  {id:west,name:"Western Osgiliath",x:2380,y:12,z:3640,radius:60},
  {id:east,name:"Eastern Osgiliath",x:2572,y:14,z:3630,radius:65},
  {id:bridge,name:"Great Bridge of Osgiliath",x:2473,y:4.5,z:3640,radius:78},
  {id:dome,name:"Tower of the Stone",x:2575,y:18,z:3655,radius:54}
];
export const osgiliathSite=(id:string,objectId=id)=>
  (id===osgiliathTemplate || id===objectId) && objectId.startsWith("osgiliath-") ?
    osgiliathSites.find(s=>s.id===objectId):undefined;
export const osgiliathLod:LodBand={near:148,mid:480,far:1450,hide:4200,hysteresis:8,crossfade:20};
export const osgiliathArrivals=[
  {id:"osgiliath",name:"Osgiliath",at:{x:2390,y:12,z:3640},look:{x:2473,z:3640}},
  {id:"osgiliath-bridge",name:"Osgiliath Bridge",at:{x:2565,y:14,z:3640},look:{x:2473,z:3640}}
];

export const nearOsgiliath=(x:number,z:number)=>z>3589 && z<3694 &&
  ((x>2344 && x<2412) || (x>2534 && x<2621));
export const banks=[{id:west,x:2400,s:-1},{id:east,x:2546,s:1}];
export const stairZ=3623;
export const southTerrace=Array.from({length:4},(_,i)=>({x:2538.8+i*3.2,y:7.78+1.12*i}));
export function bankGrade(x:number,z:number){
  const e=x>2473,d=e?x-2546:2400-x;
  const street=abs(z-3640);
  let h=e?13+ease(d/15):12-.64*(1-ease(d/10));
  if(e){
    h-=ease((3635-z)/10);
    const approach=2*ease((abs(x-2575)-3)/2);
    h+=4*clamp((z-3641-approach)/(6-approach))*ease((x-2554)/9);
    h+=7*ease((x-2588)/11);
  }else{
    h-=ease((z-3644)/10)+ease((z-3659)/9);
    h+=(3+8*ease((3629-z)/16))*ease((2377-x)/13)*(1-ease((z-3622)/11));
  }
  // Keep the quay level even under the roadway. A side stair cuts
  // through the revetment on each bank north of the abutment.
  const landing=mix(ease((d+1.9)/2),ease((d+1)/11),1-ease((abs(z-stairZ)-2)/1.5));
  return mix(8.16,h,mix(landing,ease((d+1.9)/1.9),1-ease((street-6)/2)));
}
export function osgiliathHeight(x:number,z:number,raw:number){
  const edge=max(2360-x,x-2605,3605-z,z-3678,0);
  const shore=ease((abs(x-2473)-61)/3);
  return mix(raw,bankGrade(x,z),shore*(1-ease(edge/16)));
}

export const arcades=[
  {id:west,x:2366,z:3655,y:11,gap:2},{id:west,x:2367,z:3634,y:12,gap:4},
  {id:east,x:2552,z:3618,y:13,gap:1},{id:east,x:2554,z:3634,y:14,gap:3}
];
export const columnX=(x:number,i:number)=>x+i*5.35;
// Each row leaves alleys between the shells. The two river squares
// and the forecourt west of the dome stay open.
const rows=[
  [3611,2370,2381,2393],[3611,2554,2566,2577,2588,2600],
  [3627.5,2365,2377,2388],[3628,2559,2570,2582,2595],
  [3649,2365,2376,2394],[3647,2598],
  [3662,2366,2378,2391],[3657,2598],
  [3673,2371,2383,2395],[3673,2553,2565,2577,2589,2600],
  [3619,2594],[3637,2600],[3664,2552],[3639,2365],[3640,2590]
];
export const ruins=rows.flatMap(([z,...xs])=>xs.map(x=>({x,z}))).map(({x,z},i)=>{
  const tower=[1,6,10,15,21,27].includes(i);
  const w=8.3+1.1*sin(i*33),d=7.6+.85*cos(i*21);
  return {id:x<2473?west:east,x,z,i,w,d,y:bankGrade(x,z),h:i===17?2.3:tower?32+4*sin(i):13+4*(i%3)+2.1*cos(i),tower};
});
export const piers=[2429.2,2446.4,2499.6,2516.8];
export const parapets=Array.from({length:20},(_,i)=>({i,d:71-i*2.34}))
  .filter(({i})=>![3,9,12,17].includes(i));
// Both carriageways rise over their vaults. The eastern spans still
// carry the high crown. Keep the quay passage clear under both springers.
export const deckY=(x:number)=>x<2473
  ?11.36+3.34*sin(PI*min(31,x-2400)/62)
  :13+2.2*sin(PI*min(54,2546-x)/108);
// Interpolate the exact vertices used by the near and middle deck meshes.
export const fractureSegments=40;
export function fracture(z:number,s:number){
  const sample=(i:number)=>{
    const v=3632.5+i*15/fractureSegments;
    return 24.6+1.34*sin(v*2.3+s)+.78*cos(v*4)+s*.63;
  };
  const u=(z-3632.5)*fractureSegments/15,i=Math.floor(u);
  return mix(sample(i),sample(i+1),u-i);
}
export const steps=Array.from({length:20},(_,i)=>({z:3641+(i+.5)*.3,y:14+(i+1)*.2}));
export const approachSteps=(x:number,s:number)=>Array.from({length:36},(_,i)=>{
  const u=x+s*(-1+(i+.5)*11/36);
  return {x:u,y:bankGrade(u,stairZ)+.06};
});
export const quaySteps=(s:number)=>Array.from({length:12},(_,i)=>({
  x:2473+s*(64-(i+.5)*.38),y:8.2-(i+1)*.21,z:3656
}));

function fireSites(id:string){
  const sides=[-1,1];
  if(id===bridge)return sides.flatMap(s=>[66,48,32].flatMap(d=>sides.map(t=>{
    const x=2473+s*d;
    return [x,deckY(x),3640+t*5.36];
  })));
  if(id===dome)return [[2571,17.65,3646],[2579,17.65,3646],[2572,18,3659],[2578,18,3659],
    [2564,18,3652],[2564,18,3658],[2547,13,3645],[2547,13,3651],
    ...[7,9,11,13].map(i=>{
      const a=(i+.5)*PI/8;
      return [2575+10.3*cos(a),38.91,3655+10.3*sin(a)];
    })];
  return (id===east?[2550,2560,2581]:[2374,2388,2398]).flatMap(x=>sides.map(t=>{
    const z=3640+t*4.35;
    return [x,bankGrade(x,z),z];
  }));
}
const firePositions=new Map(osgiliathSites.map(({id})=>[id,fireSites(id)]));
export const osgiliathFires=(id:string)=>firePositions.get(id)!;

// Shared metre-space silhouettes for damage, navigation and rendering.
function buildPosts(id:string){
  const site=osgiliathSite(id)!;
  const post=(x:number,y:number,z:number,width:number,height:number,depth=width)=>
    ({x:x-site.x,y:y+height/2-site.y,z:z-site.z,width,height,depth});
  if(id===bridge)return piers.map(x=>post(x,3,3640,5,deckY(x)-3.83,15));
  if(id===dome)return [-1,1].flatMap(a=>[-1,1].map(b=>post(2575+10*a,16,3655+9*b,2.4,18)));
  const row=arcades.find(a=>a.id===id && a.z===3634)!;
  return [1,2,3,4].map(i=>post(columnX(row.x,i),row.y-2,row.z,1.1,7));
}
const frames=new Map(osgiliathSites.map(({id})=>[id,buildPosts(id)]));
export const osgiliathPosts=(id:string)=>frames.get(id)!;
export function osgiliathDeck(id:string,x:number,z:number){
  const u=x-2473,v=abs(z-3640);
  if(id===bridge){
    if(v<=7.5 && abs(u)<=73 && abs(u)>=fracture(z,Math.sign(u)))return deckY(x);
  }else if(id===dome){
    if(abs(x-2575)<=3 && z>=3641 && z<3647)return steps[Math.floor((z-3641)/.3)].y;
    if(abs(x-2575)<=10 && abs(z-3655)<=8)return 18.06;
  }else{
    const s=id===west?-1:1,d=s*u;
    if(id===east && abs(z-3679)<=6){
      const ledge=southTerrace.find(t=>abs(t.x-x)<=1.6);
      if(ledge)return ledge.y;
    }
    if(d>=64 && d<=71 && v<=33)return 8.2;
    if(abs(z-stairZ)<=2 && d>=72 && d<83){
      const u=72+(.5+Math.floor((d-72)*36/11))*11/36;
      return bankGrade(2473+s*u,stairZ)+.06;
    }
    if(abs(z-3656)<=2.5 && d<64 && d>59.44)return 8.2-.21*Math.ceil((64-d)/.38);
    if(abs(z-3616)<1.5 && d>=57 && d<64)return 8.18;
  }
}
export function osgiliathBlocked(id:string,x:number,y:number,z:number,mask:number){
  const site=osgiliathSite(id)!;
  if(abs(x-site.x)>site.radius || abs(z-site.z)>site.radius)return false;
  const within=(cx:number,cz:number,w:number,d:number)=>abs(x-cx)<w/2+.24 && abs(z-cz)<d/2+.24;
  for(const [u,h,v] of osgiliathFires(id))
    if(y>h-.65 && y<h+1.8 && within(u,v,.64,.64))return true;
  for(const [i,p] of osgiliathPosts(id).entries()){
    if(mask&1<<i || y>=site.y+p.y+p.height/2-.04)continue;
    const dx=abs(x-site.x-p.x),dz=abs(z-site.z-p.z);
    if(within(site.x+p.x,site.z+p.z,p.width,p.depth) ||
      (id===bridge && dx<2.7 && dz<10.8-dx*1.2))return true;
  }
  if(id===bridge){
    const d=abs(x-2473),v=abs(z-3640);
    if(d>73 || d<22)return false;
    if(d>70 && v<7.6 && y<deckY(x)-.4)return true;
    if((abs(d-28)<1 || abs(d-43.8)<1) && abs(v-6.9)<1 && y>=deckY(x)-.5 && y<deckY(x)+3)return true;
    if(d<70 && d>66 && v>5.35 && v<8.42 && y>=deckY(x)-.5 && y<deckY(x)+7)return true;
    if(y>=deckY(x)-.5 && y<deckY(x)+1 && abs(v-6.9)<.68 && parapets.some(p=>abs(d-p.d)<1.26))return true;
    return y>=deckY(x)-.5 && y<deckY(x)+10 && abs(d-44)<2.5 && abs(z-3640-Math.sign(x-2473)*5.65)<1.98;
  }
  if(id===dome){
    const a=abs(x-2575),b=abs(z-3655);
    return y<34 && ((abs(a-10)<.94 && b<8 && (x>2575 || b>2.4)) ||
      (abs(b-8)<.94 && a<9 && (z>3655 || a>2.5)) ||
      within(2575,3658,1.7,1.7) && y<19.5 || Math.hypot(x-2554,z-3648)<5.5);
  }
  if(id===east && abs(z-3679)<=6){
    if(southTerrace.some(t=>abs(t.x-x)<=1.6 && y<t.y-.25))return true;
    if(abs(x-2539.5)<1 && y<12)return true;
    if(abs(x-2542.6)<.84 && y<15 && abs(z-3673-Math.round((z-3673)/4)*4)<.84)return true;
  }
  const bank=id===west?2400:2546;
  if(abs(x-bank)<2.06 && (x-bank)*(id===west?-1:1)<=0 && abs(z-stairZ)>3 && abs(z-3640)>7.6 && abs(z-3640)<33 &&
    y<bankGrade(bank,z)-.5)return true;
  if(within(id===west?2385:2565,3640+Math.sign(z-3640)*4.75,1.85,1.85) && abs(z-3640)>3.5 && y<19)return true;
  if(abs(abs(z-3640)-4.5)<.88 && abs(x-(id===west?2380.3:2587.3))<2 && y<bankGrade(x,z)+2.1)return true;
  for(const r of ruins)if(r.id===id && y<r.y+r.h && within(r.x,r.z,r.w,r.d))return true;
  for(const a of arcades)if(a.id===id && y<a.y+7)for(let i=0;i<=6;i++){
    if(a.z===3634 && i>0 && i<5)continue;
    if(within(columnX(a.x,i),a.z,1.1,1.1))return true;
  }
  return false;
}

import type { Hydrology } from "./heightmap.ts";
import type { LodBand } from "./lod.ts";
import type { AssetTemplate } from "./schema.ts";

export const ereborPeak={x:4184.044,y:1119.95,z:-4340.12};
export const ereborSites=[
  {id:"erebor-gate",name:"Erebor Front Gate",x:4400,y:40,z:-4020,radius:165},
  {id:"erebor-dale",name:"Dale",x:4415,y:30,z:-3890,radius:85},
  {id:"erebor-ravenhill",name:"Ravenhill",x:4280,y:162,z:-3830,radius:35},
  {id:"erebor-laketown",name:"Lake-town",x:4440,y:26,z:-3600,radius:98}
];
export const smaugAnchor={id:"erebor-smaug",name:"Smaug",...ereborPeak,y:1265};
export const ereborArrivals=[
  {id:"erebor-front-gate",name:"Erebor Front Gate",at:{x:4400,y:34,z:-3956},look:{x:4400,z:-4020}},
  {id:"dale",name:"Dale",at:{x:4415,y:31,z:-3856},look:{x:4400,z:-4020}},
  {id:"lake-town",name:"Lake-town",at:{x:4440,y:29,z:-3530},look:{x:4440,z:-3650}}
];
export function ereborSite(id:string){
  return id.startsWith("erebor-")?ereborSites.find(s=>s.id===id):undefined;
}
export const ereborLod:LodBand={near:170,mid:780,far:1800,hide:5200,hysteresis:10,crossfade:24};
export const smaugLod:LodBand={...ereborLod,near:200,mid:600,far:1850};
export const ranges=(b:LodBand)=>[b.near,b.mid,b.far,b.hide];
export const ereborTemplates:AssetTemplate[]=[...ereborSites,smaugAnchor].map(({id,name})=>{
  const dragon=id===smaugAnchor.id;
  return {id,name,version:1,category:dragon?"prop":"building",interactive:!dragon,movable:false,
    color:dragon?"#7a3020":"#77766a",roughness:.85,metalness:.03,
    lod:ranges(dragon?smaugLod:ereborLod).map((maxDistance,level)=>({level,maxDistance,primitive:dragon?"sphere":"cabin"}))};
});

const smooth=(v:number)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
const blend=(a:number,b:number,t:number)=>a+(b-a)*smooth(t);
// Profiles run north to south. Keep terrain and water on the same interpolated banks.
const river=[
  [-4011,4434,14],[-3986,4431,16],[-3955,4420,15],[-3930,4414,16],
  [-3908,4413,14],[-3884,4417,16],[-3856,4415,18],[-3836,4412,17],[-3814,4415,26]
];
const lake=[
  [-3820,4401,4429],[-3765,4399.972,4438],[-3729,4388,4459.288],
  [-3706,4380.2,4484],[-3680,4354,4499],[-3630,4323,4502],
  [-3598,4320,4505],[-3555,4334,4501],[-3528.148,4388,4501.656],[-3523,4403,4500]
];
function sample(profile:number[][],z:number,i:number){
  let j=1;
  while(j<profile.length-1 && z>profile[j][0])j++;
  const a=profile[j-1],b=profile[j];
  return a[i]+(b[i]-a[i])*Math.min(1,Math.max(0,(z-a[0])/(b[0]-a[0])));
}
export function adjustEreborHydrology(data:Hydrology){
  const ring=data.lakes.find(l=>l.y===26 && l.rings[0]?.some(p=>Math.hypot(p.x-4408.448,p.z+3884.044)<1))?.rings[0];
  const line=data.rivers.find(r=>r[0]?.y===26 && Math.hypot(r[0].x-4395.92,r[0].z+3980.068)<1);
  if(!ring || !line)return;
  const north=ring.filter(p=>p.z< -3528);
  ring.splice(ring.indexOf(north[0]),north.length,...lake.slice().reverse().map(([z,x])=>({x,z})),
    ...lake.slice(0,-1).map(([z,,x])=>({x,z})));
  line.splice(0,line.length,...river.map(([z,x,width])=>({x,y:26,z,width})));
}
export function nearErebor(x:number,z:number){
  return x>4238 && x<4525 && z> -4110 && z< -3523;
}
export function ereborHeight(x:number,z:number,raw:number){
  if(!nearErebor(x,z))return raw;
  if(x<4320 && z< -3780){
    const r=Math.max(Math.abs(x-4280),Math.abs(z+3830));
    return blend(raw,161.86,(40-r)/19);
  }
  let h=raw;
  const u=Math.abs(x-4400),v=z+4020,d=Math.abs(x-4415);
  if(z< -3800){
    const gate=39.9-6*smooth((v-22)/20)+ (119+11*Math.sin(x*.3)+6*Math.sin(x*.81))*smooth((-v-20)/27);
    const bank=29.86+3*smooth((d-24)/5)+3*smooth((d-41)/5);
    const valley=blend(gate,bank,(v-68)/12);
    const extent=blend(u-51,d-60,(v-33)/40);
    h=blend(raw,valley,Math.min((24-extent)/24,(z+4110)/37,(-3800-z)/20));
    const channel=Math.abs(x-sample(river,z,1))-sample(river,z,2)/2;
    h=blend(h,23.4,Math.min((2-channel)/4,(z+4015)/5,(-3808-z)/7));
  }
  if(z>= -3830){
    const margin=Math.min(x-sample(lake,z,1),sample(lake,z,2)-x,z+3820);
    const cut=blend(28,22.7,(margin+2)/5);
    h=blend(h,Math.min(h,cut),Math.min((margin+10)/9,(-3523-z)/9));
  }
  return h;
}

// Building plans and collision coordinates are relative to each saved pivot.
export const sides=[-1,1],bridges=[-34,0,34],quays=[-37,-14,14,37];
export const terraces=[{x:18,w:12,y:0},{x:32.5,w:17,y:3},{x:48,w:14,y:6}];
export const ruins=sides.flatMap(s=>terraces.flatMap(({x,y},i)=>
  [-43,-25,-12,12,25,43].map((z,j)=>({x:s*(x+Math.sin(j*4+i)),z,y,h:5+3*Math.sin(j*9+i+s),seed:i*11+j+s*19}))
    .filter(p=>!(i===1 && Math.abs(p.z)===12) && !(i===2 && Math.abs(p.z)===43))));
export const towers=[{x:-33,z:-10,y:3,h:28},...sides.flatMap(s=>sides.map(t=>({x:s*48,z:t*43,y:6,h:15+s+t})))];
export const houses=quays.flatMap((x,i)=>Array.from({length:10},(_,j)=>({
  x:x+Math.sign(x)*1.4,z:(j-4.5)*13,stories:2+(i+7*j)%3,w:7.8+Math.sin(j*3+i)
})).filter(p=>!(i===2 && Math.abs(p.z)<10)));
export const bridgeRise=(x:number,span:number)=>Math.max(0,1-(x/span)**2);
export function ereborDeck(id:string,x:number,z:number){
  const a=Math.abs(x),b=Math.abs(z);
  switch(id){
    case "erebor-gate":
      if(z>=-17 && z<=26 && a<=(z<0?9:24))return 0;
      if(a<=9 && z>26 && z<=44)return -.2*Math.ceil((z-26)/.6);
      if(a<=10 && z>44 && z<=68)return -6;
      break;
    case "erebor-dale":
      if(b>50)return;
      if(a<=12 && bridges.some(v=>Math.abs(z-v)<=3))return bridgeRise(x,12);
      if(Math.abs(z-34)<=2.5){
        if(a>=18 && a<=24)return .2*Math.ceil((a-18)/.4);
        if(a>=35 && a<=41)return 3+.2*Math.ceil((a-35)/.4);
      }
      return terraces.find(t=>Math.abs(a-t.x)<=t.w/2)?.y;
    case "erebor-ravenhill":
      if(a<=16 && b<=15)return a<=10 && b<=9?2:a<=3 && z>9?2-.2*Math.ceil((z-9)/.6):0;
      break;
    case "erebor-laketown":
      if(a<=4 && b<=75 || b<=68 && quays.some(v=>Math.abs(x-v)<=8))return 3;
      if(a<=50 && bridges.some(v=>Math.abs(z-v*1.6)<=2))return 3+1.1*bridgeRise(a-25.5,3.5);
      if(a<=45 && b>=66 && b<=70)return 3;
  }
}
export function ereborPosts(id:string){
  const [x,z,y,height]=id==="erebor-gate"?[13,18,0,6]:id==="erebor-dale"?[16,0,0,4]:
    id==="erebor-ravenhill"?[8,5,2,4]:[3,58,-4,6.5];
  return sides.flatMap(s=>[-5,0,5].map(d=>({x:s*x,z:z+d,y:y+height/2,height,width:.8,depth:.8})));
}
const supports=new Map(ereborSites.map(s=>[s.id,ereborPosts(s.id)]));
export function ereborBlocked(id:string,x:number,y:number,z:number,mask=0){
  const a=Math.abs(x),b=Math.abs(z);
  if(a>56 || b>76 || y< -12)return false;
  if(supports.get(id)?.some((p,i)=>!(mask&1<<i) && Math.abs(x-p.x)<.64 && Math.abs(z-p.z)<.64 &&
    y<p.y+p.height/2 && y+1.8>p.y-p.height/2))return true;
  switch(id){
    case "erebor-gate":
      return z>=-19 && z<=3 && a<=40 && (a>=8.75 || y>28 || z< -16) && y<108 ||
        Math.abs(a-24)<8.3 && Math.abs(z-8)<7.5 && y<47 ||
        Math.abs(a-21)<4.3 && Math.abs(z-23)<4.3 && y<14 ||
        Math.abs(a-9)<.7 && z>26 && z<44 && y<2;
    case "erebor-dale":
      return towers.some(t=>Math.hypot(x-t.x,z-t.z)<5 && y<t.y+t.h) ||
        ruins.some(r=>Math.abs(x-r.x)<4.3 && Math.abs(z-r.z)<4.3 && y<r.y+r.h &&
          (Math.abs(x-r.x)>3.3 || z<r.z-3.3 || z>r.z+3.3 && Math.abs(x-r.x)>1.4)) ||
        b<50 && Math.abs(z-34)>2.5 && (Math.abs(a-24)<.4 && y<2.5 || Math.abs(a-41)<.4 && y<5.5);
    case "erebor-ravenhill":
      return Math.hypot(x+4,z+3)<4.5 && y<20 || a<16 && b<15 && (a>15 || b>14 && a>3) && y<1.2;
    case "erebor-laketown":
      return houses.some(h=>Math.abs(x-h.x)<4.6 && Math.abs(z-h.z)<h.w/2+.3 && y<7+h.stories*3) ||
        Math.hypot(x-15,z)<5 && y<33 || Math.abs(a-46)<.6 && b<68 && !bridges.some(v=>Math.abs(z-v*1.6)<2) && y<5 ||
        Math.abs(b-70)<.6 && a>4 && a<46 && y<5;
  }
  return false;
}

// Looking down, north is -Z. A positive Y rotation carries east toward north.
export function smaugPose(seconds:number){
  const angle=seconds*.0275,beat=seconds%24,fire=seconds%75;
  const wingPhase=beat*2*Math.PI/3.5;
  const amplitude=smooth(beat/1.2)*smooth((14-beat)/1.2);
  const glow=smooth(fire/1.3)*smooth((4.3-fire)/1.1);
  return {x:ereborPeak.x+1000*Math.cos(angle),z:ereborPeak.z-1000*Math.sin(angle),
    y:1265+32*Math.sin(2*angle)+1.5*amplitude*Math.sin(wingPhase-.8),
    heading:angle,bank:(20+3*Math.sin(angle*3))*Math.PI/180,wingPhase,amplitude,
    gliding:beat>=14,glow,firePhase:fire<1.3?"buildup":fire<3.8?"jet":"idle",
    jet:smooth((fire-1.3)/.35)*smooth((3.8-fire)/.45)};
}

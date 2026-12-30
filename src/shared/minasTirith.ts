import type { AssetTemplate } from "./schema.ts";

// The mountain seam is the diameter of seven nested half ellipses.
export const MINAS_TIRITH_X=2270,MINAS_TIRITH_Y=30,MINAS_TIRITH_Z=3452;
export const aspect=.92;
export function minasTirithWorld({x,z}:{x:number;z:number}){
  return {x:x+MINAS_TIRITH_X,z:z+MINAS_TIRITH_Z};
}
export const minasTirithArrivals=[
  {id:"minas-tirith",name:"Minas Tirith",at:{x:119,y:0,z:0},look:{x:105,z:0}},
  {id:"white-tower",name:"White Tower",at:{x:31,y:150,z:3},look:{x:25,z:-1}}
];
export const minasTirithSites=[
  {id:"minas-tirith-lower",name:"Great Gate and Lower City",x:73,z:0,radius:130},
  {id:"minas-tirith-upper",name:"Mindolluin Prow and Upper City",x:49,z:0,radius:188},
  {id:"minas-tirith-citadel",name:"Citadel and White Tower",x:21,z:0,radius:240}
];
export function minasTirithSite(id:string){
  return id.startsWith("minas-tirith-")?minasTirithSites.find(s=>s.id===id):undefined;
}
export const minasTirithRanges=[190,680,4200];
export const minasTirithTemplates:AssetTemplate[]=minasTirithSites.map(({id,name})=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.84,metalness:.04,color:"#eee6cf",
  lod:minasTirithRanges.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));
export const tiers=[105,91,80,69,58,47,36].map((r,i)=>({
  r,i,y:i*25,gate:i===0||i===6?0:(i%2?1:-1)*.62,
  id:minasTirithSites[Math.floor(i/3)].id
}));
export function arc(r:number,a:number){
  return {x:r*Math.cos(a),z:r*aspect*Math.sin(a),yaw:-Math.atan2(Math.sin(a),aspect*Math.cos(a))};
}
export const gates=tiers.slice(1,6).map(t=>({...arc(t.r,t.gate),id:t.id,y:t.y-25}));
export const gateSteps=Array.from({length:7},(_,j)=>({out:3+j*.34,h:.22*(7-j)}));
function facade(p:{x:number;z:number;yaw:number},x:number,z:number){
  const dx=x-p.x,dz=z-p.z,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  return {out:dx*c-dz*s,along:Math.abs(dx*s+dz*c)};
}
export const tower={x:16,z:-14},pool={x:25,z:0},tree={x:25,z:2.65};
export const steps=Array.from({length:10},(_,i)=>({x:40-(i+.5)*.4,y:148+(i+1)*.2}));
export const prowWidth=(x:number)=>Math.max(.45,8.3-.125*(x-34));
export const homes=tiers.slice(0,6).flatMap(({r,i,y,gate,id})=>{
  const count=Math.floor((r-6)*Math.PI/5.3);
  return Array.from({length:count},(_,j)=>{
    const a=Math.PI*((j+.5)/count-.5),seed=j+37*i;
    const p=arc(r-6.7+1.05*Math.sin(seed*41),a);
    return {...p,id,i,y,a,seed,w:4+.52*Math.sin(seed*17),d:3.6+.66*Math.cos(seed*21),
      h:5.6+2.2*Math.sin(seed*13)+(seed%7===0?5:0)};
  }).filter(p=>p.x>3 && Math.abs(p.z)>(i===0?25:prowWidth(p.x)+3) &&
    Math.abs(p.a-gate)*r>6 && Math.abs(p.a-tiers[i+1].gate)*(r-7)>5.8 && !(i===3 && Math.abs(p.z)<25));
});
export function minasTirithPosts(id:string){
  const site=minasTirithSite(id)!;
  const court=site===minasTirithSites[2],lower=site===minasTirithSites[0];
  const radius=lower?98:62,height=court?10:6;
  return [-1,1].flatMap(sign=>(court?[3,8]:[12,17,22]).map(v=>({
    x:(court?18:Math.sqrt(radius**2-(v/aspect)**2))-site.x,z:v*sign,
    y:(court?150:lower?0:75)+height/2,height,width:.84,depth:.84
  })));
}
const supports=new Map(minasTirithSites.map(s=>[s.id,minasTirithPosts(s.id)]));
function smooth(t:number){
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}
export function nearMinasTirith(x:number,z:number){
  return x>2254 && x<2396 && Math.abs(z-MINAS_TIRITH_Z)<117;
}
export function minasTirithHeight(wx:number,wz:number,raw:number){
  const x=wx-MINAS_TIRITH_X,z=wz-MINAS_TIRITH_Z,r=Math.hypot(Math.max(0,x),z/aspect);
  // Hide the steep transitions behind the retaining faces. The short road
  // ends before the first west-bank triangles, even on the southern bend.
  const apron=smooth((126-x)/5)*smooth((12-Math.abs(z))/6);
  const weight=smooth((x+16)/14)*Math.max(apron,smooth((126-r)/18));
  if(!weight)return raw;
  let y=MINAS_TIRITH_Y-.06;
  for(let i=1;i<tiers.length;i++)y+=25*smooth((tiers[i].r-.45-r)/2.1);
  return raw+(y-raw)*weight;
}
export function minasTirithDeck(id:string,x:number,z:number,reachable:number){
  const u=Math.abs(z),r=Math.hypot(x,z/aspect);
  if(id===tiers[0].id && x>=92 && x<=121 && u<=(x<105?9:4))return 0;
  if(id===tiers[6].id && x>=36 && x<40 && u<=2.5)return steps[Math.floor((40-x)/.4)]?.y??150;
  if(id===tiers[3].id && reachable>=148 && x>=36 && x<=98 && u<=prowWidth(x))return 148;
  for(const g of gates){
    if(g.id!==id || Math.abs(x-g.x)>7 || Math.abs(z-g.z)>7)continue;
    const {along,out}=facade(g,x,z);
    const step=along<=2.3 && gateSteps.find(s=>Math.abs(s.out-out)<=.19);
    if(step)return g.y+step.h;
  }
  const tier=tiers.find(t=>r<=t.r && r>(tiers[t.i+1]?.r??-1));
  if(x>=0 && tier?.id===id)return tier.y;
}
export function minasTirithBlocked(id:string,x:number,y:number,z:number,mask:number){
  const site=minasTirithSite(id)!,u=Math.abs(z);
  if(x< -2 || x>122 || u>100)return false;
  if(supports.get(id)!.some((p,i)=>!(mask & 1<<i) && Math.abs(y-p.y)<p.height/2+.25 &&
    Math.hypot(x-site.x-p.x,z-p.z)<.67))return true;
  const r=Math.hypot(x,z/aspect);
  for(const t of tiers){
    if(t.id!==id)continue;
    const base=t.i?t.y-25:-4;
    if(y+1.8<base || y>t.y+(t.i?2:9))continue;
    if((t.i===0 || t.i===6) && u<(t.i?2.3:2.04) && y>=t.y-(t.i?2.4:.4) && y<t.y+4)continue;
    if(Math.abs(r-t.r)<1.35 || (!t.i && Math.abs(x-105)<3 && Math.abs(u-5.6)<2.8))return true;
  }
  for(const g of gates){
    if(g.id!==id || y<g.y-1 || y>g.y+30)continue;
    const {along,out}=facade(g,x,z);
    if(out> -1 && out<2.96 && along<3.6 || Math.hypot(out-2,along-3.6)<1.72)return true;
  }
  if(id===tiers[3].id && x>=34 && x<=93+5*Math.max(0,y)/148 && u<prowWidth(x)+.2 && y<147.6)return true;
  if(id===tiers[6].id && y>147){
    if(x<16.25 && u<6.3 && y<167 || Math.hypot(x-tower.x,z-tower.z)<3.85 && y<211)return true;
    if(y<154 && (Math.hypot(x-pool.x,z)<2.35 || Math.hypot(x-tree.x,z-tree.z)<.78))return true;
  }
  return homes.some(h=>{
    if(h.id!==id || y+1.8<h.y || y>h.y+h.h)return false;
    const {out,along}=facade(h,x,z);
    return Math.abs(out)<h.d/2+.23 && along<h.w/2+.23;
  });
}

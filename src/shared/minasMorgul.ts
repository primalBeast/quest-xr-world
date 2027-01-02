import { cirithTemplate } from "./cirithUngol.ts";
import type { LodBand } from "./lod.ts";

export const morgulTemplate=cirithTemplate;
export const bridge="morgul-span",road="morgul-road",gate="morgul-gate",tower="morgul-tower";
export const morgulSites=[
  {id:bridge,name:"White Bridge",x:2900,y:137.4,z:3435,radius:65},
  {id:road,name:"Morgul ascent",x:2898,y:161,z:3386,radius:56},
  {id:gate,name:"Minas Morgul gate",x:2940,y:169.8,z:3386,radius:65},
  {id:tower,name:"Tower of Sorcery",x:2990,y:190,z:3380,radius:102}
];
export const morgulSite=(id:string,objectId=id)=>
  (id===cirithTemplate || id===objectId) && objectId.startsWith("morgul-") ?
    morgulSites.find(s=>s.id===objectId):undefined;
export const morgulLod:LodBand={near:180,mid:485,far:1500,hide:4400,hysteresis:8,crossfade:20};
// The southern span descends to meet the low bank. The main vault
// stays high enough to carry a boat underneath the road.
export const bridgeY=(z:number)=>146-.18*Math.max(0,Math.min(19,z-3442));
export const morgulArrivals=[
  {id:"minas-morgul",name:"Minas Morgul",at:{x:2885,y:139,z:3470},look:{x:2930,z:3386}},
  {id:"morgul-bridge",name:"Morgul Bridge",at:{x:2898.5,y:bridgeY(3454),z:3454},look:{x:2937,z:3386}}
];

const {abs,max,min,hypot}=Math;
const clamp=(v:number)=>max(0,min(1,v));
function ease(v:number){const t=clamp(v);return t*t*(3-2*t);}

// Each rectangle rises along one axis. Landings span the full width at turns.
// The upper flight occupies a slot in the middle court.
function slab(id:string,x:number,u:number,z:number,v:number,y:number,dx=0,dz=0,steps=0){
  return {id,x,u,z,v,y,dx,dz,steps};
}
export const paving=[
  slab(bridge,2895,2905,3409,3442,146),
  slab(bridge,2895,2905,3442,3461,146,0,bridgeY(3461)-146),
  slab(road,2896,2904,3400,3409,146),
  slab(road,2874,2896,3400,3408,151,-5),
  slab(road,2866,2874,3400,3408,151),
  slab(road,2866,2874,3390,3400,154,0,-3),
  slab(road,2866,2874,3382,3390,154),
  slab(road,2874,2932,3382,3390,154,15.8),
  slab(gate,2932,2948,3371,3397,169.8),
  slab(gate,2948,2963,3382,3390,169.8,8.2,0,41),
  slab(gate,2948,2962,3352,3382,178),
  slab(gate,2948,2963,3390,3396,178),
  slab(gate,2962,2963,3380,3382,178),
  slab(gate,2963,2972,3380,3396,178),
  slab(gate,2962,2972,3360,3380,190,0,-12,60),
  slab(gate,2962,2972,3352,3360,190),
  slab(tower,2972,3012,3352,3396,190)
];
export type Slab=typeof paving[number];
export function slabY(s:Slab,x:number,z:number,stepped=true){
  const t=clamp(s.dx?(x-s.x)/(s.u-s.x):(z-s.z)/(s.v-s.z));
  return s.y+(s.dx+s.dz)*(stepped && s.steps?Math.floor(t*s.steps+1e-8)/s.steps:t);
}
export function morgulDeck(id:string,x:number,z:number){
  let h:number|undefined;
  for(const s of paving)if(s.id===id && x>=s.x && x<=s.u && z>=s.z && z<=s.v)
    h=min(h??Infinity,slabY(s,x,z));
  return h;
}

export const nearMorgul=(x:number,z:number)=>x>2846 && x<3075 && z>3280 && z<3540;

// Uplift only the valley flanks. A warped ridge field cuts gullies into
// the smooth heightmap behind the fortress and on the opposite slope.
function escarpment(x:number,z:number){
  const south=ease((x-2908)/40)*ease((z-3442-max(0,2940-x)*.38)/32)*(1-ease((z-3500)/40));
  const rear=ease((x-2880)/54)*ease((3349-z)/29)*ease((z-3280)/34);
  const east=ease((x-3016)/27)*ease((z-3280)/47)*(1-ease((z-3480)/60));
  // Fade the southeast shoulder back into the original Cirith Ungol approach.
  const f=max(south,rear,east)*(1-ease((x-3044)/31))*(1-ease((x+z-6490)/46));
  if(!f)return 0;
  const u=x+.32*z+3*Math.sin(z*.12)+1.1*Math.sin(x*.24);
  const v=z-.21*x+2*Math.cos(x*.17);
  const ridge=abs(Math.sin(.118*u)+.42*Math.cos(.23*v)+.26*Math.sin(.46*u+.39*v));
  return f*(5+14*ridge+4*Math.sin(.31*v+.18*u)+2.3*Math.cos(.81*u-.21*v));
}

function approach(x:number,z:number){
  const t=clamp(((x-2885)*15-(z-3470)*9)/306);
  const cross=((x-2885)*9+(z-3470)*15)/Math.sqrt(306);
  return 139+(bridgeY(3461)-139.08)*t-2.6*ease((-cross-2)/6);
}
export function morgulHeight(x:number,z:number,raw:number){
  raw+=escarpment(x,z);
  if(z>=3450){
    // A fan of scree under the ramp. Keep the approach low on the east
    // side so the bridge doesn't disappear behind the near bank.
    const t=clamp(((x-2885)*15-(z-3470)*9)/306);
    const d=hypot(x-2885-15*t,z-3470+9*t);
    const f=(1-ease((d-5)/15))*ease((z-3450)/10);
    const bed=raw+f*(approach(x,z)-raw);
    const abutment=(1-ease((abs(x-2900)-5)/4))*(1-ease(abs(z-3461)/6));
    return bed+abutment*(bridgeY(z)-.08-bed);
  }
  if(z>=3420)return raw;
  let weight=0,sum=0,edge=Infinity;
  for(const s of paving){
    if(s.id===bridge)continue;
    const d=hypot(max(s.x-x,x-s.u,0),max(s.z-z,z-s.v,0));
    if(d>=20)continue;
    const w=(1-ease(d/20))/(1+d*d*d);
    weight+=w;
    sum+=w*(slabY(s,x,z,false)-(s.id===road?1.4:3));
    edge=min(d,edge);
  }
  if(!weight)return raw;
  // The northernmost bend of the river is at Z 3409.936.
  const bank=3396+min(15,.44*abs(x-2962));
  return raw+(sum/weight-raw)*(1-ease(edge/20))*(1-ease((z-bank)/8));
}

// West-facing angular curtain with projecting salients, then a higher
// enclosure around the lantern. Each segment peaks at its first end.
export const curtains=[
  [gate,2935,3379,2946,3367,169.8,32],[gate,2939,3395,2946,3397,169.8,32],
  [gate,2946,3367,2936,3353,170,21],[gate,2936,3353,2954,3357,170,25],
  [gate,2954,3357,2960,3351,178,23],[gate,2960,3351,2972,3352,178,21],
  [gate,2946,3397,2956,3394,170,19],[gate,2967,3397,2956,3394,178,23],
  [gate,2967,3397,2972,3394,178,23],
  [tower,2980,3399,2972,3394,190,21],[tower,2980,3399,2992,3394,190,21],
  [tower,3008,3398,2992,3394,190,26],[tower,3008,3398,3013,3380,190,26],
  [tower,3013,3380,3009,3351,190,22],[tower,3009,3351,2972,3352,190,23],
  [tower,2972,3394,2972,3370,190,16]
] as const;
export const keeps=[
  [gate,2944,3361,168,4,36],[gate,2953,3365,178,4,29],[gate,2954,3374,178,3,21],
  [gate,2944,3371,169,3,23],[gate,2946,3394,169,3,22],[gate,2953,3393,178,2.5,24],
  [tower,2981,3365,190,3,23],[tower,2991,3360,190,4,33],[tower,3001,3361,190,3,29],
  [tower,3007,3371,190,4,37],[tower,3006,3383,190,3,21],[tower,3002,3391,190,3,29],
  [tower,2977,3391,190,3,20],[tower,2984,3392,190,2,16]
] as const;
const lamps=[
  [bridge,[[2884.4,approach(2884.4,3465.5),3465.5],[2891,approach(2891,3469),3469],
    ...[-4,4].flatMap(a=>[3416,3430,3444,3458].map(z=>[2900+a,bridgeY(z),z]))]],
  [road,[[2885,148.5,3407],[2867,151,3407],[2873,152.5,3395],[2867,154,3383],
    ...[2880,2895,2910,2925].flatMap(x=>[3383,3389].map(z=>[x,154+15.8*(x-2874)/58,z]))]],
  [gate,[[2934,169.8,3381],[2934,169.8,3391],[2947,169.8,3382],[2947,169.8,3390],
    [2964,178,3382],[2964,178,3390],[2971,184,3370],[2963,184,3370],[2964,190,3355]]],
  [tower,[[2975,190,3364],[2975,190,3376],[2975,190,3384],[2990,190,3385],[2990,190,3375],[2990,190,3393]]]
] as const;
export const morgulLamps=(id:string)=>lamps.find(l=>l[0]===id)![1];
function posts(site:typeof morgulSites[number]){
  const post=(x:number,y:number,z:number,width:number,height:number,depth=width)=>
    ({x:x-site.x,y:y+height/2-site.y,z:z-site.z,width,height,depth});
  switch(site.id){
    case bridge:return [3420,3450].flatMap(z=>[2896.7,2903.3].map(x=>post(x,130,z,3.2,bridgeY(z)-131,3)));
    case road:return [2888,2916].flatMap(x=>[3382.5,3389.5].map(z=>post(x,morgulDeck(road,x,z)!-4,z,1.15,5.25)));
    case gate:return [2936,2946].flatMap(x=>[3381,3391].map(z=>post(x,167,z,2,16)));
    default:return [2981,2999].flatMap(x=>[3372,3388].map(z=>post(x,186,z,2.6,18)));
  }
}
const frames=new Map(morgulSites.map(s=>[s.id,posts(s)]));
export const morgulPosts=(id:string)=>frames.get(id)!;
export function morgulBlocked(id:string,x:number,y:number,z:number,mask:number,open:boolean){
  const s=morgulSite(id)!;
  if(abs(x-s.x)>s.radius || abs(z-s.z)>s.radius)return false;
  for(const [i,p] of morgulPosts(id).entries())
    if(!(mask&1<<i) && y<s.y+p.y+p.height/2 && abs(x-s.x-p.x)<p.width/2+.2 && abs(z-s.z-p.z)<p.depth/2+.2)return true;
  for(const [u,h,v] of morgulLamps(id))if(y>h-.6 && y<h+2.2 && hypot(x-u,z-v)<.58)return true;
  if(id===bridge)return y>bridgeY(z)-1 && ((abs(z-3435)<26 && abs(abs(x-2900)-4.6)<.62 && y<bridgeY(z)+1.1) ||
    (abs(z-3411)<1.55 && abs(abs(x-2900)-4)<1.45 && y<152));
  if(id===road)return false;
  if(id===gate){
    const a=abs(z-3386);
    if(y<187 && x>2938 && x<2944 && a<9 && (a>5 || (!open && abs(x-2940)<.6) || (open && a>4.4)))return true;
  }else if(y<254 && hypot(x-2990,z-3380)<10.6 && hypot(x-2990,z-3380)>8 && !(x<2990 && abs(z-3380)<2.7))return true;
  for(const [owner,a,b,h,r,l] of keeps)if(owner===id && y<h+l && hypot(x-a,z-b)<r+.25)return true;
  for(const [owner,a,b,u,v,h,l] of curtains){
    if(owner!==id || y>h+l+6)continue;
    const t=clamp(((x-a)*(u-a)+(z-b)*(v-b))/((u-a)**2+(v-b)**2));
    if(hypot(x-a-t*(u-a),z-b-t*(v-b))<1.52)return true;
  }
  return false;
}

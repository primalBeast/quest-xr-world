import type { AssetTemplate } from "./schema.ts";

// Culvert centre. Local metres east (+X) and uphill/south (+Z), absolute Y.
// Models are authored facing north, with no rotation at placement.
export const HELMS_X=-1381, HELMS_Z=2345, HELMS_YAW=0;
export const HELMS_FRONT={x:0,z:-1};
export const helmsLocal=(x:number,z:number)=>({x:x-HELMS_X,z:z-HELMS_Z});
export const helmsWorld=({x,z}:{x:number;z:number})=>({x:x+HELMS_X,z:z+HELMS_Z});

export const culvert={x:0,z:0,width:11,height:7,waterY:484.6};
export const deepingWall={west:-47,east:25,z:0,y:489,depth:5,height:13};
export const hornburg={x:33,z:6,y:496,width:20,depth:24};
export const hornburgTower={x:28,z:11,height:67,radius:4};
export const greatGate={x:36,z:-6,y:hornburg.y,width:6};
export const causeway={
  foot:{x:36,z:-74,y:451},ramp:{x:36,z:-68,y:451},top:greatGate,width:8
};
export const deepingCoomb={x:-19,z:-58};
export const rearGorge={x:-23,z:30,y:505.4};
export const glitteringCaves={x:-32,z:51,y:517,width:10};
// Compressed to the last cross-valley shelf before the stream bends east.
export const helmsDike={west:-59,east:68,z:-96,y:436,gapWest:6,gapEast:41,depth:9};
export const dikeBanks=[[helmsDike.west,helmsDike.gapWest],[16,31],[helmsDike.gapEast,helmsDike.east]];
export const helmsSpawn={x:36,z:-71};
export const helmsArrivals=[
  {id:"helms-deep",name:"Helm's Deep",at:helmsSpawn,look:greatGate},
  {id:"hornburg",name:"Hornburg",at:rearGorge,look:hornburgTower}
];

// Conservative bounds from each saved anchor for XR targeting and direct hits.
export const helmsSites=[
  {id:"helms-wall",radius:48,name:"Deeping Wall",x:-18,z:deepingWall.z},
  {id:"helms-hornburg",radius:85,name:"Hornburg",x:hornburg.x,z:hornburg.z},
  {id:"helms-causeway",radius:78,name:"Hornburg Causeway",x:causeway.ramp.x,z:causeway.ramp.z},
  {id:"helms-dike",radius:92,name:"Helm's Dike",x:-22,z:helmsDike.z},
  {id:"helms-caves",radius:26,name:"Glittering Caves of Aglarond",x:glitteringCaves.x,z:glitteringCaves.z}
];
export const helmsRanges=[105,460,4200];
export function helmsSite(id:string){
  return id.startsWith("helms-") ? helmsSites.find(site=>site.id===id) : undefined;
}
export const stair={x:-18,width:3,count:28,run:12,rise:6};
export const span=(causeway.top.z-causeway.ramp.z)/6;
export const incline=(causeway.top.y-causeway.ramp.y)/(6*span);
export const paving=.16;
export function helmsDeck(id:string,x:number,z:number){
  if(id==="helms-causeway" && Math.abs(x-causeway.ramp.x)<=causeway.width/2 &&
    z>=causeway.ramp.z && z<=causeway.top.z)return (z-causeway.ramp.z)*incline+paving;
  if(id==="helms-wall"){
    const {west,east,height,depth}=deepingWall;
    if(x>=west && x<=east && Math.abs(z)<=depth/2)return height;
    const t=(z-depth/2)/stair.run;
    if(Math.abs(x-stair.x)<=stair.width/2 && t>0 && t<=1)
      return height-Math.floor(t*stair.count)*stair.rise/stair.count;
  }
}

// Support centres in object space. The same shafts are instanced by the renderer.
export function helmsPosts(id:string){
  const site=helmsSite(id)!;
  const post=(x:number,z:number,bottom:number,top:number,width=1.25,depth=1.25)=>({
    x:x-site.x,z:z-site.z,y:(bottom+top)/2,height:top-bottom,width,depth
  });
  switch(id){
    case "helms-wall":return [-36,-21,-6.6,6.6,19].map(x=>post(x,-3.05,-4,12));
    case "helms-hornburg":return [24,31.7,40.3,43].map(x=>post(x,-6.55,-6,13))
      .concat([2,12].map(z=>post(22.45,z,-5,13)));
    case "helms-causeway":return Array.from({length:5},(_,i)=>{
      const dz=(i+1)*span;
      return post(causeway.ramp.x,causeway.ramp.z+dz,dz*incline-13,dz*incline-2,7.5,1.55);
    });
    case "helms-dike":return [-42,-30,-18,-6,47,56].map(x=>post(x,helmsDike.z-1,-2,1.25));
    default:return [-6,6].flatMap(x=>[-1,4].map(z=>post(site.x+x,site.z+z,-2,6,2.4,2.6)));
  }
}
export const helmsTemplates:AssetTemplate[]=helmsSites.map(({id,name})=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.91,metalness:0,color:"#817e74",
  lod:helmsRanges.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));

// Shipped river centreline [world Z, world X, surface Y], downstream first.
// The broad water ribbon intersects both banks. Expose only a narrow bed.
const stream=[
  [2207.936,-1384.036,409.02],[2237.592,-1374.148,425.194],
  [2267.252,-1364.264,441.567],[2303.968,-1378.388,462.446],
  [2345.396,-1381.212,484.813],[2386.824,-1384.036,507.51],
  [2428.248,-1386.86,530.529],[2460.732,-1400.984,550.418]
];
function smooth(t:number){
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}
// Signed height above grade. Sink the perimeter to hide intersections with
// coarser terrain tiles. Both the walk surface and mesh use this profile.
export function dikeRelief(x:number,z:number){
  const dz=z-helmsDike.z;
  if(dz < -14 || dz>10)return -1;
  for(const [a,b] of dikeBanks){
    if(x<a || x>b)continue;
    const drift=.78*Math.sin(x*.31)+.42*Math.sin(x*.74);
    const t=(dz-drift)/(dz<drift?14:7.8);
    const margin=Math.min(x-a,b-x);
    const end=smooth((margin-.6)/Math.min((b-a)*.49,8.5+1.25*Math.sin(z*.76+x*.21)));
    const crown=2.78+.21*Math.sin(x*.47)+.13*Math.sin(x*1.18+t*3)+.09*Math.cos(x*2.1-t*6);
    const toe=.62*smooth(1-Math.abs(dz+6)/6);
    return end*(crown*smooth(1-Math.abs(t))+toe)-.52;
  }
  return -1;
}
function blend(a:number,b:number,t:number){return a+(b-a)*smooth(t);}
// Constant grade with a metre of quadratic easing onto each level pad.
function grade(z:number,start:number,end:number){
  const d=Math.max(0,Math.min(z-start,end-z));
  const fraction=(d<1?d*d/2:d-.5)/(end-start-1);
  return z<(start+end)/2?fraction:1-fraction;
}
function valleyFloor(z:number,water:number){
  if(z<helmsDike.z){
    const d=helmsDike.z-z;
    return blend(helmsDike.y-.41*d*d/(d+1),water+4.4,(d-9)/12);
  }
  if(z<deepingWall.z)return helmsDike.y+(deepingWall.y-helmsDike.y)*grade(z,helmsDike.z+3,deepingWall.z-3);
  if(z<rearGorge.z)return deepingWall.y+(rearGorge.y-deepingWall.y)*grade(z,deepingWall.z+3,rearGorge.z-3);
  if(z<glitteringCaves.z)return rearGorge.y+(glitteringCaves.y-rearGorge.y)*grade(z,rearGorge.z+3,glitteringCaves.z-3);
  return blend(glitteringCaves.y,water+4.4,(z-glitteringCaves.z-3)/8);
}
export function nearHelmsDeep(wx:number,wz:number){
  return Math.abs(wx-HELMS_X)<83 && wz>2215 && wz<2445;
}

export function helmsDeepHeight(wx:number,wz:number,base:number){
  if(!nearHelmsDeep(wx,wz))return base;
  const {x,z}=helmsLocal(wx,wz);
  let i=1;
  while(wz>stream[i][0])i++;
  const a=stream[i-1],b=stream[i],t=(wz-a[0])/(b[0]-a[0]);
  const distance=Math.abs(wx-(a[1]+t*(b[1]-a[1])));
  const water=a[2]+t*(b[2]-a[2]);
  // Preserve the longitudinal fall. Broaden the Coomb below the spur.
  const spread=smooth(-z/80);
  const bank=x<0?33+spread*12:22+spread*28;
  const floor=valleyFloor(z,water);
  let y=blend(base,floor,(bank+24-Math.abs(x))/24);
  // A flat landing, rising roadbed and rock shelf beneath the keep.
  const {foot,ramp,top,width}=causeway;
  const start=helmsDike.z+helmsDike.depth/2;
  const approach=grade(z,start,foot.z);
  // Leave the vaults open under the straight deck, easing into both abutments.
  const rise=Math.max(0,Math.min(1,(z-ramp.z)/(top.z-ramp.z)));
  const cut=11*smooth((z-ramp.z)/14)*smooth((top.z-z)/14);
  const road=helmsDike.y+approach*(foot.y-helmsDike.y)+rise*(top.y-ramp.y)-cut;

  y=blend(y,hornburg.y,1-Math.max((Math.abs(x-hornburg.x)-hornburg.width/2)/16,
    (Math.abs(z-hornburg.z)-hornburg.depth/2)/14));
  const roadMask=smooth(1-(Math.abs(x-ramp.x)-width/2-1.5)/9);
  y=blend(y,road,roadMask*smooth((z-start+3)/3)*smooth((top.z+6-z)/6));
  let bankMask=0;
  for(const [a,b] of dikeBanks)bankMask=Math.max(bankMask,Math.min(x-a,b-x));
  y-=1.15*smooth(bankMask/8)*smooth(1-Math.abs(z-helmsDike.z+9)/7);
  // Extend the shelf a few metres into the western cliff at the cave mouth.
  y=blend(y,floor,(14-Math.hypot(x-glitteringCaves.x,z-glitteringCaves.z))/8);
  // Fold the cliff back over the blind grotto, leaving the approach level.
  const cliff=smooth((z-glitteringCaves.z-5)/7)*smooth((glitteringCaves.z+34-z)/19);
  y+=cliff*(22+1.25*Math.sin(x*.56+z*.36)+1.1*Math.cos(x*.52-z*.39))*smooth((23-Math.abs(x-glitteringCaves.x))/16);
  // Cut last so neither crossing can impound the stream.
  const scallop=(.56*Math.sin(z*.46+x*.25)+.34*Math.cos(z*.83-x*.43))*smooth(Math.abs(z)/9);
  y=blend(water-1.6,y,(distance-2+scallop)/6);
  return blend(base,y,Math.min((wz-2215)/22,(2445-wz)/25));
}

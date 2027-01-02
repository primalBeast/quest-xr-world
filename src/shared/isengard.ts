import type { AssetTemplate } from "./schema.ts";

// Local metres east (+X) and south (+Z). The gate and balcony face south.
// Ground elevations are absolute. Structure heights are relative to grade.
export const ISENGARD_X=-810, ISENGARD_Z=990, ISENGARD_YAW=0;
export const ISENGARD_FRONT={x:0,z:1};
export const isengardLocal=(x:number,z:number)=>({x:x-ISENGARD_X,z:z-ISENGARD_Z});
export const isengardWorld=({x,z}:{x:number;z:number})=>({x:x+ISENGARD_X,z:z+ISENGARD_Z});

export const nanCurunir={west:-340,east:300,north:-500,south:210};
export const isengardRing={x:0,z:0,radius:96,thickness:8,height:12};
export const isengardPlain={x:0,z:0,y:55,radius:isengardRing.radius-isengardRing.thickness};
export const isengardGate={x:0,z:isengardRing.radius,width:10,height:8,tunnelLength:isengardRing.thickness};
export const isengardRoad={x:0,width:8,startZ:isengardGate.z,endZ:150,endY:44};
export const orthanc={x:0,z:0,y:isengardPlain.y,baseRadius:10,height:94,crown:77};
export const orthancBalcony={x:0,z:7,y:69,width:7.6,depth:6};
export const orthancHorns=[-1,1].flatMap(i=>[-1,1].map(j=>({
  x:i*3,z:j*3,y:orthanc.crown,height:orthanc.height-orthanc.crown
})));

// Leave the axial routes and a perimeter walk clear between excavations.
export const isengardPits=[
  {x:-35,z:49,radius:12,depth:3},{x:47,z:40,radius:14,depth:3.5},
  {x:-64,z:-18,radius:10,depth:2.5},{x:28,z:-33,radius:11,depth:3},
  {x:-26,z:-54,radius:13,depth:3.5},{x:57,z:-42,radius:8,depth:2}
];
export const isengardForges=[
  {x:-60,z:28,width:16,depth:12},{x:54,z:-15,width:18,depth:12},
  {x:-27,z:-26,width:14,depth:10}
];
export const isengardChimneys=isengardForges.flatMap(({x,z},i)=>[
  {x:x-4,z:z-3,height:15+i},{x:x+4,z:z-3,height:12-i}
]);
export const isengardMachinery=[
  {x:-49,z:42},{x:29,z:41},{x:-51,z:-22},{x:26,z:-48},
  {x:-43,z:-55},{x:65,z:-32}
];

export const isengardSpawn={x:0,z:74};
export const orthancSpawn={x:0,z:27};
export const isengardArrivals=[
  {id:"isengard",name:"Isengard",at:isengardSpawn,look:orthanc},
  {id:"orthanc",name:"Orthanc",at:orthancSpawn,look:orthanc}
];
// Restrict fallback searches on sculpted terrain to the open central avenue.
export function onIsengardAvenue(wx:number,wz:number){
  const {x,z}=isengardLocal(wx,wz);
  return Math.abs(x)<=isengardRoad.width/2 && z>=orthanc.baseRadius+8 && z<=isengardPlain.radius-5;
}

export const isengardSites=[
  {id:"isengard-orthanc",name:"Orthanc",x:orthanc.x,z:orthanc.z,radius:96},
  {id:"isengard-ring",name:"Ring of Isengard",x:0,z:0,radius:155},
  {id:"isengard-pits",name:"Excavations of Isengard",x:0,z:-20,radius:105},
  {id:"isengard-forges",name:"Forges of Isengard",x:-27,z:-26,radius:116}
];
export function isengardSite(id:string){
  return id.startsWith("isengard-") ? isengardSites.find(site=>site.id===id) : undefined;
}
export const isengardRanges=[140,500,4200];
export const isengardTemplates:AssetTemplate[]=isengardSites.map(({id,name})=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.78,metalness:.12,color:"#363639",
  lod:isengardRanges.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));

// Centres in saved object space. Keep the ordering stable for brokenPosts.
export function isengardPosts(id:string){
  const site=isengardSite(id)!;
  const post=(x:number,z:number,height:number,width:number)=>({
    x:x-site.x,z:z-site.z,y:height/2,height,width,depth:width
  });
  switch(id){
    case "isengard-orthanc":return orthancHorns.map(({x,z})=>post(x*2,z*2,13,2.4));
    case "isengard-ring":return [-1,1].flatMap(side=>[
      post(side*(isengardGate.width/2+1),isengardGate.z,10,2),
      // Expose the shafts on the inner face instead of burying them in the wall.
      post(side*87,0,12,3),post(side*61.5,-61.5,12,3)
    ]);
    case "isengard-pits":return isengardMachinery.map(({x,z})=>post(x,z,5,1));
    case "isengard-forges":return isengardForges.flatMap(({x,z,width,depth})=>
      [-1,1].map(side=>post(x+side*(width/2-1),z+depth/2,6,1.3)));
    default:return [];
  }
}

// Nearest shipped Isen bank is 187 m from the origin. End all earthworks
// inside that clearance, including the lateral shoulders of the southern road.
const footing=isengardRing.radius+4, limit=170;
export function nearIsengard(wx:number,wz:number){
  return Math.abs(wx-ISENGARD_X)<limit && Math.abs(wz-ISENGARD_Z)<limit;
}
function smooth(t:number){
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}
export function isengardHeight(wx:number,wz:number,base:number){
  if(!nearIsengard(wx,wz))return base;
  const {x,z}=isengardLocal(wx,wz);
  const r=Math.hypot(x,z);
  if(r>=limit)return base;
  const floor=isengardPlain.y;
  if(r<=footing){
    for(const pit of isengardPits){
      const d2=(x-pit.x)**2+(z-pit.z)**2;
      if(d2<pit.radius**2)return floor-pit.depth*smooth((.96-Math.sqrt(d2)/pit.radius)/.52);
    }
    return floor;
  }
  const valley=floor+(base-floor)*smooth((r-footing)/(limit-footing));
  const road=isengardRoad;
  if(z<=road.startZ)return valley;
  const shoulder=smooth(1-(Math.abs(x-road.x)-road.width/2)/14);
  const grade=floor+(road.endY-floor)*smooth((z-footing)/(road.endZ-footing));
  return valley+(grade-valley)*shoulder*smooth((limit-r)/(limit-road.endZ));
}

export const orthancStair={width:4.6,landing:9,run:8,count:20,height:3.6};
export function isengardDeck(id:string,x:number,z:number,maxHeight=Infinity){
  if(id==="isengard-ring"){
    const r=Math.hypot(x,z);
    if(r>=isengardPlain.radius && r<=isengardRing.radius-1.5)return isengardRing.height;
  }
  if(id==="isengard-orthanc"){
    const b=orthancBalcony,s=orthancStair;
    if(b.y<=maxHeight && Math.abs(x-b.x)<=b.width/2 && Math.abs(z-b.z)<=b.depth/2)return b.y;
    if(Math.abs(x)<=s.width/2 && z>=7 && z<=s.landing+s.run)
      return s.height*(1-Math.max(0,Math.floor((z-s.landing)*s.count/s.run))/s.count);
  }
}

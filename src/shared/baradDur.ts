import type { AssetTemplate } from "./schema.ts";

// Local +Z points down the gate approach towards Mount Doom. All three
// assemblies share a pivot at grade. Only the footing elevation is absolute.
export const BARAD_DUR_X=5380, BARAD_DUR_Z=1420, BARAD_DUR_YAW=-Math.PI/4;
const sin=Math.sin(BARAD_DUR_YAW), cos=Math.cos(BARAD_DUR_YAW);
export const BARAD_DUR_FRONT={x:sin,z:cos};
export function baradDurWorld({x,z}:{x:number;z:number}){
  return {x:BARAD_DUR_X+x*cos+z*sin,z:BARAD_DUR_Z+z*cos-x*sin};
}
export function baradDurLocal(wx:number,wz:number){
  const dx=wx-BARAD_DUR_X,dz=wz-BARAD_DUR_Z;
  return {x:dx*cos-dz*sin,z:dz*cos+dx*sin};
}

export const baradDurFooting={y:27,radius:116,limit:170};
export const baradDurSpur={x:0,z:-17,radiusX:68,radiusZ:73,height:22};
export const baradDurBaseTiers=[
  {y:0,height:20,bottom:58,top:57},
  {y:20,height:20,bottom:55,top:54},
  {y:40,height:22,bottom:49,top:48}
];
export const baradDurWall={radius:76,thickness:5,height:15};
export const baradDurGate={x:0,z:baradDurWall.radius,width:12,height:11};
export const baradDurApproach={x:0,width:10,startZ:baradDurGate.z,endZ:baradDurFooting.radius};
const sides=[-1,1];
function radial(radius:number,yaw:number){
  return {x:radius*Math.sin(yaw),z:radius*Math.cos(yaw),yaw};
}
export const baradDurTowers=[
  ...sides.map(side=>({x:side*12,z:74,radius:6,foot:6.18,height:30})),
  ...Array.from({length:7},(_,i)=>({
    ...radial(baradDurWall.radius,[.49,.88,1.82,2.47,3.91,4.96,5.64][i]),radius:5,foot:6,height:[19,34,24,18,32,21,27][i]
  }))
];
// Arc angles run from +Z towards +X. Leave a dry crossing along the gate axis.
export const baradDurLava=sides.map(side=>({
  radius:89,width:13,y:.28,start:side*.115,end:side*2.25
}));

export const baradDurTowerTiers=[
  {y:62,height:53,bottom:24,top:23},
  {y:115,height:52,bottom:20,top:19},
  {y:167,height:47,bottom:16,top:15},
  {y:214,height:26,bottom:14,top:13}
];
export const baradDurButtresses=Array.from({length:12},(_,i)=>({
  ...radial(25,i*Math.PI/6),y:54,width:4,depth:7,topRadius:21,height:[83,112,70,98,119,75,104,68,86,126,95,63][i]
}));
export const baradDurCrown={x:0,z:0,y:240,height:8,bottom:13,top:19};
export const baradDurSpikes=Array.from({length:10},(_,i)=>({
  ...radial(18,i*Math.PI/5),y:246,radius:2.3,height:[8,5,12,9,4,7,5,11,13,6][i]
}));
export const baradDurHorns=sides.map(side=>({
  x:side*9,z:0,y:baradDurCrown.y+baradDurCrown.height,
  tipX:side*21,tipY:280,width:18,depth:22
}));
export const baradDurEye={x:0,z:0,y:267,width:39,height:19,depth:15};

export const baradDurSpawn={x:0,z:110};
export const eyeOfSauronSpawn={x:0,z:320};
export const baradDurArrivals=[
  {id:"barad-dur",name:"Barad-dûr",at:baradDurSpawn,look:baradDurCrown},
  {id:"eye-of-sauron",name:"Eye of Sauron",at:eyeOfSauronSpawn,look:baradDurEye}
];
// Keep searches around edited or blocked arrivals on the open southwest plain.
export function onBaradDurApproach(wx:number,wz:number){
  const {x,z}=baradDurLocal(wx,wz);
  return z>=100 && z<=400 && Math.abs(x)<=z*.25;
}

export const baradDurSites=[
  {id:"barad-dur-base",name:"Fortress of Barad-dûr",x:0,z:0,radius:96},
  {id:"barad-dur-tower",name:"Dark Tower of Barad-dûr",x:0,z:0,radius:244},
  {id:"barad-dur-crown",name:"Crown of Barad-dûr",x:0,z:0,radius:284}
];
export function baradDurSite(id:string){
  return id.startsWith("barad-dur-") ? baradDurSites.find(site=>site.id===id) : undefined;
}
export const baradDurRanges=[180,640,5200];
export const baradDurTemplates:AssetTemplate[]=baradDurSites.map(({id,name})=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.72,metalness:.18,color:"#25242a",
  lod:baradDurRanges.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));

// Object-space support centres. Array order is the saved brokenPosts bit order.
export function baradDurPosts(id:string){
  const post=(x:number,z:number,bottom:number,height:number,width:number)=>({
    x,z,y:bottom+height/2,height,width,depth:width
  });
  switch(id){
    case "barad-dur-base":return sides.flatMap(side=>[
      post(side*(baradDurGate.width/2+1),79,0,15,2),post(side*76,20,0,15,3)
    ]);
    case "barad-dur-tower":return baradDurButtresses.filter((_,i)=>i%2===0)
      .map(({x,z,width})=>post(x,z,62,22,width));
    case "barad-dur-crown":return sides.flatMap(i=>sides.map(j=>post(i*10,j*10,230,14,3)));
    default:return [];
  }
}

export function nearBaradDur(wx:number,wz:number){
  return Math.abs(wx-BARAD_DUR_X)<baradDurFooting.limit && Math.abs(wz-BARAD_DUR_Z)<baradDurFooting.limit;
}
export function baradDurHeight(wx:number,wz:number,base:number){
  const {y,radius,limit}=baradDurFooting;
  const r=Math.hypot(wx-BARAD_DUR_X,wz-BARAD_DUR_Z);
  if(r>=limit)return base;
  if(r<=radius)return y;
  const t=(r-radius)/(limit-radius);
  return y+(base-y)*t*t*(3-2*t);
}

export const roadHeight=.18,roadInnerZ=baradDurBaseTiers[0].bottom;
const step=Math.PI/24;
export const wallPanels=Array.from({length:46},(_,i)=>({
  a:(i+1.5)*step,width:2*(baradDurWall.radius+baradDurWall.thickness/2)*Math.tan(step/2),
  h:baradDurWall.height+Math.floor(4*Math.sin(i*.87)+2*Math.sin(i*4.6))
}));

export function baradDurDeck(x:number,z:number,reachable:number){
  if(reachable>=18 && Math.abs(x)<=12 && z>=baradDurGate.z-4 && z<=baradDurGate.z+3)return 18;
  if(Math.abs(x)<=baradDurApproach.width/2 && z>=roadInnerZ && z<=baradDurApproach.endZ)return roadHeight;
  for(const t of baradDurTowers)if(Math.hypot(x-t.x,z-t.z)<=t.radius)return t.height;
  const angle=(Math.atan2(x,z)+Math.PI*2)%(Math.PI*2);
  const panel=wallPanels[Math.floor(angle/step)-1];
  if(panel && Math.abs(Math.hypot(x,z)*Math.cos(angle-panel.a)-baradDurWall.radius)<=baradDurWall.thickness/2)
    return panel.h;
}

// Ground-level collision envelopes. Leave the gate bore and the whole
// outer circuit open. The raised wall walk is handled separately above.
export function baradDurBlocked(x:number,y:number,z:number){
  const r=Math.hypot(x,z);
  if(r>100 || y>=34)return false;
  if(r<baradDurBaseTiers[0].bottom+.3 ||
    Math.hypot((x-baradDurSpur.x)/baradDurSpur.radiusX,(z-baradDurSpur.z)/baradDurSpur.radiusZ)<1)return true;
  const panel=wallPanels[Math.floor(((Math.atan2(x,z)+2*Math.PI)%(2*Math.PI))/step)-1];
  if(y<(panel?.h??baradDurWall.height) && Math.abs(r-baradDurWall.radius)<baradDurWall.thickness/2+1.1 &&
    (z<0 || Math.abs(x)>baradDurGate.width/2-.35))return true;
  return baradDurTowers.some(t=>y<t.height && Math.hypot(x-t.x,z-t.z)<t.foot+t.radius*.12+.15);
}

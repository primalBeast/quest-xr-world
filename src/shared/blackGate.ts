import type { AssetTemplate } from "./schema.ts";

// Local +Z looks out of Mordor directly towards the Dead Marshes.
export const BLACK_GATE_X=2680, BLACK_GATE_Z=1880;
export const BLACK_GATE_YAW=Math.atan2(2527.236-BLACK_GATE_X,1710.836-BLACK_GATE_Z);
const sin=Math.sin(BLACK_GATE_YAW),cos=Math.cos(BLACK_GATE_YAW);
export const BLACK_GATE_FRONT={x:sin,z:cos};
export function blackGateWorld({x,z}:{x:number;z:number}){
  return {x:BLACK_GATE_X+x*cos+z*sin,z:BLACK_GATE_Z+z*cos-x*sin};
}
export function blackGateLocal(wx:number,wz:number){
  const dx=wx-BLACK_GATE_X,dz=wz-BLACK_GATE_Z;
  return {x:dx*cos-dz*sin,z:dz*cos+dx*sin};
}

const sides=[-1,1];
export const blackGateWall={halfSpan:144,height:54,thickness:10,sweep:16,bays:12};
export const blackGateDoors={x:0,z:0,width:48,height:blackGateWall.height,thickness:7};
const jamb=blackGateDoors.width/2;
export const blackGateLeaves=sides.map(side=>({
  x:side*jamb/2,z:0,hingeX:side*jamb,width:jamb,height:blackGateDoors.height,depth:blackGateDoors.thickness
}));
export const blackGateBastions=sides.map(side=>({x:side*jamb,z:0,radius:7,height:74}));
export const blackGateSpikes={pitch:5,topHeight:9,faceY:41,projection:10,radius:1.1};

// Straight doors, then two parabolic wings sweeping forward to the spurs.
export function blackGateWallZ(x:number){
  return blackGateWall.sweep*(Math.max(0,Math.abs(x)-jamb)/(blackGateWall.halfSpan-jamb))**2;
}
export const blackGatePanels=sides.flatMap(side=>Array.from({length:blackGateWall.bays},(_,i)=>{
  const dx=(blackGateWall.halfSpan-jamb)/blackGateWall.bays;
  const x=side*(jamb+(i+.5)*dx),a=blackGateWallZ(x-dx/2),b=blackGateWallZ(x+dx/2);
  return {x,z:(a+b)/2,width:Math.hypot(dx,b-a),yaw:-Math.atan2(b-a,dx)};
}));
export const blackGateTowers=sides.map(side=>({
  id:side<0?"black-gate-east":"black-gate-west",
  name:side<0?"Eastern Tower of the Teeth":"Western Tower of the Teeth",
  x:side*blackGateWall.halfSpan,z:blackGateWall.sweep,y:18,height:144,foot:23,neck:11,crown:19
}));
export const blackGateSpurs=blackGateTowers.map(t=>({
  x:t.x,z:t.z,radiusX:44,radiusZ:42,height:t.y
}));
export const blackGateCliffs=sides.flatMap(side=>[
  {x:side*202,z:-61,radiusX:77,radiusZ:112,height:132},
  {x:side*201,z:34,radiusX:52,radiusZ:69,height:81},
  {x:side*166,z:59,radiusX:36,radiusZ:46,height:39}
]);

export const blackGateFooting={y:31,halfWidth:164,rear:12,blend:84};
export const blackGateForecourt={halfWidth:116,startZ:10,endZ:164,endY:5.5};
export const blackGateApproach={halfWidth:18,startZ:60,endZ:224};
export const blackGateSpawn={x:0,z:92};
export const towersOfTheTeethSpawn={x:0,z:210};
export const blackGateArrivals=[
  {id:"black-gate",name:"Black Gate",at:blackGateSpawn,look:blackGateDoors},
  {id:"towers-of-the-teeth",name:"Towers of the Teeth",at:towersOfTheTeethSpawn,look:blackGateDoors}
];
export function onBlackGateApproach(wx:number,wz:number){
  const {x,z}=blackGateLocal(wx,wz),a=blackGateApproach;
  return Math.abs(x)<=a.halfWidth && z>=a.startZ && z<=a.endZ;
}

export const blackGateSites=[
  {id:"black-gate-wall",name:"Morannon Wall",x:0,z:0,radius:166},
  {id:"black-gate-doors",name:"Iron Gates of Mordor",x:0,z:0,radius:84},
  ...blackGateTowers.map(({id,name,x,z})=>({id,name,x,z,radius:190}))
];
export function blackGateSite(id:string){
  return id.startsWith("black-gate-") ? blackGateSites.find(site=>site.id===id) : undefined;
}
export const blackGateRanges=[180,640,4200];
export const blackGateTemplates:AssetTemplate[]=blackGateSites.map(({id,name})=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.74,metalness:.28,color:"#29292c",
  lod:blackGateRanges.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));

// Object-relative centres in stable brokenPosts bit order.
export function blackGatePosts(id:string){
  const post=(x:number,z:number,bottom:number,height:number,width:number)=>({
    x,z,y:bottom+height/2,height,width,depth:width
  });
  if(id==="black-gate-wall")return sides.flatMap(side=>[48,96,120].map(x=>
    post(side*x,blackGateWallZ(x)+blackGateWall.thickness/2,0,blackGateSpikes.faceY,3)));
  if(id==="black-gate-doors")return blackGateBastions.flatMap(b=>sides.map(side=>
    post(b.x+side*4,b.z+b.radius-1,0,blackGateDoors.height,2)));
  const tower=blackGateTowers.find(t=>t.id===id);
  return tower ? sides.flatMap(i=>sides.map(j=>post(i*11,j*11,tower.y,30,3))) : [];
}

export function nearBlackGate(wx:number,wz:number){
  if(Math.abs(wx-BLACK_GATE_X)>=310 || Math.abs(wz-BLACK_GATE_Z)>=310)return false;
  const {x,z}=blackGateLocal(wx,wz),f=blackGateFooting;
  return z<blackGateForecourt.endZ && z>-f.rear-f.blend && Math.abs(x)<f.halfWidth+f.blend;
}
function smooth(t:number){
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}
export function blackGateHeight(wx:number,wz:number,base:number){
  const {x,z}=blackGateLocal(wx,wz),f=blackGateFooting,c=blackGateForecourt;
  if(z>=c.endZ || z<=-f.rear-f.blend || Math.abs(x)>=f.halfWidth+f.blend)return base;
  // Extend the level shelf beneath the curved wings. Narrow the earthworks
  // towards the marsh and hand the last 44 m back to the surveyed slope.
  const start=c.startZ+24*smooth(Math.abs(x)/blackGateWall.halfSpan);
  const t=smooth((z-start)/(c.endZ-start));
  const grade=f.y+(c.endY-f.y)*t;
  const width=f.halfWidth+(c.halfWidth-f.halfWidth)*t;
  const weight=(1-smooth((Math.abs(x)-width)/f.blend))*
    (1-smooth((-z-f.rear)/f.blend))*smooth((c.endZ-z)/44);
  return base+(grade-base)*weight;
}

// Heights relative to the tower footing. The lower shaft bells out again
// under the barbed collar, then narrows into the upper watch chamber.
export const toothProfile=[
  [0,23],[5,22],[21,16],[39,14],[63,14],[69,17],[74,13],
  [88,12],[121,11],[128,17],[138,19],[144,19]
];
export const walkHeight=49;
const noise=(i:number)=>.5+.5*Math.sin(i*71.9+8*Math.sin(i*17.31));
function gradeOffset(x:number,z:number){
  const w=blackGateWorld({x,z});
  return blackGateHeight(w.x,w.z,blackGateFooting.y)-blackGateFooting.y;
}
export const blackGateRubble=sides.flatMap(side=>Array.from({length:96},(_,i)=>{
  const seed=i+side*112;
  const x=side*(24+noise(seed)*88),z=36+noise(seed+231)*81;
  const y=gradeOffset(x,z);
  const r=i<16?1.1+noise(seed+682)*2.4:.18+noise(seed+682)*.55;
  return {x,y,z,r};
}));

export const blackGateScree=blackGateTowers.flatMap(t=>Array.from({length:96},(_,i)=>{
  // Keep loose stones on the graded inner slope, away from the blend
  // where the old heightmap can drop below the nominal footing.
  const a=(noise(i+7)*1.97-.08),d=33+noise(i+t.x)*14;
  const r=i<32?2.8+noise(i+3)*6:.47+noise(i+3)*2;
  const x=t.x-Math.sign(t.x)*Math.sin(a)*d,z=t.z+Math.cos(a)*d;
  return {id:t.id,x,y:gradeOffset(x,z)-.17*r,z,r,large:i<32};
}));

export function ridgeRadius(f:number){
  return 1-.56*f-.16*f**6;
}

// Overlapping fins run down the flank of each ridge. Sink the skirts
// below the lowest surveyed ground even on the downhill (marsh) side.
export const blackGateRidges=blackGateCliffs.flatMap((r,j)=>[r,...Array.from({length:8},(_,i)=>{
  const f=(i+1)/9,a=f*Math.PI+Math.PI/2;
  return {x:r.x+Math.sign(r.x)*r.radiusX*.82*Math.sin(a),z:r.z+r.radiusZ*.78*Math.cos(a),
    radiusX:r.radiusX*(.23+.24*noise(i+j*9)),radiusZ:r.radiusZ*.34,
    height:r.height*(.31+.61*noise(91+j*9+i))};
})]);

export function blackGateDeck(id:string,x:number,z:number,reachable:number){
  if(id==="black-gate-wall"){
    const d=z-blackGateWallZ(x);
    if(Math.abs(x)>=jamb && Math.abs(x)<=blackGateWall.halfSpan && d>=-10 && d<=5)
      return d>3.5 ? blackGateWall.height : walkHeight;
  }else if(id==="black-gate-doors"){
    const bastion=blackGateBastions.find(b=>Math.hypot(x-b.x,z)<b.radius);
    if(bastion)return bastion.height;
    if(Math.abs(x)<=jamb && Math.abs(z)<=blackGateDoors.thickness/2)return blackGateDoors.height;
  }else{
    const tower=blackGateTowers.find(t=>t.id===id);
    if(!tower)return;
    const r=Math.hypot(x-tower.x,z-tower.z);
    if(r<tower.crown && reachable>=tower.y+tower.height)return tower.y+tower.height;
    if(r<=25)return tower.y;
  }
}

const boulders=blackGateRubble.filter(b=>b.r>1);
const heavyScree=blackGateScree.filter(b=>b.large);
const supports=new Map(blackGateSites.map(s=>[s.id,blackGatePosts(s.id)]));
export function blackGateBlocked(id:string,x:number,y:number,z:number,mask:number){
  const site=blackGateSite(id)!;
  if(Math.abs(x-site.x)>site.radius || Math.abs(z-site.z)>site.radius)return false;
  if(supports.get(id)!.some((p,i)=>
    !(mask & (1<<i)) && y<p.y+p.height/2 && y+1.8>p.y-p.height/2 &&
    Math.abs(x-site.x-p.x)<p.width/2+.25 && Math.abs(z-site.z-p.z)<p.depth/2+.25))return true;
  if(id==="black-gate-doors"){
    return blackGateBastions.some(b=>y<b.height && Math.hypot(x-b.x,z)<b.radius+.3) ||
      y<blackGateDoors.height && Math.abs(x)<jamb+.3 && Math.abs(z)<4.6;
  }
  if(id==="black-gate-wall"){
    const d=z-blackGateWallZ(x);
    if(Math.abs(x)>=jamb-.3 && Math.abs(x)<blackGateWall.halfSpan+1){
      if(d>=-5.9 && d<=(y<8?7.9:6.25) && (y<walkHeight || d>3.2 && y<blackGateWall.height))return true;
      if(d>=-10 && d<-5.9 && y>=walkHeight-2 && (y<walkHeight || d<-9.4 && y<walkHeight+1.16))return true;
    }
    return boulders.some(b=>y<b.y+b.r*.75 && Math.hypot(x-b.x,z-b.z)<b.r);
  }
  const tower=blackGateTowers.find(t=>t.id===id)!;
  const r=Math.hypot(x-tower.x,z-tower.z),h=y-tower.y;
  const spur=blackGateSpurs.find(s=>s.x===tower.x)!;
  if(h<0 && Math.hypot((x-tower.x)/spur.radiusX,(z-tower.z)/spur.radiusZ)<1-.39*Math.max(0,y/tower.y))return true;
  for(let i=1;i<toothProfile.length;i++){
    const [top,b]=toothProfile[i],[bottom,a]=toothProfile[i-1];
    if(h<top){
      if(r<a+(b-a)*(h-bottom)/(top-bottom)+.9)return true;
      break;
    }
  }
  if(heavyScree.some(b=>b.id===id && y<b.y+b.r*.75 && Math.hypot(x-b.x,z-b.z)<b.r))return true;
  return blackGateRidges.some(c=>{
    if(y>=c.height || c.x*tower.x<0)return false;
    const f=Math.min(1,Math.max(0,y/(c.height*.9)));
    return Math.hypot((x-c.x)/c.radiusX-f*.31*Math.sin(c.x-tower.x),
      (z-c.z)/c.radiusZ-f*.27*Math.cos(c.z-tower.z))<ridgeRadius(f);
  });
}

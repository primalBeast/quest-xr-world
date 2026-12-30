import type { AssetTemplate } from "./schema.ts";

// +Z across the Bruinen, +X downstream. Heights relative to the original mark.
export const RIVENDELL_X=-1068.759,RIVENDELL_Y=246.54,RIVENDELL_Z=-2511.088;
export const RIVENDELL_YAW=-2*Math.PI/3;
const c=Math.cos(RIVENDELL_YAW),s=Math.sin(RIVENDELL_YAW);
export function rivendellWorld({x,z}:{x:number;z:number}){
  return {x:RIVENDELL_X+c*x+s*z,z:RIVENDELL_Z+c*z-s*x};
}
export function rivendellLocal(wx:number,wz:number){
  const x=wx-RIVENDELL_X,z=wz-RIVENDELL_Z;
  return {x:c*x-s*z,z:c*z+s*x};
}
export const council={x:48,z:10,r:12},pavilion={x:-48,z:25,r:10};
export const gallery={inner:6.7,outer:9.65,y:6.8};
export const halls=[
  {x:0,z:-34,y:7,w:32,d:24,h:12},
  {x:-48,z:-17,y:0,w:23,d:28,h:9},
  {x:48,z:-21,y:0,w:22,d:24,h:8}
];
export const spire={x:14,z:-29,r:3.2};
export const rivendellArrivals=[
  {id:"18",name:"Rivendell",at:{x:0,z:0},look:{x:-17,z:-29}},
  {id:"council-of-elrond",name:"Council of Elrond",at:{x:48,z:6},look:council}
];
export const rivendellSites=[
  {id:"rivendell-house",name:"House of Elrond",x:0,z:-34,radius:88},
  {id:"rivendell-gardens",name:"Council and Water Galleries",x:0,z:10,radius:82},
  {id:"rivendell-bridge",name:"Bridge of the Bruinen",x:0,z:114,radius:105}
];
export function rivendellSite(id:string){
  return id.startsWith("rivendell-")?rivendellSites.find(a=>a.id===id):undefined;
}
export const rivendellRanges=[190,680,4200];
export const rivendellTemplates:AssetTemplate[]=rivendellSites.map(({id,name})=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.79,metalness:.08,color:"#dbc69d",
  lod:rivendellRanges.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));

export const streams=[-26,26];
export const galleryPosts=streams.flatMap(x=>[7.65,12.35].flatMap(z=>[-6,0,6].map(dx=>({x:x+dx,z}))));
export const crossing={start:26,end:202,halfWidth:3};
export function bridgeHeight(z:number){return 9*(1-((z-114)/88)**2);}
export function footHeight(x:number){return .65*(1-((Math.abs(x)-26)/6)**2);}
export function bridgeDepth(z:number){return 1.65+31*((z-114)/88)**4;}
export const stairs=Array.from({length:35},(_,i)=>({z:-6-(i+.5)*.4,y:(i+1)*.2}));
export const chairs=Array.from({length:16},(_,i)=>{
  const a=(i+.5)*Math.PI/8;
  return {x:council.x+6*Math.sin(a),z:council.z+6*Math.cos(a),a};
});
export function circle(x:number,z:number,r:number,n:number,start=0,arc=2*Math.PI){
  return Array.from({length:n+1},(_,i)=>{
    const a=start+arc*i/n;
    return {x:x+r*Math.sin(a),z:z+r*Math.cos(a)};
  });
}
export const councilArch=circle(48,10,10,8,Math.PI/2,Math.PI);
export const pavilionArch=circle(-48,25,9,12);
const sides=[-1,1];
export const hallColumns=halls.flatMap(h=>Array.from({length:7},(_,i)=>({
  x:h.x+h.w*(i/6-.5),z:h.z+h.d/2,y:h.y,height:h.h
})));
export function rivendellPosts(id:string){
  const site=rivendellSite(id)!;
  function post(x:number,z:number,bottom:number,height:number,width:number){
    return {x:x-site.x,z:z-site.z,y:bottom+height/2,height,width,depth:width};
  }
  if(id==="rivendell-house")return hallColumns.slice(0,7).map(p=>post(p.x,p.z,p.y,p.height,.68));
  if(id==="rivendell-bridge")return [52,176].flatMap(z=>sides.map(i=>post(2.35*i,z,-34,34+bridgeHeight(z)-1,1.6)));
  return pavilionArch.filter((_,i)=>i<12 && i%2===0).map(p=>post(p.x,p.z,0,6,.65));
}
const sideColumns=hallColumns.slice(7);
const supports=new Map(rivendellSites.map(a=>[a.id,rivendellPosts(a.id)]));
export function rivendellDeck(id:string,x:number,z:number,reachable=0){
  const u=Math.abs(x);
  if(id==="rivendell-bridge"){
    if(u<=crossing.halfWidth && z>=crossing.start && z<=crossing.end)return bridgeHeight(z);
  }else if(id==="rivendell-house"){
    if(u<=20 && z>=-49 && z<=-20)return 7;
    if(u<=5 && z>-20 && z< -6)return stairs[Math.floor((-6-z)/.4)]?.y??7;
    if(u>=32 && u<=64 && z>=-36 && z<=-2)return 0;
  }else{
    const radius=Math.hypot(x-pavilion.x,z-pavilion.z);
    if(radius>=gallery.inner && radius<=gallery.outer && reachable>=gallery.y)return gallery.y;
    if(u<=20 && z>=-6 && z<=26)return 0;
    if(u>=20 && u<=32 && Math.abs(z-24)<=.6)return 0;
    if(u>=20 && u<=32 && Math.abs(z-10)<=2.5)return footHeight(x);
    if(u>=32 && u<=64 && z>=-2 && z<=24 || radius<=pavilion.r || Math.hypot(x-48,z-10)<=12)return 0;
  }
}
export function rivendellBlocked(id:string,x:number,y:number,z:number,mask:number){
  const site=rivendellSite(id)!;
  if(Math.abs(x-site.x)>site.radius || Math.abs(z-site.z)>site.radius)return false;
  if(supports.get(id)!.some((p,i)=>!(mask & 1<<i) && y<p.y+p.height/2 && y+1.8>p.y-p.height/2 &&
    Math.hypot(x-site.x-p.x,z-site.z-p.z)<p.width/2+.25))return true;
  const top=rivendellDeck(id,x,z);
  if(id==="rivendell-bridge" && top!==undefined){
    if(y<top-.38)return y+1.8>top-bridgeDepth(z);
    return Math.abs(x)>2.78 && y<top+.84;
  }
  if(top!==undefined && y<top-.38 && (id==="rivendell-house" || y>top-2))return true;
  if(id==="rivendell-house"){
    if(Math.abs(Math.abs(x)-12)<3.25 && z> -20 && z< -12 && y<.8)return true;
    if(Math.hypot(x-spire.x,z-spire.z)<spire.r+.25 && y<58)return true;
    return halls.some(h=>y<h.y+h.h && Math.abs(x-h.x)<h.w/2+.3 && z>=h.z-h.d/2-.3 && z<h.z+h.d/2-4.7) ||
      sideColumns.some(p=>y<p.height && Math.hypot(x-p.x,z-p.z)<.62);
  }
  if(id==="rivendell-gardens"){
    const r=Math.hypot(x-pavilion.x,z-pavilion.z);
    if(y<-.38 && r<9)return true;
    if(y>4.15 && y<gallery.y-.38 && r>=gallery.inner && r<=gallery.outer)return true;
    if(y<1.6 && (Math.hypot(x-48,z-10)<1.1 || chairs.some(p=>Math.hypot(x-p.x,z-p.z)<.72)))return true;
    if(Math.abs(Math.abs(x)-26)>5.4 && Math.abs(Math.abs(x)-26)<6.56 && Math.abs(z-24)<.56 && y<4)return true;
    return y<6 && (councilArch.some(p=>Math.hypot(x-p.x,z-p.z)<.6) ||
      pavilionArch.some((p,i)=>i%2 && Math.hypot(x-p.x,z-p.z)<.6) ||
      galleryPosts.some(p=>Math.hypot(x-p.x,z-p.z)<.56) ||
      Math.abs(Math.abs(x)-4)<1.34 && Math.abs(z-22)<1.34);
  }
  return false;
}

// [distance across valley, water height]. The hanging channels have two
// plunge basins, a shallow crossing and a final lip above the river.
export function cascade(x:number){
  const end=x<0?-33.9:-39.6;
  const upper=x<0?
    [[-163,134],[-129,129],[-125,128],[-117,65],[-110,63],[-74,59],[-68,58],[-58,1]]:
    [[-163,134],[-114,116],[-109,115],[-99,83],[-95,81],[-83,78],[-78,76],[-56,1]];
  return [...upper,[-51,0],[-38,-.5],[20,-1.5],[25,-2],[27,-3],
    [35,-15],[58,-21],...(x<0?
      [[68,-22],[75,-28],[89,-29.6],[96,end+.6]]:
      [[62,-22],[69,-32],[83,-33.5],[94,end+.6]]),[103,end-1.5]];
}
const beds=streams.map(cascade);
export function channelHeight(x:number,z:number){
  const path=beds[x<0?0:1];
  for(let i=1;i<path.length;i++){
    const [a,h]=path[i-1],[b,k]=path[i];
    if(z<=b)return h+(k-h)*(z-a)/(b-a);
  }
  return path[path.length-1][1];
}
function smooth(v:number){
  v=Math.max(0,Math.min(1,v));
  return v*v*(3-2*v);
}
export function nearRivendell(x:number,z:number){
  return Math.abs(x-RIVENDELL_X)<215 && Math.abs(z-RIVENDELL_Z)<190;
}
export function rivendellHeight(wx:number,wz:number,raw:number){
  const {x,z}=rivendellLocal(wx,wz),u=Math.abs(x);
  if(z>175){
    const t=smooth((18-u)/10)*smooth((22-Math.abs(z-202))/16);
    return raw+t*(RIVENDELL_Y-.04-raw);
  }
  if(z>=72 || z< -163 || u>92)return raw;
  const bed=channelHeight(x,z);
  const stream=smooth((7-Math.abs(u-26))/2.6);
  const shelf=7*smooth((20-u)/5)*smooth((-z-12)/10)*(1-smooth((u-5)/3)*smooth((z+21)/2));
  const rear=smooth((-z-49)/9);
  // Break the scarp into spurs. Interpolate across the divide so even
  // the high ledge between the two different drop profiles is continuous.
  let bank=shelf-.045;
  if(rear>0){
    const relief=4*Math.sin(.22*x+.04*z)+2*Math.sin(.53*x-.09*z)+Math.sin(.95*x+.7*z);
    const v=z+relief*(1-stream);
    const a=channelHeight(-26,v),b=channelHeight(26,v);
    const rock=a+(b-a)*smooth((x+19)/38)+6+relief;
    bank+=rear*(rock-bank);
  }
  // Undercut the galleries, leaving a rocky spine below the entry.
  bank-=12*smooth((z-16)/11)*smooth((u-8)/10);
  const target=bank+(bed-1.6-bank)*stream;
  const blend=smooth((92-u)/26)*smooth((z+163)/27)*smooth((72-z)/(45-32*stream));
  return raw+blend*(RIVENDELL_Y+target-raw);
}

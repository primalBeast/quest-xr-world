import { island, type RiverPoint } from "./heightmap.ts";
import type { LodBand } from "./lod.ts";
import type { AssetTemplate, Vec3 } from "./schema.ts";

const {sin,cos,hypot,min,max,floor}=Math;
export const centre={x:-300,y:40.3,z:850},treebeard={x:-330,y:45.1,z:790};
export const fangornArrivals=[
  {id:"fangorn-forest",name:"Fangorn Forest",at:centre,look:{x:-307,z:833}},
  {id:"treebeard",name:"Treebeard",at:{x:-330,y:44.39,z:805},look:treebeard}
];
// Offset the assembly pivot from the clearing (teleport reserves object pivots).
export const grove={x:-310,y:40.3,z:850};
export const fangornSites=[
  {id:"fangorn-wood",name:"Fangorn",...grove,radius:650},
  {id:"fangorn-treebeard",name:"Treebeard",...treebeard,radius:17}
];
export const fangornSite=(id:string)=>id.startsWith("fangorn-")?fangornSites.find(s=>s.id===id):undefined;
export const fangornLod:LodBand={near:690,mid:960,far:1600,hide:3700,crossfade:32,hysteresis:10};
export const entLod:LodBand={near:32,mid:68,far:115,hide:200,crossfade:6,hysteresis:3};
export const treeLod:LodBand={near:20,mid:43,far:88,hide:1400,crossfade:5,hysteresis:1};
export const fangornTemplates:AssetTemplate[]=fangornSites.map(({id,name},i)=>{
  const {near,mid,far,hide}=i?entLod:fangornLod;
  return {id,name,version:1,category:"building",interactive:true,movable:false,color:"#51483a",roughness:.97,metalness:0,
    lod:[near,mid,far,hide].map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))};
});

export const boundary=[[-560,500],[-350,480],[-120,540],[40,700],[40,1000],[-60,1160],
  [-300,1190],[-490,1380],[-510,1310],[-560,1270],[-610,1235],[-600,900],[-580,650]];
export const trails=[
  [[-560,1277],[-536,1238],[-524,1196],[-488,1168],[-480,1122],[-446,1080],[-435,1035],
    [-411,1012],[-389,958],[-352,937],[-343,903],[-313,878],[-300,850]],
  [[-603,979],[-580,970],[-543,973],[-495,946],[-460,949],[-418,917],[-370,911],[-343,903]],
  [[-300,850],[-307,833],[-324,822],[-330,805],[-330,794]]
];
function distance(x:number,z:number,[a,b]:number[],[c,d]:number[]){
  const u=c-a,v=d-b,t=max(0,min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)));
  return Math.sqrt((x-a-u*t)**2+(z-b-v*t)**2);
}
export function forestDepth(x:number,z:number){
  if(x< -610 || x>40 || z<480 || z>1380)return 0;
  let inside=false,depth=Infinity;
  for(let i=0,j=boundary.length-1;i<boundary.length;j=i++){
    const [a,b]=boundary[i],[c,d]=boundary[j];
    if((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b))inside=!inside;
    depth=min(depth,distance(x,z,boundary[i],boundary[j]));
  }
  return inside?depth:0;
}
export function forestCover(x:number,z:number){
  const t=min(1,forestDepth(x,z)/25);
  return t*t*(3-2*t);
}
export function trailDistance(x:number,z:number){
  let r=min(hypot(x+300,z-850)-2.4,hypot(x+330,z-805)-2,hypot(x+330,z-790)-3.5);
  for(const path of trails)for(let i=1;i<path.length;i++)r=min(r,distance(x,z,path[i-1],path[i]));
  return r;
}

// Use whole river segments and the wider endpoint, including between samples.
function banks(){
  const lines:{a:number[];b:number[];r:number}[]=[];
  for(const river of island?.water.rivers??[])river.forEach((p:RiverPoint,i)=>{
    const q=river[i-1];
    if(!q || min(p.x,q.x)>140 || max(p.x,q.x)<-710 || min(p.z,q.z)>1480 || max(p.z,q.z)<380)return;
    if(p.x!==q.x || p.z!==q.z)lines.push({a:[p.x,p.z],b:[q.x,q.z],r:max(p.width,q.width)*.5});
  });
  return (x:number,z:number)=>{
    let d=Infinity;
    for(const line of lines)d=min(d,distance(x,z,line.a,line.b)-line.r);
    return d;
  };
}
export type Timber=Vec3 & {angle:number;length:number;rise:number;r:number};
export type Ancient=Vec3 & {kind:number;angle:number;r:number;height:number;roots:Timber[]};
export type Stone=Vec3 & {r:number};
const key=(x:number,z:number)=>floor(x/16)*1000+floor(z/16);
function plant(){
  let seed=2413;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const ground=(x:number,z:number)=>island?.grid.elevation(x,z)??40;
  const bank=banks(),trees:Ancient[]=[],rocks:Stone[]=[],logs:Timber[]=[];
  const cells=new Map<number,Ancient[]>();
  function nearby(x:number,z:number,visit:(t:Ancient)=>boolean){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      if(cells.get(key(x,z)+i*1000+j)?.some(visit))return true;
    }
    return false;
  }
  for(let i=0;i<17000;i++){
    const x=-610+650*rand(),z=480+900*rand(),depth=forestDepth(x,z);
    if(depth<3+rand()*9 || hypot(x+170,z-720)<31+4*sin(x*.28))continue;
    const r=rand()<.035?2+rand()*.85:.82+rand()*.65;
    const trail=trailDistance(x,z);
    if(trail<r*1.55+2.5)continue;
    const y=ground(x,z),grade=hypot(ground(x+3,z)-y,ground(x,z+3)-y)/3;
    const spacing=10.15+1.1*sin(x*.052+sin(z*.1))+1.1*max(0,grade-.2)*6;
    if(grade>.68 || nearby(x,z,t=>hypot(x-t.x,z-t.z)<max(9.1,spacing)))continue;
    const water=bank(x,z);
    if(water<8+r)continue;
    const t:Ancient={x,y,z,r,height:r>=2?40+rand()*5:21+rand()*13,kind:floor(rand()*6),angle:rand()*6.28,roots:[]};
    // Leave a high vault over the Ent and the approach to his face.
    if(hypot(x+330,z-795)<15){t.height=max(34,t.height);t.kind=4;}
    trees.push(t);
    const k=key(x,z);
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k)!.push(t);
    const count=5+floor(rand()*4);
    for(let j=0;j<count;j++){
      const angle=t.angle+(j+rand()*.54)*6.283/count,dx=cos(angle),dz=sin(angle);
      let length=5+rand()*5;
      // Stop short of the tread and the dry bank even on inside bends.
      for(let s=1;(trail<14 || water<15) && s<=length;s+=.5){
        const u=x+s*dx,v=z+s*dz;
        if(trailDistance(u,v)<3.1 || (water<15 && bank(u,v)<4)){length=s-.5;break;}
      }
      if(length>r)t.roots.push({x,y,z,angle,length,r:min(.91,r*(.38+.26*rand())),rise:ground(x+dx*length,z+dz*length)-y});
    }
  }
  for(const t of trees){
    const x=t.x+rand()*12-6,z=t.z+rand()*12-6,y=ground(x,z);
    if(forestDepth(x,z)<2 || trailDistance(x,z)<4.2 || bank(x,z)<6 || hypot(x-t.x,z-t.z)<3)continue;
    if(rand()<.28)rocks.push({x,z,y,r:.46+rand()*1.25});
    else if(rand()<.09){
      const angle=rand()*6.28,length=6+rand()*8,dx=length*cos(angle),dz=length*sin(angle);
      if([.25,.5,.75,1].some(s=>trailDistance(x+dx*s,z+dz*s)<4 || bank(x+dx*s,z+dz*s)<5 || !forestDepth(x+dx*s,z+dz*s)))continue;
      logs.push({x,y,z,angle,length,r:.52+rand()*.6,rise:ground(x+dx,z+dz)-y});
    }
  }
  // Same sloping, tapered centre lines as the instanced wood.
  function solid(p:Timber,x:number,y:number,z:number,root:boolean){
    const c=cos(p.angle),s=sin(p.angle),u=(x-p.x)*c+(z-p.z)*s,v=(z-p.z)*c-(x-p.x)*s;
    if(u<-.2 || u>p.length+.2)return false;
    const f=u/p.length,r=p.r*(root?1-.8*f:1-.25*f);
    const h=y-p.y-f*p.rise;
    return Math.abs(v-(root?p.r*.32*sin(f*6.28):0))<r+.22 && h> -2 && h<(root?p.r*(1.7-1.85*f)+r:1.7*r);
  }
  function blocked(x:number,y:number,z:number){
    if(x< -625 || x>55 || z<465 || z>1395)return false;
    return nearby(x,z,t=>{
      if(y<t.y+t.height*.74 && y>t.y-2 && hypot(x-t.x,z-t.z)<t.r*1.17+.23)return true;
      return t.roots.some(p=>solid(p,x,y,z,true));
    }) || rocks.some(p=>Math.abs(x-p.x)<p.r+.2 && hypot(x-p.x,z-p.z)<p.r+.2 && y<p.y+p.r && y>p.y-2)
      || logs.some(p=>Math.abs(x-p.x)<16 && solid(p,x,y,z,false));
  }
  function shade(x:number,z:number){
    let shade=max(0,1-((x-treebeard.x)**2+(z-treebeard.z)**2)/18);
    nearby(x,z,t=>{
      const d=(x-t.x)**2+(z-t.z)**2;
      shade=max(shade,1-d/(4+t.r*3)**2);
      return false;
    });
    return shade*shade;
  }
  return {trees,rocks,logs,bank,blocked,shade};
}
let cached:ReturnType<typeof plant>|undefined,source:typeof island;
export function woodland(){
  if(!cached || source!==island){source=island;cached=plant();}
  return cached;
}
export function fangornBlocked(id:string,u:number,h:number,v:number){
  if(id==="fangorn-treebeard")return h> -2 && h<14 && hypot(u,v)<(h<2?2.05:1.62);
  if(Math.abs(u)>370 || Math.abs(v)>560)return false;
  return woodland().blocked(u+grove.x,h+grove.y,v+grove.z);
}

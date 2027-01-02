import type { AssetTemplate, Vec3 } from "./schema.ts";
import type { LodBand } from "./lod.ts";

const {abs,hypot,min,max,sin}=Math;
const clamp=(v:number)=>min(1,max(0,v));
function smooth(v:number){const t=clamp(v);return t*t*(3-2*t);}
const point=(x:number,y:number,z:number)=>({x,y,z});
export const stairs="cirith-stairs",cave="cirith-tunnel",pass="cirith-pass",tower="cirith-tower";
export const cirithUngolSites=[
  {id:stairs,name:"Stairs of Cirith Ungol",...point(3320,462,3460),radius:215},
  {id:cave,name:"Torech Ungol",...point(3640,685,3460),radius:138},
  {id:pass,name:"High cleft",...point(3816,734,3528),radius:70},
  {id:tower,name:"Tower of Cirith Ungol",...point(3850,765,3490),radius:39}
];
// One catalog slot remains in the standard Middle-earth world. Fixed
// object IDs select the four independently culled parts of this template.
export const cirithTemplate="cirith-ungol";
export function cirithUngolSite(id:string,objectId?:string){
  if(id===cirithTemplate)return cirithUngolSites.find(s=>s.id===objectId)??cirithUngolSites.find(s=>s.id===tower);
  return id.startsWith("cirith-")?cirithUngolSites.find(s=>s.id===id):undefined;
}
export const cirithUngolLod:LodBand={near:235,mid:610,far:1600,hide:4900,hysteresis:9,crossfade:24};
const {near,mid,far,hide}=cirithUngolLod;
export const cirithUngolTemplates:AssetTemplate[]=[{
  id:cirithTemplate,name:"Cirith Ungol",category:"building",interactive:true,movable:false,version:1,color:"#373B3D",roughness:.92,metalness:0,
  lod:[near,mid,far,hide].map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}];
const lairArrival=point(3620,685,3453);
export const cirithUngolArrivals=[
  {id:"straight-stair",name:"Straight Stair",at:point(3120,306,3490),look:{x:3210,z:3460}},
  {id:"winding-stair",name:"Winding Stair",at:point(3400,525,3460),look:{x:3414,z:3476}},
  {id:"torech-ungol",name:"Torech Ungol",at:point(3518,662,3470),look:{x:3525,z:3470}},
  {id:"shelobs-lair",name:"Shelob's Lair",at:lairArrival,look:{x:3620,z:3435}},
  {id:"cirith-ungol",name:"Cirith Ungol",at:point(3805,730,3530),look:{x:3850,z:3490}}
];

const ascent=[point(3120,306,3490)];
for(let i=1;i<=5;i++)ascent.push(point(3120+18*i,306+11.8*i,3490-6*i));
ascent.push(point(3236,389,3457),point(3263,415,3453),point(3290,440,3450));
for(let i=1;i<6;i++)ascent.push(point(3290+110*i/6,440+85*i/6,i%2?3471:3443));
ascent.push(point(3400,525,3460));
for(let i=1;i<9;i++)ascent.push(point(3400+13.25*i,525+137*i/9,i%2?3476:3444));
ascent.push(point(3516,662,3470),point(3520,662,3470));
const approach=[point(3760,718,3510),point(3805,730,3530),point(3837,741,3536),
  point(3868,750,3532),point(3868,758,3512)];
function flights(points:Vec3[],id:string){
  return points.slice(1).map((b,i)=>{
    const a=points[i],length=hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
    // Flat extensions keep opposing treads apart at acute turns.
    const landing=(index:number)=>id===pass?(index?2.25:0):index<8?1.35:index<15?2.25:3.65;
    const pad=b.y===a.y?0:landing(i),end=b.y===a.y?0:landing(i+1);
    const width=id===pass?(i===0?8:4):i<5?3.1:2.65;
    const run=max(.01,length-pad-end),rise=b.y-a.y;
    return {id,a,b,dx,dz,length,pad,run,rise,width,count:id===pass && i===0?0:Math.ceil(rise/.235),i};
  });
}
export const cirithFlights=[...flights(ascent,stairs),...flights(approach,pass)];
export type Flight=typeof cirithFlights[number];
export function flightPoint(f:Flight,s:number,side=0){
  return point(f.a.x+s*f.dx-side*f.dz,f.a.y+f.rise*clamp((s-f.pad)/f.run),f.a.z+s*f.dz+side*f.dx);
}

// The west lip of the saddle opens out to a standing overlook.
export function saddleWidth(s:number,length:number){
  return 4+3.6*smooth((s-length+13)/8);
}

// Blend nearby cuts outside the walking strip. In particular, the hillside
// between two opposing flights must not jump at their Voronoi boundary.
function project(x:number,z:number){
  let distance=Infinity,y=0,width=0,weight=0,total=0,second=Infinity;
  for(const f of cirithFlights){
    if(x< f.a.x-22 || x>f.b.x+22)continue;
    const u=x-f.a.x,v=z-f.a.z,s=min(f.length,max(0,u*f.dx+v*f.dz));
    const d=hypot(u-s*f.dx,v-s*f.dz);
    if(d>22)continue;
    const level=f.a.y+f.rise*clamp((s-f.pad)/f.run);
    const w=(1-d/22)**3/(1+d*d)**2;
    weight+=w;total+=level*w;
    if(d<distance){
      second=distance;distance=d;y=level;
      width=f.id===pass && !f.i && v*f.dx>u*f.dz?saddleWidth(s,f.length):max(f.width/2,2.25-.5*max(0,min(s,f.length-s)-1.4));
    }else second=min(second,d);
  }
  return {distance,y,width,blend:weight?total/weight:y,dominance:distance===Infinity?0:smooth((second-distance)/1.5)};
}

// Cross sections in world metres. The side galleries flare on only one
// bank so their blind ends are part of the same watertight tunnel skin.
export function tunnelSection(x:number){
  const west=clamp((x-3525)/73),east=clamp((x-3642)/113);
  const y=662+23*west+33*east,z=3470-20*smooth(west)+60*smooth(east);
  const room=smooth((23-abs(x-3620))/8);
  const radius=3.22+.22*sin(x*.43)+room*12.2;
  const branch=(at:number)=>10*smooth((3.8-abs(x-at))/2.3);
  return {x,y,z,north:radius+branch(3552)+branch(3674),south:radius+branch(3580)+branch(3718),
    height:6.9+9*room+.33*sin(x*.39)};
}
export const nearCirithUngol=(x:number,z:number)=>x>3080 && x<3910 && z>3390 && z<3570;
export function cirithAsh(x:number,z:number){
  if(!nearCirithUngol(x,z))return 0;
  return smooth((x-3080)/28)*smooth((3910-x)/25)*smooth((80-abs(z-3480))/30);
}
export function cirithUngolHeight(x:number,z:number,raw:number){
  // Extend the collar profile out onto the approach as well. Fade to
  // the same graded ground on both sides of each portal plane.
  const depth=min(x-3520,3760-x);
  if(depth>=7){
    const t=tunnelSection(x);
    const edge=max(t.north,t.south)-abs(z-t.z);
    return raw+max(0,t.y+t.height+5-raw)*smooth((edge+14)/10);
  }
  const court=max(abs(x-3853)-21,abs(z-3490)-22);
  const terrace=765-7*clamp((z-3502)/8);
  const base=raw+(terrace-raw)*smooth((13-court)/13);
  const p=project(x,z),d=p.distance-p.width;
  const cut=p.blend+(p.y-p.blend)*p.dominance*(1-smooth((d-1)/4));
  const bed=cut-.16-.55*smooth(d/2);
  let surface=base+(bed-base)*smooth((15-p.distance)/10);
  // Carry one continuous mountainside between the hairpins. Restrict
  // the flat bench to the stair, then expose broken rock on both banks.
  if(x>3280 && x<3520){
    const bank=smooth((x-3280)/18)*smooth((3520-x)/12)*smooth((48-abs(z-3460))/21);
    const grade=440+(x-3290)*85/110+max(0,x-3400)*(137/116-85/110);
    const scree=1.63*sin(x*.45+z*.21)+.84*sin(z*.73-x*.61)+.41*sin(2*x+z);
    const slope=grade-2.3+scree+.13*(z-3460);
    surface+=bank*(bed+(slope-bed)*smooth((d-.4)/6)-surface);
  }
  // Lower the shoulder in the sightline from the cleft to the crown.
  if(x>3795 && x<3832 && z<3530){
    const sight=smooth((14-abs(z-3530+(x-3805)*.89))/10)*smooth((3832-x)/8)*smooth((x-3795)/10)*smooth((3530-z)/3);
    surface-=sight*max(0,surface-730-max(0,x-3805)*1.27);
  }
  // Cut the spur below the shallower view to the gate as well. Keep
  // the graded steps and the courtyard outside this cut.
  if(x>3792 && x<3868){
    const fan=smooth((x-3792)/8)*smooth((3868-x)/6)*smooth((z-3512)/3)*
      smooth((3535-z)/5)*smooth((p.distance-p.width)/2);
    surface-=fan*max(0,surface-729-max(0,x-3805)*.39);
  }
  if(depth< -5)return surface;
  const t=tunnelSection(x),edge=max(t.north,t.south)-abs(z-t.z);
  const cover=max(raw,t.y+t.height+5);
  const top=t.y-.16+(cover-t.y+.16)*smooth((depth-1)/6);
  const collar=raw+(top-raw)*smooth((edge+14)/10);
  return surface+(collar-surface)*smooth((depth+5)/5);
}

export const watcherZ=[3514,3516.5];
export const watchers=[3864.4,3871.6];
export const cirithPosts=[-1,1].flatMap(s=>[-1,1].map(t=>({x:s*12,z:t*12,y:10,height:24,width:3,depth:3})));
export function cirithDeck(id:string,x:number,y:number,z:number){
  if(id===cave && x>=3520 && x<=3760){
    const t=tunnelSection(x);
    // The client re-grounds menu teleports using the previous feet Y.
    // Reserve the exact arrival point for the underground level.
    const arrival=x===lairArrival.x && z===lairArrival.z;
    if((arrival || y<t.y+t.height) && z>=t.z-t.north && z<=t.z+t.south)return t.y;
  }
  if((id===stairs && x<=3520 || id===pass && x>=3760) && nearCirithUngol(x,z)){
    const p=project(x,z);
    if(p.distance<=p.width+.1)return p.y;
  }
}
export function cirithBlocked(id:string,x:number,y:number,z:number,mask:number){
  if(!nearCirithUngol(x,z))return false;
  if(id===tower){
    const u=x-3850,v=z-3490;
    if(y<787 && y>747 && cirithPosts.some((p,i)=>!(mask&1<<i) && abs(u-p.x)<1.7 && abs(v-p.z)<1.7))return true;
    if(y<857 && y>746 && hypot(u,v)<(y<787?16:y<805?12:y<820?9:7.8))return true;
    if(y>752 && y<764 && watchers.some((a,i)=>abs(x-a)<1.38 && z>3512.55 && z<watcherZ[i]+1.45))return true;
    if(y>742 && y<774){
      if(abs(v)<=23 && abs(abs(u-3)-21)<1.35)return true;
      if(abs(u-3)<=22 && (abs(v+22)<1.35 || abs(v-22)<1.35 && (abs(x-3868)>2 || y>764)))return true;
    }
  }
  if(id===cave && x>=3520 && x<=3760){
    const t=tunnelSection(x),side=z-t.z;
    return y>t.y-3 && y<t.y+t.height+1 && side>=-t.north-3 && side<=t.south+3 &&
      (side<.62-t.north || side>t.south-.62 || y>t.y+t.height-2 || hypot(x-3620,z-3441)<5.5);
  }
  if(id===stairs && x>=3120 && x<3520 || id===pass && x>3760 && z>=3512){
    const p=project(x,z);
    return p.distance>p.width-.18 && p.distance<p.width+3 && y>p.y-5 && y<p.y+19;
  }
  return false;
}

import type { LodBand } from "./lod.ts";
import type { AssetTemplate } from "./schema.ts";

export const town={x:-5050,y:57.5,z:-2333},pony={x:-5046,y:58,z:-2320},hill={x:-5035,y:94,z:-2245};
export const breeSites=[
  {id:"bree-gates",name:"Bree Gates and Hedge",...town,radius:86},
  {id:"bree-pony",name:"The Prancing Pony",...pony,radius:36},
  {id:"bree-town",name:"Bree Streets",...town,radius:110},
  {id:"bree-hill",name:"Bree-hill",...hill,radius:90}
];
export const breeArrivals=[
  {id:"bree",name:"Bree",at:{x:-5102,y:59.6,z:-2323},look:{x:-5046,z:-2329}},
  {id:"prancing-pony",name:"Prancing Pony",at:{x:-5046,y:57.7,z:-2331},look:{x:-5046,z:-2315}}
];
export const breeSite=(id:string)=>id.startsWith("bree-")?breeSites.find(s=>s.id===id):undefined;
export const breeLod:LodBand={near:135,mid:470,far:1350,hide:3600,hysteresis:8,crossfade:18};
export const breeTemplates:AssetTemplate[]=breeSites.map(({id,name})=>({
  id,name,version:1,category:"building",interactive:true,movable:false,color:"#777268",roughness:.8,metalness:.02,
  lod:[breeLod.near,breeLod.mid,breeLod.far,breeLod.hide].map((maxDistance,level)=>({maxDistance,level,primitive:"cabin"}))
}));

const {abs,sin,cos,hypot,max,min}=Math;
const smooth=(v:number)=>{const a=min(1,max(0,v));return a*a*(3-2*a);};
const blend=(a:number,b:number,t:number)=>a+(b-a)*smooth(t);
// Street, hedge and houses use metres relative to town. Height functions here return absolute elevations.
export const gates=[{x:-62,z:7,y:60,s:1},{x:65,z:-6,y:55.5,s:-1}];
export function roadZ(x:number){
  return x<0?7+2.4*smooth((x+59)/8)-9.4*smooth((x+51)/51):1.45*sin(x*Math.PI/32.5)**3-6*smooth(x/65);
}
export function roadY(x:number){
  const u=max(-62,min(65,x));
  return 57.5+u*(-.038463438+u*(.0000731353632+u*.000000695954712));
}
export const hedgePoint=(a:number)=>({x:1.5+63.5*cos(a),z:.5-6.5*cos(a)+44*sin(a)});
export function bankDistance(x:number,z:number){
  const u=(x-1.5)/63.5,v=(z-.5+6.5*u)/44,r=hypot(u,v);
  return r<.1?-44:(r-1)*r/hypot(u/63.5,v/44);
}
export const hedgeStart=-Math.PI-.88,hedgeEnd=.88;
function house(x:number,z:number,i:number){
  const w=5.6+.66*cos(i*3.8),d=6+.6*sin(i*2.7);
  return {x,z,w,d,y:roadY(x)+max(0,z-10)*.154,h:4.85+.46*sin(i*7)+(i%4===0?1.35:0),
    yaw:(z<roadZ(x)?Math.PI:0)+.14*sin(i*5.1),pitch:2.1+.55*cos(i*1.9)};
}
export const breeHouses=[
  ...[-51,-42,-34,-25,-16,-7,2,11,19,28,37,46,54].map((x,i)=>house(x,roadZ(x)-8.7-1.3*cos(i*4),i)),
  ...[-45,-36,-27,-18,28,37,46,54].map((x,i)=>house(x,roadZ(x)+9+sin(i*3.7),13+i)),
  ...[[-39,26],[-30,24],[-21,23],[-13,32],[-24,35],[37,19],[46,15],[29,30],[38,26],[-33,-20],[-23,-23],[24,-22]]
    .map(([x,z],i)=>house(x,z,21+i))
];
export function nearBree(x:number,z:number){
  return x> -5160 && x< -4935 && z> -2404 && z< -2145;
}
export function breeHeight(wx:number,wz:number,raw:number){
  if(!nearBree(wx,wz))return raw;
  const x=wx-town.x,z=wz-town.z,dx=wx-hill.x,dz=wz-hill.z;
  const r=hypot(dx,dz)*(1+.059*sin(dx*.094)*cos(dz*.13)+.04*sin(dz*.08));
  const lane=abs(z-roadZ(x)),grade=roadY(x);
  // Stretch the climb over the entire north face behind the inn.
  const crest=blend(grade+5.1,94-.0037*r*r,(z-30)/52);
  let h=blend(raw,crest,min((89-r)/47,(z-9)/24));
  h=blend(h,grade+max(0,z-10)*.154,min((65-abs(z))/15,(82-abs(x))/20,(57-z)/26));
  const u=wx-pony.x,v=wz-pony.z;
  h=blend(h,57.88+1.03*smooth((u-10)/6)*smooth((v-10)/4),
    min((u+15)/4,(25-u)/4,(v+7)/6,(39-v)/14));
  h=blend(h,grade,min((9-lane)/4,(104-abs(x))/32));
  // Paved apron up to the front steps.
  h=blend(h,57.7+.15*smooth((v+10)/8),min((z-roadZ(x)) / 1.75,(u+12)/3,(17-u)/3,(v+14)/3,(-v+1)/3));
  for(const p of breeHouses){
    if(abs(x-p.x)>7 || abs(z-p.z)>7)continue;
    h=blend(h,p.y,min((6.2-max(abs(x-p.x),abs(z-p.z)))/2.3,(lane-3)/1.3));
  }
  const d=bankDistance(x,z);
  const ends=smooth((35-z-6.5*(x-1.5)/63.5)/3);
  return h+ends*smooth((lane-3.4)/2.1)*(1.3*smooth(1-abs(d)/2.65)-1.8*smooth(1-abs(d-4)/2.15));
}

// Relative to the north door. One plan for the renderer and collision.
export const innWalls=[
  [-5.6,0,8.8,.42],[2.6,0,2.8,.42],[-5.6,10,8.8,.42],[2.6,10,2.8,.42],
  [-10,5,.4,10],[4,5,.4,10],[12,5,8,10],[-8,17,4,14],[13,12,6,4],[13,21.5,6,5]
];
export const burrows=Array.from({length:5},(_,i)=>({x:(i-2)*11,z:-28+4*sin(i*4)}));
export const stairTop=(i:number)=>i*.2;
export function breeDeck(id:string,x:number,z:number,reachable=Infinity){
  if(id==="bree-gates"){
    for(const g of gates)if(abs(z-g.z)<2.65 && abs(x-g.x+g.s*3)<=3.3)return g.y-town.y+.06;
  }
  if(id!=="bree-pony")return;
  if(x>=-9.7 && x<=-8 && z>=2 && z<8)return stairTop(1+Math.floor((z-2)*3));
  if(x>=-9.7 && x<=-8 && z>=8 && z<9.8 && reachable>=3.6)return 3.6;
  if(abs(x)<1.7 && z>=-1.5 && z<0)return -.1+.05*Math.floor((z+1.5)*2);
  if((x>=-10 && x<=8 && z>=0 && z<=10) || (x>=-6 && x<10 && z>=10 && z<=24))return 0;
  if(x>=10 && x<16 && z>=14 && z<=19)return Math.floor(x-10)/6;
  if(x>=16 && x<=22 && z>=13 && z<=23)return 1;
}
export function breePosts(id:string){
  const coords=id==="bree-gates"?gates.flatMap(g=>[-1,1].flatMap(s=>[-1.6,1.6].map(a=>[g.x+a,g.y-town.y,g.z+3.45*s,4.1]))):
    id==="bree-pony"?[-8,-3,3,9,14].map(x=>[x,0,-.87,3.6]):
    id==="bree-town"?[-39,-31,-22,32,40,49].map(x=>[x,roadY(x)-town.y,roadZ(x)-3.8,2.9]):
    [-6,-3,0,3,6].map(x=>[x,-.42,5,1.55]);
  return coords.map(([x,y,z,height])=>({x,y:y+height/2,z,width:.32,depth:.32,height}));
}
const frames=new Map(breeSites.map(s=>[s.id,breePosts(s.id)]));
export function breeBlocked(id:string,x:number,y:number,z:number,mask=0){
  if(abs(x)>100 || abs(z)>100 || y>48 || y< -52)return false;
  if(frames.get(id)?.some((p,i)=>!(mask&1<<i) && abs(x-p.x)<.38 && abs(z-p.z)<.38 &&
    y<p.y+p.height/2 && y+1.8>p.y-p.height/2))return true;
  switch(id){
    case "bree-gates":
      return gates.some(g=>{
        const a=abs(x-g.x),b=abs(z-g.z),h=y+town.y-g.y;
        return h<6.5 && (a<1.4 && b<4.3 && (b>2.25 || h>=4.05) ||
          abs(x-g.x-g.s*1.3)<1.4 && abs(b-2.53)<.33 ||
          abs(x-g.x-g.s*6)<2 && abs(z-g.z+6)<1.8);
      }) || abs(bankDistance(x,z))<1.55 && abs(z-roadZ(x))>4 && z+6.5*(x-1.5)/63.5<34 &&
        y+town.y<roadY(x)+max(0,z-10)*.154+5;
    case "bree-hill":
      return burrows.some(p=>abs(x-p.x)<3.5 && abs(z-p.z-2)<2.19 &&
        y+hill.y<breeHeight(hill.x+p.x,hill.z+p.z,60)+3);
    case "bree-town":
      return (hypot(x+7,z-6)<1.49 && y<roadY(-7)-town.y+1.2) || breeHouses.some(p=>{
        const dx=x-p.x,dz=z-p.z,c=cos(p.yaw),s=sin(p.yaw);
        return abs(dx*c-dz*s)<p.w/2+.23 && abs(dx*s+dz*c)<p.d/2+.23 && y+town.y<p.y+p.h+p.pitch;
      });
    case "bree-pony":
      if(y>=12 || y< -3)return false;
      return innWalls.some(([a,b,w,d])=>abs(x-a)<w/2+.045 && abs(z-b)<d/2+.14) ||
        x>4 && x<8 && z>=0 && z<=10 && y>=3.55 ||
        y<.9 && abs(z-24)<.32 && x>=-6 && x<=10 && abs(x-5.5)>1 ||
        y<3 && (abs(x+3.8)<1.9 && z>8.75 && z<10 || abs(x+6.7)<.6 && abs(z-5)<2.6) ||
        x>16 && x<22 && z>13 && z<23 && y<4 && (x>21.6 || abs((z-13)/2.5-Math.round((z-13)/2.5))<.09);
  }
  return false;
}

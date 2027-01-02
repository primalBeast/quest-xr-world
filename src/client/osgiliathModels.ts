import * as T from "three";
import { approachSteps, arcades, bankGrade, banks, bridge, columnX, deckY, dome, east, fracture, fractureSegments, osgiliathLod,
  osgiliathFires, osgiliathPosts, osgiliathSites, parapets, quaySteps, ruins, southTerrace, stairZ, steps } from "../shared/osgiliath.ts";
import { tiers } from "./ereborMaterials.ts";
import { limestone, emberTime } from "./osgiliathMaterials.ts";

type Site=typeof osgiliathSites[number];
const {sin,cos,max,min,abs,PI,hypot}=Math;
const V=T.Vector3,sides=[-1,1],tau=2*PI;
const ash=0xa3a49d,light=0xc7c2b2,stone=0xb8b5a8,grey=0x8d8e87,slate=0x4d5558,
  soot=0x454642,damp=0x555b56,wood=0x4a4036,moss=0x5f6a48;
const tint=(c:number,f=1)=>new T.Color(c).multiplyScalar(f);
const noise=(i:number)=>.5+.5*sin(i*432.17+sin(i*7.1)*38);
const box=new T.BoxGeometry(),shaft=new T.CylinderGeometry(.45,.5,1,8).toNonIndexed();
// Adjacent faces choose different projection axes at the arrises.
shaft.computeVertexNormals();
// Blades and trailing leaves share a four-sided taper.
const leaf=new T.ConeGeometry(.5,1,4,1,true);

// Stone faces have their own normals. Project courses in metres so one
// block doesn't stretch from the foot of a wall to its parapet.
export class Faces{
  positions:number[]=[];uv:number[]=[];rgb:number[]=[];indices:number[]=[];
  constructor(readonly origin=new V()){}
  quad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,col:number,k=1){
    const normal=new V().crossVectors(b.clone().sub(a),d.clone().sub(a));
    const side=abs(normal.x)>abs(normal.z),flat=abs(normal.y)>max(abs(normal.x),abs(normal.z));
    const j=this.positions.length/3;
    for(const p of [a,b,c,d]){
      this.positions.push(p.x-this.origin.x,p.y-this.origin.y,p.z-this.origin.z);
      this.uv.push((!flat && side?p.z:p.x)/8,(flat?p.z:p.y)/8);
      const t=tint(col,k);
      this.rgb.push(t.r,t.g,t.b);
    }
    this.indices.push(j,j+1,j+2);
    if(!c.equals(d))this.indices.push(j,j+2,j+3);
  }
  geometry(){
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [["position",this.positions,3],["uv",this.uv,2],["color",this.rgb,3]] as const)
      g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    g.setIndex(this.indices);g.computeVertexNormals();
    return g;
  }
}

// Dressed stone with a corner sheared off and a sloping fracture plane.
function spall(){
  const f=new Faces(),white=0xffffff;
  const outline=[[-.5,-.49],[.36,-.5],[.5,-.31],[.49,.5],[-.49,.48]];
  const p=(j:number,t:number)=>{
    const [x,z]=outline[j%5];
    return new V(x*(1-.04*t)+.01*t,t ? .49-.045*x+.034*sin(j%5*9) : -.5,z*(1-.045*t));
  };
  for(let j=0;j<5;j++)f.quad(p(j,0),p(j+1,0),p(j+1,1),p(j,1),white,.7+.32*noise(j));
  for(const t of [0,1]){
    f.quad(p(0,t),p(1,t),p(2,t),p(3,t),white);
    f.quad(p(0,t),p(3,t),p(4,t),p(4,t),white);
  }
  return f.geometry();
}

// Normalised through arch, recessed soffit and projecting voussoirs.
// The span runs along local X, spring line at y=0.
function vault(n:number,trim:boolean){
  const f=new Faces(),white=0xffffff;
  const point=(i:number,r:number,z:number)=>new V(-cos(i*PI/n)*r,sin(i*PI/n)*r*2,z);
  for(let i=0;i<n;i++){
    const p=(j:number,z:number)=>point(j,.425,z);
    f.quad(p(i,-.5),p(i,.5),p(i+1,.5),p(i+1,-.5),white,.42);
    for(const s of sides){
      const a=p(i,s*.5),b=p(i+1,s*.5);
      f.quad(a,b,new V(b.x,1,b.z),new V(a.x,1,a.z),white,.88);
      if(!trim)continue;
      const r=i===n/2?.5:.484;
      const c=point(i,r,s*.54),d=point(i+1,r,s*.54);
      f.quad(a,b,d,c,white,.95+noise(i)*.4);

    }
  }
  for(const s of sides){
    const p=(x:number,y:number,z:number)=>new V(x*s,y,z);
    for(const z of [-.5,.5])f.quad(p(.425,0,z),p(.5,0,z),p(.5,1,z),p(.425,1,z),white);
    f.quad(p(.5,0,-.5),p(.5,1,-.5),p(.5,1,.5),p(.5,0,.5),white);
  }
  f.quad(new V(-.5,1,-.5),new V(.5,1,-.5),new V(.5,1,.5),new V(-.5,1,.5),white);
  return f.geometry();
}
const distantDome=new T.SphereGeometry(.5,8,3,0,tau,0,PI/2);
const chip=spall(),carved=vault(6,true),plain=vault(6,false);
const column=new T.LatheGeometry([[.58,0],[.58,.06],[.48,.09],[.42,.12],[.37,.88],[.48,.93],[.59,.96],[.59,1]]
  .map(([r,y])=>new T.Vector2(r,y-.5)),10);
for(let i=0;i<column.attributes.position.count;i++){
  const p=column.attributes.position;
  if(Math.floor(i/8)%2 && [3,4].includes(i%8))p.setXYZ(i,p.getX(i)*.83,p.getY(i),p.getZ(i)*.83);
}
const fluted=column.toNonIndexed();
fluted.computeVertexNormals();

class Ward extends Faces{
  group=new T.Group();
  batches=new Map<T.BufferGeometry,{matrix:T.Matrix4,color:T.Color}[]>();
  constructor(readonly site:Site,readonly level:number){super(new V(site.x,site.y,site.z));}
  put(x:number,y:number,z:number,w:number,h:number,d:number,c:number,yaw=0,roll=0,g:T.BufferGeometry=box,k=1){
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(0,yaw,roll,"YXZ"))
      .scale(new V(w,h,d)).setPosition(x-this.origin.x,y-this.origin.y,z-this.origin.z);
    const list=this.batches.get(g)??[];
    list.push({matrix,color:tint(c,k)});this.batches.set(g,list);
  }
  arch(x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,c=stone){
    this.put(x,y,z,w,h,d,c,yaw,0,this.level?plain:carved);
  }
  beam(a:T.Vector3,b:T.Vector3,w:number,c:number,d=w){
    const v=b.clone().sub(a),p=a.clone().lerp(b,.5);
    this.put(p.x,p.y,p.z,v.length()+.025,w,d,c,Math.atan2(-v.z,v.x),Math.atan2(v.y,hypot(v.x,v.z)));
  }
  rubble(x:number,y:number,z:number,i:number,size=1){
    const r=size*(.29+1.03*noise(i));
    this.put(x,y+r*.17,z,r,r*(.26+.22*noise(i+5)),r*(.44+.23*noise(i+8)),i%4?stone:grey,i*.63,.44*sin(i),this.site.id!==dome?chip:box,.56+.55*noise(i+11));
  }
  coals=new Map<number,number>();
  // Bake the reflected glow once for distant masonry. The real light
  // pool can then move independently without leaving dark bridge ends.
  firelight(fires:number[][]){
    const heat=new Float32Array(this.positions.length/3);
    for(const [x,y,z] of fires){
      const u=x-this.origin.x,h=y+1.98-this.origin.y,v=z-this.origin.z;
      for(let i=0;i<heat.length;i++){
        const dx=this.positions[i*3]-u,dy=this.positions[i*3+1]-h,dz=this.positions[i*3+2]-v;
        const d=dx*dx+dy*dy+dz*dz;
        if(d<49)heat[i]=Math.min(heat[i],-((1-d/49)**2)/(1+d*.14));
      }
    }
    for(const [i,value] of this.coals)heat[i]=value;
    return new T.BufferAttribute(heat,1);
  }
  finish(fires:number[][]){
    if(this.positions.length){
      const geometry=this.geometry();
      if(this.coals.size)geometry.setAttribute("heat",this.firelight(fires));
      this.group.add(new T.Mesh(geometry,limestone(this.level,true,!!this.coals.size)));
    }
    for(const [g,list] of this.batches){
      const mesh=new T.InstancedMesh(g,limestone(this.level,!!g.attributes.color),list.length);
      list.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
      this.group.add(mesh);
    }
    return this.group;
  }
}

// A split, thick wall. Cut down through several courses at one end,
// leaving a few stones perched over the exposed core.
function shard(k:Ward,x:number,y:number,z:number,w:number,h:number,d:number,yaw:number,seed:number){
  const n=k.level?4:7,c=cos(yaw),s=sin(yaw);
  const height=(i:number)=>{
    const t=seed%2?i/n:1-i/n;
    const fall=[abs(t-.52)*1.45,t,1-(1-t)**2,t*t,.38+.31*cos(t*5),min(1,t*3)][seed%6];
    return max(.22,.43*Math.floor(h*(.17+.64*fall+.07*noise(i+seed))/.43));
  };
  const edge=(i:number,a:number,v:number)=>{
    const u=w*(i/n-.5)+.13*sin(i*7+seed)+a*.056+v*.018*cos(seed+i);
    // Displace the exposed upper edge, leaving the foundation seated.
    const breakY=v>0?.17*sin(i*27+seed)+.12*a*cos(seed+i):0;
    const depth=a*(d*.5+.065*sin(i*11+seed));
    return new V(x+u*c+depth*s,y+v+breakY,z-u*s+depth*c);
  };
  for(let i=0;i<n;i++){
    const h=height(i),previous=i?height(i-1):0;
    for(const a of sides)k.quad(edge(i,a,0),edge(i+1,a,0),edge(i+1,a,h),edge(i,a,h),stone,.65+.29*noise(i+seed));
    k.quad(edge(i,-1,h),edge(i+1,-1,h),edge(i+1,1,h),edge(i,1,h),grey);
    if(previous!==h)k.quad(edge(i,-1,h),edge(i,1,h),edge(i,1,previous),edge(i,-1,previous),ash,.6);
    if(!k.level && i%4===1){
      const p=edge(i+.5,0,h);
      k.put(p.x,p.y+.07,p.z,w/n,.42,d,ash,yaw,.24*sin(seed+i),k.site.id===bridge || k.site.id===dome?box:chip);
    }
  }
  k.quad(edge(n,-1,0),edge(n,1,0),edge(n,1,height(n-1)),edge(n,-1,height(n-1)),ash);
}

function house(k:Ward,r:typeof ruins[number]){
  const {x,z,w,d,h,y,i,tower}=r;
  const sign=z<3640?1:-1,front=z+sign*d/2;
  const shade=i%4===1?grey:i%3?stone:ash;
  // Whole bays have fallen through to the cellar. Leave two returns,
  // a broken stair of courses and the tumbling drums of the portico.
  if([2,5,8,9,11,14,16,17,19,23,24,25,26,29,30,31,34,35].includes(i)){
    shard(k,x,y-1.4,z-sign*d*.42,w,h+1,.98,0,i);
    shard(k,x+(i%2?1:-1)*w*.42,y-1.4,z,d,h*.86,1.2,PI/2,i+1);
    if(i===9 && !k.level){
      // The shattered street-facing wall sheds its outer courses.
      shard(k,x+.72,y-1.4,front-.41,w-1.44,3.65,1.07,.08,i);
      for(let j=0;j<19;j++){
        const u=x-3.7+.36*j,v=front+.13+.38*sin(j);
        k.put(u,bankGrade(u,v)+.34+.38*noise(j),v,1.23,.59,.76,light,.43*j,.49*sin(j),chip);
      }
    }else shard(k,x,y-1.4,front,w,1.9+h*.23,1.27,0,i+2);
    if(!k.level && i===9){
      for(let j=0;j<13;j++){
        const u=2373+.32*j,v=3632.35+.41*sin(j);
        k.put(u,y+.2+.41*noise(j),v,1.34,.47,.81,stone,j*.82,.68*sin(j),chip);
      }
    }
    if(!k.level){
      for(let j=0;j<(i===17?17:5);j++){
        const u=x+w*(noise(i+j)-.5),v=z+sign*d*(noise(i*7+j)-.43);
        k.rubble(u,bankGrade(u,v)+.11*noise(j),v,j+i*11,1.18);
      }
      k.put(x,y+.63,z+sign*2,1.27,5.4,1.27,stone,.37,1.43,fluted);
    }
    return;
  }
  const floor=y+h*.48;
  // Recessed, soot-dark interior behind two courses of windows.
  k.put(x,(floor+y-5)/2,z,w,floor-y+5,d,shade);
  if(k.level>=2){
    k.put(x,floor+h*.16,z,w-.8,h*.32,d-.8,grey);
    shard(k,x,floor+h*.32,front,w,h*.22,.85,0,i);
    return;
  }
  const sill=floor+.52,spring=y+h*.69,top=spring+1.6;
  // Keep the shaft hollow. A surviving partition shadows the front
  // windows without sealing the broken roof or exposed flanks.
  if(tower && i%3)k.put(x,(sill+spring)/2,front-sign*1.24,w-1.86,spring-sill+2.4,.24,soot,0,0,box,.45);
  k.put(x,sill-.22,front,w,.59,1,ash);
  for(const signX of sides){
    const side=x+signX*(w/2-.44);
    const riverFace=signX===(r.id===east?-1:1);
    if((riverFace && i%3===1) || tower){
      // Cut right through the upper storey. Retain the transverse walls
      // and two or three arched bays under a remnant of the parapet.
      const bays=tower?3:2,span=d/bays;
      const lintel=top-.16;
      for(let j=0;j<bays;j++){
        const v=z-d/2+(j+.5)*span;
        k.arch(side,lintel-1.52,v,span,1.52,.98,PI/2,ash);
      }
      for(let j=0;j<=bays;j++)k.put(side,(floor+lintel-1.52)/2,z-d/2+j*span,
        1.02,lintel-1.52-floor,j && j<bays?.64:1,stone);
      shard(k,side,lintel,z,d,max(1,y+h-lintel),1,PI/2,i);
    }else shard(k,side,floor-.3,z,d,h*.52,1.04,PI/2,i+(signX>0?1:0));
    k.put(x+signX*(w/2-.48),(floor+y-3)/2,front,.95,floor-y+3,1.05,ash);
    if(tower || riverFace){
      const rear=z-sign*(d/2-.34);
      k.put(side,y+h*.32-1,rear,1.28,h*.64+2,1.21,ash);
      k.put(side,y+h*.64,rear,1.45,.37,1.38,light);
    }
  }
  // The broken side walls retain narrow lancets and projecting string courses.
  for(const a of sides){
    if(k.level && a!==(r.id===east?-1:1))continue;
    const u=x+a*w/2;
    k.put(u,floor,z,.9,.36,d+.44,grey);
    k.put(u,floor+.23,z,1.1,.14,d+.63,light);
    for(const t of (tower?[-1,0,1]:[-1,1])){
      const v=z+t*d*.285;
      const pane=(du:number,dv:number,dy:number)=>new V(u+a*du,y+h*.32+dy,v+dv);
      const bottom=-h*.21;
      k.quad(pane(.09,-.53,bottom),pane(.09,.53,bottom),pane(.09,.53,0),pane(.09,-.53,0),soot,.48);
      for(const b of sides)k.quad(pane(.09,b*.53,bottom),pane(.09,b*.53,0),pane(.22,b*.71,0),pane(.22,b*.71,bottom),light);
      for(let j=0;j<5;j++){
        const p=(i:number,r:number)=>pane(r===.53?.09:.22,r*cos(i*PI/5),1.37*r*sin(i*PI/5));
        k.quad(p(j,.53),p(j+1,.53),p(j+1,.71),p(j,.71),stone);
        k.quad(p(j,.53),p(j+1,.53),pane(.09,.53*cos((j+1)*PI/5),0),pane(.09,.53*cos(j*PI/5),0),soot,.48);
      }
    }
  }
  const count=tower || i%4===0?3:2,bay=w/count;
  for(let j=0;j<count;j++){
    const u=x-w/2+bay*(j+.5);
    const breach=!tower && i%3!==0 && j===0;
    if(!breach)k.arch(u,spring,front,bay,1.62,.92,0,shade);
    else shard(k,u,sill,front,bay,spring-sill,.98,0,i);
    for(const a of sides)k.put(u+a*bay*.421,(sill+spring)/2,front,bay*.16,spring-sill,.93,shade);
    if(!k.level){
      k.put(u,sill,front,bay,.22,1.13,light);
      // Deep ground-floor niches with a second carved archivolt.
      k.put(u,y+h*.205,front+sign*.08,bay*.73,h*.41,.18,soot,0,0,box,.49);
      k.arch(u,y+h*.31,front+sign*.23,bay,h*.15,.48,0,ash);
      for(const a of sides)k.put(u+a*bay*.42,y+h*.155,front+sign*.22,bay*.16,h*.31,.48,stone);
    }
  }
  k.put(x,floor,front,w+.56,.46,1.4,grey);
  if(!k.level)for(const a of sides){
    // Splayed returns soften the cornice and lead into the window sills.
    const u=x+a*w/2;
    k.quad(new V(u,floor-.49,z-d/2),new V(u+a*.45,floor-.18,z-d/2),
      new V(u+a*.45,floor-.18,z+d/2),new V(u,floor-.49,z+d/2),ash);
  }
  k.put(x,floor+.26,front,w+.76,.18,1.53,light);
  const lost=!tower && i%3!==0?bay:0;
  shard(k,x+lost/2,top,front,w-lost,max(.9,y+h-top),1,0,i+3);
  shard(k,x,floor,z-sign*(d/2-.35),w,h*.48,.95,0,i);
  if(!k.level){
    for(let j=0;j<8;j++){
      const u=x+(noise(i*8+j)-.5)*w,v=front+sign*(.8+noise(i+j)*1.23);
      k.rubble(u,bankGrade(u,v),v,i*23+j);
    }
    if(tower || i===33){
      // Break up the river-facing string course with hanging ivy.
      const side=r.id===east?-1:1;
      for(let j=0;j<31;j++){
        const t=j/31,a=z+d*.26+.32*sin(t*9)+(.64-.45*t)*sin(27*j);
        k.put(x+side*(w*.5+.16),floor+.3-5*t,a,.19,.46,.24,
          j%3?0x455239:moss,j,2.7+.62*sin(j),leaf);
      }
    }
    for(let j=0;j<(r.id===east?10:5);j++){
      const u=x+.28*w+.37*sin(j*3),v=front+sign*.64;
      k.put(u,floor-.23*j,v,.34,.48,.25,j%2?moss:0x3e4a38,j,.7*sin(j),leaf);
      const b=x+sin(i*17+j*.29)*w*.46,c=front+sign*(.7+.6*noise(j));
      k.put(b,bankGrade(b,c)+.16,c,.09,.39,.12,j%2?moss:0x4d5b43,j,.85*sin(j),leaf);
    }
  }
}

function gallery(k:Ward,a:typeof arcades[number]){
  const {x,y,z,gap}=a;
  for(let i=0;i<=6;i++){
    const u=columnX(x,i);
    const avenue=a.z===3634 && a.id!==east;
    if(avenue && i>=5){
      k.put(u,y+.58,z,1.3,1.62+noise(i),1.3,ash,0,.11,shaft);
      k.put(u-1.28,y+.53,z-.33,1.18,3.46,1.18,stone,.51,1.49,k.level?shaft:fluted);
      continue;
    }
    if(a.z!==3634 || !i || i>=5)k.put(u,y+2.1,z,1.1,5.8,1.1,ash,0,0,k.level?shaft:fluted);
    if(!avenue || i===3 || i===4)k.put(u,y+4.9,z,1.48,.46,1.48,light);
    k.put(u,y+.19,z,1.5,.44,1.5,grey);
    if(avenue && i===1 && !k.level){
      k.put(u,y+5.04,z,1.28,.38,1.26,stone,.2,.09,shaft);
      k.put(u-.13,y+5.35,z,1.08,.31,1.11,ash,.42,.26,chip);
    }
    if(i===6)break;
    if(avenue && i!==3)continue;
    if(i===gap){
      k.put(u+2.4,y+.44,z+1.45,1.1,3.7,1.1,stone,.36,1.52,shaft);
      k.put(u+1.1,y+.4,z-1.3,2.3,.8,1.3,grey,.41,.23);
      continue;
    }
    k.arch(u+2.675,y+5,z,5.35,2.68,1.24);
    if(i!==gap+1)k.put(u+2.675,y+7.76,z,5.36,.28,1.55,light);
    else if(!k.level)shard(k,u+1.8,y+7.67,z,3.71,1.11,1.32,0,gap);
    if(i<gap && a.z!==3634){
      k.put(u,y+9.4,z,1,3,1,ash,0,0,shaft);
      k.arch(u+2.675,y+10.85,z,5.35,2.6,1);
      if(i===gap-1)k.put(u+5.35,y+9.4,z,1,3,1,ash,0,0,shaft);
      shard(k,u+2.675,y+13.45,z,5.35,2.2,1,0,i);
    }else if(i!==gap+1)shard(k,u+2.675,y+7.83,z,5.35,1.24+.97*noise(i+x),.86,0,i);
  }
}

function banner(k:Ward,x:number,y:number,z:number){
  k.put(x,y,z,3,.095,.095,wood);
  const point=(i:number,j:number)=>new V(x+i*.24-1.2+.12*j,y-j*(1.28+.18*noise(i)),z+.28*sin(i*1.2+j));
  for(let i=0;i<10;i++)for(let j=0;j<3;j++){
    if(j===2 && i%4===1)continue;
    k.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),i===0||i===9?0x85795a:0x25333d);
  }
}
function quay(k:Ward){
  const {x,s}=banks.find(b=>b.id===k.site.id)!;
  const edge=x-9*s;
  k.put(x-5.5*s,5.45,3640,7.32,3.25,66,damp);
  k.put(x-5.5*s,7.59,3640,7.15,1.22,66,grey);
  // Retaining wall returns stop at the two streets.
  for(const [z,len] of [[3613,14],[3629,6],[3661,26]]){
    const y=bankGrade(x+2*s,z);
    k.put(x-1.1*s,(y+7)/2,z,1.85,y-7,len,ash);
    k.put(x-1.1*s,y,z,2.06,.28,len,light);
  }
  if(k.site.id===east)for(const {x,y} of southTerrace){
    k.put(x,(y+4.54)/2,3679,3.2,y-5,12,grey);
    k.put(x,y-.13,3679,3.24,.26,12,ash);
  }
  if(k.level>=2)return;
  for(const t of quaySteps(s))k.put(t.x,t.y-.5,t.z,.4,1,5,damp);
  for(const t of approachSteps(x,s))k.put(t.x,t.y-.52,stairZ,.33,1.04,4,ash);
  for(let i=0;i<33;i++){
    const z=3608+i*2;
    k.put(edge,7.25,z,1,.3,1.99,ash);
    if(!k.level && abs(z-3656)>3 && abs(z-3616)>2){
      const u=edge-s*.31;
      k.put(u,7.96,z,.89,.52,1.98,i%4?ash:grey,0,.032*sin(i));
    }
    if(i%3 || abs(z-3656)<3)continue;
    k.put(edge+s*.62,8.61,z,.59,.87,.59,damp,0,0,shaft);
    k.put(edge+s*.62,9,z,.76,.21,.76,grey,0,0,shaft);
  }
  if(k.level)return;
  for(let i=0;i<17;i++){
    const u=edge-s*(.21+.4*i);
    k.put(u,8.04,3616,.38,.28,2.7+noise(i),wood,.035*sin(i),.07*sin(i*4));
    if(i%7===2)for(const a of sides)k.put(u,6.31,3616+a*1.31,.27,4.5,.27,wood,0,.04,shaft);
  }
  // Split clinker planking and exposed thwarts on a half-sunk skiff.
  const boat=edge-s*5;
  for(const a of sides)for(let i=0;i<9;i++){
    const p=(j:number,t:number)=>new V(boat+3-j*.64,5.76+t*.69+.46*cos(j*tau/9)+a*.18,3620+a*(.53+.47*t)*sin(j*PI/9));
    if(i!==3 || a<0)k.quad(p(i,0),p(i+1,0),p(i+1,1),p(i,1),wood);
    if(i%3===1)k.put(boat+3-i*.64,6.13,3620,.32,.1,1.45,wood,0,.09);
  }
  // The southern terrace has subsided into the river.
  if(k.site.id===east){
    shard(k,edge+2.5,7.7,3679,11,6,1.4,PI/2,7);
    for(let i=0;i<4;i++){
      k.put(edge+5.6,11.6,3673+i*4,1.2,6,1.2,stone,0,0,shaft);
      if(i!==1 && i<3)k.arch(edge+5.6,14.4,3675+i*4,4,2.4,1.2,PI/2);
    }
  }
  for(let i=0;i<28;i++){
    const t=noise(i),u=edge+s*(1.2-5*t),v=3666+sin(i*2)*(2+3*t);
    k.rubble(u,max(4.7,8.23-4*t)+.5*sin(i),v,i,1.6);
  }
}
// Fallen voussoirs keep their radial joints, with the keystone missing.
function archFall(k:Ward,x:number,y:number,z:number,r:number,yaw:number){
  for(let i=0;i<8;i++){
    const angle=.13+i*.27;
    const p=(a:number,t:number,b:number)=>{
      const u=(r*(.69+.31*t))*cos(a),v=b*r*.21;
      return new V(x+u*cos(yaw)+v*sin(yaw),y+r*(.69+.31*t)*sin(a)-.07*noise(i),z-u*sin(yaw)+v*cos(yaw));
    };
    const end=angle+.265;
    for(const b of sides)k.quad(p(angle,0,b),p(end,0,b),p(end,1,b),p(angle,1,b),light,.68+.44*noise(i));
    for(const t of [0,1])k.quad(p(angle,t,-1),p(end,t,-1),p(end,t,1),p(angle,t,1),t?stone:ash);
    for(const a of [angle,end])k.quad(p(a,0,-1),p(a,1,-1),p(a,1,1),p(a,0,1),grey);
  }
}

function square(k:Ward){
  const e=k.site.id===east;
  for(const s of sides){
    const x=e?2565:2385,z=3640+s*4.75,y=bankGrade(x,z);
    k.put(x,y+.2,z,2.04,.44,2.04,grey,0,0,shaft);
    k.put(x,y+1,z,1.72,1.4,1.72,ash,0,0,shaft);
    k.put(x,y+1.58,z,1.92,.32,1.92,stone,0,0,shaft);
    k.put(x,y+1.86,z,2.03,.25,2.03,light,0,0,shaft);
    // The headless sentinel lies beside its plinth.
    const facing=e?1:-1;
    const profile=[[1.97,.63,.73],[2.09,.61,.72],[2.64,.49,.58],[3.43,.36,.44],[3.49,.42,.48],
      [3.61,.39,.47],[4.18,.5,.67],[4.37,.46,.79],[4.53,.4,.64],[4.66,.25,.31],
      [4.77,.28,.29],[5.09,.36,.35],[5.15,.41,.38],[5.35,.3,.31],[5.62,.02,.03]];
    const ring=(i:number,j:number)=>{
      const [h,rx,rz]=profile[j],a=i*tau/14,fold=i%2 && j<8?.76:1;
      if(s>0)return new V(x-facing*(h-.68),y+.96-.1*h+cos(a)*rx*fold,z+sin(a)*rz*fold);
      return new V(x+facing*(cos(a)*rx*fold+(j>9?.09:-.05)),y+h+.04*sin(3*a),z+sin(a)*rz*fold);
    };
    const rows=s<0?profile.length-1:9;
    for(let i=0;i<14;i++){
      for(let j=0;j<rows;j++)k.quad(ring(i,j),ring(i+1,j),ring(i+1,j+1),ring(i,j+1),
        j===4 || j===11?light:j>5?stone:ash,i%2?.83:1);
      const cap=ring(i,rows).lerp(ring((i+7)%14,rows),.5);
      k.quad(ring(i,rows),ring(i+1,rows),cap,cap,grey);
    }
    if(s<0){
      // Helmet cheek plates, mantle, bent arms and hands on the sword.
      for(const a of sides){
        k.put(x+.23*facing,y+4.94,z+.23*a,.16,.45,.14,light,0,-facing*.22,shaft);
        k.put(x-.1*facing,y+5.35,z+.36*a,.16,.75,.13,stone,0,facing*.44,shaft);
        const elbow=new V(x+.19*facing,y+3.75,z+.59*a);
        k.beam(new V(x,y+4.32,z+.58*a),elbow,.37,ash);
        const hand=new V(x+.62*facing,y+3.76+a*.09,z+.09*a);
        k.beam(elbow,hand,.26,stone);
        k.put(hand.x,hand.y,hand.z,.26,.23,.29,light,0,.32,shaft);
        k.put(x,y+4.26,z+.59*a,.69,.43,.56,light,0,.29*facing,shaft);
      }
      k.put(x+.63*facing,y+2.99,z,.13,1.92,.19,grey);
      k.put(x+.63*facing,y+3.52,z,.17,.12,.82,light);
      k.put(x+.39*facing,y+5,z,.12,.32,.09,light,0,-facing*.21,shaft);
    }
    for(let j=0;j<16;j++){
      const u=x+(e?-1:1)*(3+noise(j)*10),v=3640+s*(3.93+noise(j*3)*1.6);
      k.rubble(u,bankGrade(u,v),v,j+4,j>13?.52:.83);
      k.put(u,bankGrade(u,v)+.11,v+.28,.08,.35,.09,moss,j,sin(j),leaf);
    }
    // Windrows of small chips and weeds at the foot of the larger falls.
    for(let j=0;j<(e?19:35);j++){
      const a=(e?2564:2372)+(e?-1:1)*noise(71+j)*(e?17:27);
      const b=3640+s*(2.48+noise(j+34)*2.1),h=bankGrade(a,b);
      k.rubble(a,h,b,47+j,.12+.42*noise(j+22));
      for(let m=0;m<2;m++)k.put(a+.18*sin(m*7),h+.14,b+.17*cos(m*7),
        .046,.18+.31*noise(j+m),.055,m%2?moss:0x435338,j+m,.81*sin(j*7+m),leaf);
    }
    if(!e){
      // Broken lengths of wall, with slipped courses spilling into the lane.
      for(let j=0;j<10;j++){
        const u=2373+2.72*j+.76*s,v=3640+s*(3.56+.62*sin(j*7+s));
        for(let m=0;m<5;m++){
          const a=u+.81*(m%3-1)+.27*sin(j+m),b=v+s*(.49*Math.floor(m/3)+.21*cos(m));
          k.put(a,bankGrade(a,b)+.14+.19*Math.floor(m/3),b,.79+.41*noise(j+m),.38,.66,
            m%3?stone:light,.66*s+.69*sin(m+j),.35*sin(j*3+m),chip,.89+.33*noise(m+j));
        }
        for(let m=0;m<5;m++)k.rubble(u+sin(m*4),bankGrade(u,v),v-s*(.5+noise(m+j)),m+j*11,.38);
      }
      archFall(k,s<0?2396:2382,11.65,3640+s*3.97,1.58,.41*s);
      // A short length of an intact return above two slipped courses.
      const wall=s<0?2377:2397;
      shard(k,wall,11.85,3640+s*4.23,3.92,1.47,.89,.19*s,7+s);
      for(let j=0;j<9;j++){
        const a=wall+.42*j-1.73,b=3640+s*(3.76+.12*sin(j)-.08*j);
        k.put(a,bankGrade(a,b)+.29+.22*noise(j),b,.71,.43,.59,light,.52*sin(j),.51*cos(j),chip);
      }
      for(let m=0;m<3;m++){
        const u=(s<0?2393.9:2391.6)+m*.98,v=3640+s*(3.31+.29*m);
        const h=bankGrade(u,v)+.42,yaw=-.31*s,roll=1.46+.18*sin(m);
        k.put(u,h,v,.94,.95,.94,light,yaw,roll,shaft);
        const dx=.43*sin(roll);
        k.put(u-dx*cos(yaw),h+.43*cos(roll),v+dx*sin(yaw),1.07,.13,1.07,stone,yaw,roll,shaft);
      }
    }
    if(!e)for(let i=0;i<14;i++){
      const u=2390+noise(i+57*s)*10,v=3640+s*(3.23+1.18*noise(i+12));
      for(let j=0;j<4;j++){
        const a=j*2.4;
        k.put(u+.19*sin(a),bankGrade(u,v)+.15,v+.19*cos(a),.044,.19+.35*noise(i+j),.036,
          j%3?moss:0x89864e,a,.24+.68*noise(j),leaf);
      }
    }
    if(!e)for(let j=0;j<56;j++){
      const u=2375+23*noise(j*17+s),v=3640+s*(1.24+1.64*noise(j+6));
      k.rubble(u,bankGrade(u,v),v,j+13,.22+.24*noise(j));
    }
    const u=e?2586:2379;
    for(let i=0;i<4;i++){
      const a=u+i*.84,b=z-s*.68,h=bankGrade(a,b);
      k.put(a,h+.56,b,.83,1.13,.84,0x62503e,.16*i,0,shaft);
      for(const t of [.24,.91])k.put(a,h+t,b,.87-.07*t,.09,.87-.07*t,soot,0,0,shaft);
      k.put(a,h+1.19,b,.9,.27,.76,grey,i,.14,chip);
    }
    k.put(u+1.3,bankGrade(u,z)+1,z,3.7,.26,.31,wood);
    for(let j=0;j<9;j++)k.put(u+.33*j,bankGrade(u,z)+.74,z+.32*s,.28,1.64+noise(j),.11,
      j%3?wood:0x655243,.21*sin(j),.2*cos(j));
  }
  banner(k,e?2567:2383.05,e?21.6:19.6,3634.64);
}

// Sections follow the crown of the road. A broken run loses courses
// towards its free end and exposes a ragged core under the coping.
function parapet(k:Ward,x:number,z:number,seed:number,breakAt:number){
  const n=k.level?1:3;
  const point=(i:number,t:number,row:number)=>{
    const u=i/n-.5,loss=breakAt ? max(0,.45+breakAt*u)**2 : 0;
    const h=max(.24,.54+.55*noise(seed*7)+.18*noise(i+seed)-loss*1.18);
    const w=[.54,.41,.52,.45][row];
    const a=x+u*2.34+loss*(noise(seed+i+row)-.5)*.46;
    return new V(a,deckY(a)+[-.09,h-.19,h-.09,h][row]+loss*t*.13,z+t*(w+.053*sin(i*5+row+seed)));
  };
  for(let j=0;j<n;j++){
    for(const t of sides)for(let r=0;r<3;r++){
      k.quad(point(j,t,r),point(j+1,t,r),point(j+1,t,r+1),point(j,t,r+1),
        r===0?ash:r===1?grey:light,.8+.23*noise(seed+j));
    }
    k.quad(point(j,-1,3),point(j,1,3),point(j+1,1,3),point(j+1,-1,3),light);
  }
  for(const j of [0,n])for(let r=0;r<3;r++)
    k.quad(point(j,-1,r),point(j,1,r),point(j,1,r+1),point(j,-1,r+1),grey);
}

// Dress the exposed gate piers with chamfered corners. The footing
// splays into the road and the capital flares into the spring line.
function gatePier(k:Ward,x:number,y:number,z:number,top:number,seed:number){
  const bands=[[y-.33,.56],[y+.57,.52],[y+.86,.41],[top-.73,.35],[top-.49,.42],[top-.32,.51],[top-.12,.52],[top,.44]];
  const corner=(i:number,j:number)=>{
    const [h,w]=bands[j],a=PI/4*Math.floor(i%8/2)*2;
    const u=w-.065*noise(i%8*7+seed+j),v=(i%2?1:-1)*w*(.41+.31*noise(seed+j+i%8));
    return new V(x+u*cos(a)-v*sin(a),h+.055*sin(seed+i%8+j),z+u*sin(a)+v*cos(a));
  };
  for(let j=0;j<bands.length-1;j++)for(let i=0;i<8;i++)
    k.quad(corner(i,j),corner(i+1,j),corner(i+1,j+1),corner(i,j+1),j===2?stone:j<2?ash:light,.77+.29*noise(seed+j+i));
}

function greatBridge(k:Ward){
  for(const s of sides){
    const X=(d:number)=>2473+s*d;
    const p=(d:number,z:number,h=0)=>new V(X(d),deckY(X(d))+h,z);
    const abutment=deckY(X(73));
    k.put(X(71.5),(abutment+4)/2,3640,3,abutment-4,15,grey);
    // A full arch and the severed haunch of the next one on either bank.
    for(const [center,radius] of [[58.4,12.2],[35.2,6.2]]){
      const n=k.level===2?10:24;
      for(let i=0;i<n;i++){
        const edge=(j:number)=>center+radius*cos(PI*j/n);
        const rise=(j:number)=>{
          const spring=(s<0?7.1:7.88)+(s<0?3.05:2.27)*max(0,(edge(j)-58.4)/12.2);
          const arch=spring+(deckY(X(edge(j)))-1.22-spring)*sin(PI*j/n);
          return edge(j)>65 ? max(arch,10.66+.18*(s+1)) : arch;
        };
        const a=edge(i),b=edge(i+1);

        const foot=(j:number,z:number)=>new V(X(edge(j)),rise(j),z);
        k.quad(foot(i,3632.5),foot(i+1,3632.5),foot(i+1,3647.5),foot(i,3647.5),i%3?grey:ash,.63);
        for(const t of sides){
          const z=3640+7.5*t;
          k.quad(foot(i,z),foot(i+1,z),p(b,z,-.78),p(a,z,-.78),grey);
          if(!k.level){
            // Project a ring of wedge stones from the solid spandrel.
            const rim=(j:number,r:number)=>{
              const angle=j*PI/n;
              return new V(X(edge(j)+r*cos(angle)),rise(j)+r*.88*sin(angle),z+t*.31);
            };
            const w=i===n/2?1.24:1.02;
            k.quad(foot(i,z),foot(i+1,z),rim(i+1,0),rim(i,0),grey);
            k.quad(rim(i,0),rim(i+1,0),rim(i+1,w),rim(i,w),light,.64+.56*noise(i+t));
            k.quad(rim(i,w),rim(i+1,w),rim(i+1,w).setZ(z),rim(i,w).setZ(z),ash);
          }
        }
      }
    }
    for(const t of sides){
      const z=3640+t*6.9;
      for(const {d,i} of parapets){
        if(k.level===2){k.put(X(d),deckY(X(d))+.48,z,2.34,.96,.94,ash);continue;}
        const broken=!parapets.some(p=>p.i===i+1)?-s:!parapets.some(p=>p.i===i-1)?s:0;
        parapet(k,X(d),z,i+s+t,broken);
        if(broken && !k.level){
          k.rubble(X(d)+broken*.86,deckY(X(d)),z-t*.71,i+s,.8);
          k.put(X(d)+broken*1.23,deckY(X(d))+.13,z-t*.23,1.26,.45,.83,stone,.34*t,.29*broken,chip);
        }
      }
      // Broader plinths above the cutwaters mark the surviving spans.
      for(const d of [28,43.8,68]){
        if(d===43.8 && s===t)continue;
        const u=X(d),y=deckY(u),h=d===28?1.4:2.7;
        if(d===68 && !k.level){
          // Hollow watch turrets flanking the landing.
          const spring=y+(t===s?5.84:4.54);
          for(const a of sides){
            const side=u+a*1.09;
            for(const b of sides){
              const v=z+b*.99;
              gatePier(k,side,y,v,spring,side+v);
            }
            k.arch(side,spring,z,2.58,1.76,.78,PI/2);
            shard(k,side,spring+1.75,z,2.65,a===t?2.9:1,.77,PI/2,5+a+t);
            if(a===t)k.arch(u,spring,z+a*.99,2.81,1.76,.77);
            shard(k,u,y-.13,z+a*.99,2.4,1.66,.79,0,6+t+a);
          }
          continue;
        }
        k.put(u,y+.58,z,1.61,1.42,1.48,grey);
        k.put(u,y+1.28,z,1.7,.25,1.61,light);
        k.put(u,y+1.35+h/2,z,1.08,h,1.12,stone);
        k.put(u,y+1.37+h,z,1.26,.28,1.34,ash);
        if(!k.level)k.put(u,y+1.64+h,z,1.03,.59,1.06,light,d,.16,chip);
      }
      // Remaining ribs taper towards the breach.
      for(let j=0;j<6+s*t;j++){
        const end=(i:number)=>new V(X(27-i*.91),deckY(X(27))-5.8*(1-i/8)**2-.69,z);
        k.beam(end(j),end(j+1),1.32-.061*j,j%2?ash:grey,1.53);
        if(j<4){
          const a=end(j),b=end(j+1);
          for(const edge of sides){
            const dz=edge*.68;
            const top=(i:number)=>p(27-i*.91,z+dz,-.49);
            k.quad(a.clone().setZ(z+dz),b.clone().setZ(z+dz),top(j+1),top(j),grey);
          }
        }
        if(!k.level){
          const a=end(j);
          k.put(a.x,a.y+.54,z,1.12,.94,1.32,stone,.12*j,-s*j*.09,chip);
        }
      }
    }
    // Blind relieving arches in the exposed face of the eastern pier.
    if(s>0 && !k.level){
      for(const t of [-1,0,1]){
        const v=3640+t*4.38;
        k.put(X(24.03),9.19,v,.19,6.56,3.21,soot,0,0,box,.56);
        k.arch(X(23.95),11.37,v,4.35,2.25,.82,PI/2,stone);
        for(const a of sides)k.put(X(23.93),8.66,v+a*1.85,.95,5.61,.61,ash);
      }
    }
    // A tilted length of dressed coping remains above the drowned arch.
    if(!k.level)for(let i=0;i<7;i++){
      const a=new V(X(18+i*.91),6.23+i*.34,3632+i*.39);
      const b=new V(X(18+(i+1)*.91),6.57+i*.34,3632+(i+1)*.39);
      k.beam(a,b,1.18,i%3?ash:stone,1.43);
      k.beam(a.clone().setY(a.y+.64),b.clone().setY(b.y+.64),.24,light,1.63);
    }
    const n=k.level===2?4:fractureSegments;
    for(let i=0;i<n;i++){
      const z=3632.5+i*15/n,v=z+15/n,a=fracture(z,s),b=fracture(v,s);
      const depth=-1.22+.43*sin(i*11);
      k.quad(p(a,z),p(b,v),p(29,v),p(29,z),ash,.87+.13*noise(i));
      const nextDepth=-1.22+.43*sin((i+1)*11);
      k.quad(p(a,z,depth),p(b,v,nextDepth),p(29,v,-.78),p(29,z,-.78),damp);
      k.quad(p(a,z),p(b,v),p(b,v,nextDepth),p(a,z,depth),grey);
      if(!k.level){
        k.rubble(X(a+.32),deckY(X(a)),z,i,s<0 && abs(z-3640)<3?.27:.77);
        if(i%3===0){
          const drop=2.18+1.18*noise(i);
          for(let m=0;m<3;m++)
            k.put(X(a+.73-.31*m),deckY(X(a))-drop*.55+.37*m,z,1.42,.81,.96,
              m%2?stone:grey,.08*sin(i),s*(.32+.29*sin(i+m)),chip);
        }
      }
      if(!i || i===n-1){
        const u=i?v:z,d=i?b:a;
        k.quad(p(d,u),p(29,u),p(29,u,-.78),p(d,u,i?nextDepth:depth),grey);
      }
    }
    for(let d=29;d<73;d++){
      // Worn wheel tracks between paler margins. Keep the transverse
      // joints staggered and the surface exactly at support height.
      const lanes=k.level?[3632.5,3634,3646,3647.5]:
        [3632.5,3634,3634.4,3636,3637.6,3638.3,3640,3641.7,3642.4,3644,3645.6,3646,3647.5];
      for(let j=1;j<lanes.length;j++){
        const edge=(u:number,i:number)=>p(u,lanes[i]+(i>2 && i<lanes.length-3?.055*sin(u+i)+.08*sin(u*.36):0));
        const margin=min(j,lanes.length-j);
        const color=margin===2?light:margin===1?grey:ash;
        k.quad(edge(d,j-1),edge(d,j),edge(d+1,j),edge(d+1,j-1),color,(margin===5?.74:margin===1?.48:margin===3?.65:.84)+.24*noise(d+j*31));
      }
      if(!k.level)for(const t of sides){
        const z=3640+t*7.5;
        const ledge=(u:number,h:number,w:number)=>p(u,z+t*w,h);
        k.quad(ledge(d,-.46,0),ledge(d+1,-.46,0),ledge(d+1,-.27,.23),ledge(d,-.27,.23),grey);
        k.quad(ledge(d,-.27,.23),ledge(d+1,-.27,.23),ledge(d+1,-.11,.23),ledge(d,-.11,.23),light,.86+.26*noise(d));
        k.quad(ledge(d,-.11,.23),ledge(d+1,-.11,.23),ledge(d+1,0,0),ledge(d,0,0),ash);
      }
      // Only the deck over the piers needs a separate underside.
      if(abs(d-43.5)<3 || d>=70 || d<30)
        k.quad(p(d,3632.5,-.78),p(d,3647.5,-.78),p(d+1,3647.5,-.78),p(d+1,3632.5,-.78),damp);
      for(const z of [3632.5,3647.5])k.quad(p(d,z),p(d+1,z),p(d+1,z,-.78),p(d,z,-.78),stone);
    }
    const x=X(43.8),y=deckY(x),z=3640+s*5.65;
    k.put(x,y+2.4,z,4.9,5,3.5,ash);
    for(const a of sides){
      // Paired slits and sloping imposts on the bridge-house returns.
      k.put(x+a*2.48,y+2.9,z,.14,2.72,1.06,soot,0,0,box,.44);
      k.arch(x+a*2.58,y+3.78,z,1.58,.86,.36,PI/2,light);
      k.put(x+a*2.64,y+2.65,z,.21,2.38,.12,grey);
      for(const t of sides){
        k.put(x+a*2.58,y+2.65,z+t*.67,.32,2.33,.26,stone);
        if(!k.level && s<0 && a<0)gatePier(k,x+a*2.27,y,z+t*1.44,y+4.86,z+t);
        else k.put(x+a*2.37,y+2.34,z+t*1.55,.59,4.79,.62,light);
      }
      k.put(x+a*2.54,y+1.53,z,.38,.22,.94,light);
      if(!k.level && s<0)shard(k,x+a*2.65,y-.19,z,3.58,1.21,.81,PI/2,7+a);
      else k.put(x+a*2.6,y+.38,z,1.14,.84,3.75,grey,0,a*.16);
    }
    k.put(x,y+4.9,z,5.25,.41,3.86,light);
    for(const t of sides){
      for(const b of sides){
        k.put(x+t*1.96,y+6.28,z+b*1.29,.91,2.52,.89,stone);
        k.put(x+t*1.96,y+7.4,z+b*1.29,1.15,.31,1.16,light);
      }
      if(t===s)k.arch(x+t*1.96,y+7.51,z,3.45,2.45,.91,PI/2);
      k.arch(x,y+7.51,z+t*1.24,4.8,2.45,.91);
    }

    for(const t of sides)shard(k,x,y+9.94,z+t*1.26,4.82,t===s?3.6:1.3,.91,0,6+s+t);
    shard(k,x+s*1.98,y+9.94,z,3.37,3.35,1,PI/2,5+s);
    if(!k.level){
      banner(k,x,y+6,z-s*1.82);
      for(let i=0;i<53;i++){
        const spread=noise(i+42+s),a=X(18+spread*10),b=3640+sin(i*4+s)*12;
        if(abs(b-3640)>3.8)k.rubble(a,5.71+.71*noise(i*7),b,i,1.92);
      }
      // A fallen arch ring and a broken length of cornice project out of the water.
      for(const t of sides){
        const z=3640+t*11;
        archFall(k,X(21+s*t),5.18,z,4.24+.74*s*t,.57*s*t);
        if(s===t)continue;
        const a=new V(X(17),5.81,z+t*2),b=new V(X(24),7.35,z+t*3);
        k.beam(a,b,1.38,stone,1.92);
        k.beam(a.add(new V(0,.77,0)),b.add(new V(0,.77,0)),.26,light,2.24);
      }
      for(let j=0;j<11;j++){
        const z=3632+j*1.53;
        if(abs(z-3640)<3.8)continue;
        // Fallen voussoirs still follow partial arcs in the shallows.
        for(let m=0;m<4;m++){
          const a=.46*m+.33*sin(j),u=X(22+2*cos(a)+2*sin(j*4+s));
          k.put(u,5.41+2.15*sin(a)+.44*noise(j),z,1.56,1.06,1.39,
            m%2?stone:ash,.14*sin(j),s*a,chip);
        }
      }
      for(let i=0;i<(s<0?71:24);i++){
        const u=X(30+noise(i)*37);
        k.rubble(u,deckY(u)-.035,3640+(i%2?1:-1)*(3.65+2.59*noise(i+3)),i,.34+.72*noise(i));
      }
    }
  }
}

// Octagonal drum and broken slate shell. Give each surviving segment
// an inner lining and a ragged return along the exposed edge.
function rotunda(k:Ward,x:number,y:number,z:number,r:number,broken:boolean){
  const n=broken?16:12,base=broken?y+6:y+9,roof=broken?y+28:y+15;
  const ring=(i:number,h:number,radius:number)=>new V(x+radius*cos(i*tau/n),h,z+radius*sin(i*tau/n));
  const band=(h:number,b:number,w:number,v:number,c:number)=>{
    for(let i=0;i<n;i++)k.quad(ring(i,h,w),ring(i+1,h,w),ring(i+1,b,v),ring(i,b,v),c);
  };
  band(y,base,r*1.09,r,ash);
  band(base-1,base,r*1.16,r*1.08,light);
  band(base,roof,r*.78,r*.78,soot);
  const count=broken?2:1;
  for(let j=0;j<count;j++){
    const h=(roof-base)/count,a=base+j*h;
    band(a,a+.5,r*1.08,r*1.08,grey);
    band(a+.5,a+.95,r*1.09,r,light);
    for(let i=0;i<n;i++){
      const p=ring(i,a+h*.41,r),q=ring(i+.5,a+h*.72,r*cos(PI/n));
      k.put(p.x,p.y,p.z,r*.16,h*.8,r*.17,stone,-i*tau/n);
      if(!k.level && broken){
        k.put(p.x,a+.96,p.z,r*.2,.44,r*.21,light,-i*tau/n);
        k.put(p.x,a+h*.71,p.z,r*.19,.33,r*.21,light,-i*tau/n);
      }
      if(k.level<2)k.arch(q.x,q.y,q.z,2*r*sin(PI/n),h*.28,r*.17,PI/2-(i+.5)*tau/n);
    }
  }
  band(roof-.32,roof+.34,r,r*1.11,light);
  const rows=k.level===2?4:9;
  const shell=(i:number,j:number,offset=0)=>{
    const a=PI*.5*j/rows;
    return ring(i,roof+.31+(r*1.09+offset)*sin(a),(r*1.06+offset)*cos(a));
  };
  const limit=(i:number)=>broken && i>=6 && i<=10?Math.floor(rows*[.61,.22,.08,.27,.47][i-6]):rows;
  for(let i=0;i<n;i++){
    for(let j=0;j<limit(i);j++){
      const a=shell(i,j),b=shell(i+1,j),c=shell(i+1,j+1),d=shell(i,j+1);
      k.quad(a,b,c,d,i%3?slate:0x62696a,1-.14*(j%2));
      if(broken){
        k.quad(shell(i,j,-.38),shell(i+1,j,-.38),shell(i+1,j+1,-.38),shell(i,j+1,-.38),0x20272b);
        if(j===limit(i)-1)k.quad(c,d,shell(i,j+1,-.38),shell(i+1,j+1,-.38),grey);
      }
      if(k.level<2)k.beam(a,d,r*.054,ash);
      if(broken && j>=limit(i+1))k.quad(b,c,shell(i+1,j+1,-.38),shell(i+1,j,-.38),grey);
      if(broken && j>=limit(i-1))k.quad(a,d,shell(i,j+1,-.38),shell(i,j,-.38),grey);
    }
    if(broken && i>=6 && i<=10)for(let j=limit(i);j<min(rows,limit(i)+(i===9?5:2));j++)
      k.beam(shell(i,j),shell(i,j+1),.46,ash);
  }
}
function tower(k:Ward){
  const x=2575,z=3655;
  for(const s of sides){
    for(const a of sides){
      k.put(x+a*5.83,23,z+s*8,6.62,14,1.34,ash);
      k.put(x+s*10,23,z+a*5.19,1.35,14,5.58,stone);
      k.put(x+a*7.94,26,z+s*8,1.18,16,2.1,light);
    }
    k.arch(x,26,z+s*8,6,3.5,1.35);
    k.arch(x+s*10,26,z,5.6,3.5,1.35,PI/2);
    if(s>0){
      k.put(x,22,z+8,5.1,12,1.25,grey);
      k.put(x+10,22,z,1.25,12,5,grey);
    }
  }
  k.put(x,30,z,22.5,1.24,20.3,grey);
  k.put(x,31,z,24.2,.89,21.24,light);
  k.put(x,32,z,21.6,1.52,20,ash);
  rotunda(k,x,32,z,10.45,true);
  rotunda(k,2554,12,3648,5.13,false);
  // Sloping buttresses frame the lower hall.
  for(const s of sides){
    k.beam(new V(2548,12,3648+s*3),new V(2550,21,3648+s*3),1.29,ash,1.31);
    k.put(2549.7,20.6,3648+s*3,1.68,.41,1.64,light);
  }
  for(const t of steps)k.put(x,t.y-.68,t.z,6,1.36,.31,stone);
  k.put(x,17.66,z,20,.67,16,grey);
  k.put(x,18.27,z+3,2.24,.48,2.24,ash);
  k.put(x,18.9,z+3,1.34,1.18,1.34,grey,0,0,shaft);
  k.put(x,19.51,z+3,1.84,.3,1.84,light);
  if(k.level)return;
  for(let i=0;i<10;i++)for(let j=0;j<8;j++){
    if(noise(i*19+j)<.15)continue;
    k.put(x-9+i*2,17.99,z-7+j*2,1.98,.14,1.98,ash,0,.016*sin(i*j));
  }
  for(let i=0;i<32;i++){
    const a=tau*i/32;
    if(abs(cos(a))>.36 && abs(sin(a))>.32)k.rubble(x+8*cos(a),18,z+6*sin(a),i);
  }
  for(const s of sides)banner(k,x+5*s,28,3646.16);
}

// Each pier, its cutwaters and the exposed broken courses are a single
// instance. The short central stumps use the same profile as the tall pair.
function pierGeometry(level:number){
  const f=new Faces();
  const corners=[[-.5,-.5],[0,-.7],[.5,-.5],[.5,.5],[0,.7],[-.5,.5]];
  const point=(i:number,y:number,scale:number)=>{
    const [x,z]=corners[i%6];
    return new V(x*scale,y,z*scale);
  };
  const bands=[[-.5,1.05],[.24,1],[.26,1.07],[.32,1.07],[.34,1],[.5,1]];
  for(let i=0;i<6;i++){
    for(let j=1;j<bands.length;j++){
      const [a,u]=bands[j-1],[b,v]=bands[j];
      f.quad(point(i,a,u),point(i+1,a,u),point(i+1,b,v),point(i,b,v),0xffffff,j===1?.62:1);
    }
    f.quad(point(i,.5,1),point(i+1,.5,1),new V(0,.5,0),new V(0,.5,0),0xffffff);
  }
  if(!level)for(let i=0;i<8;i++){
    const x=.32*sin(i*27),z=.47*sin(i*5);
    const top=.514+.032*noise(i),w=.065+.086*noise(i+4);
    const p=(a:number,b:number,t:boolean)=>new V(x+a*w+(t?.034:0),t?top+.012*a:.48,z+b*.051);
    for(const a of sides){
      f.quad(p(a,-1,false),p(a,1,false),p(a,1,true),p(a,-1,true),0xffffff,.74);
      f.quad(p(-1,a,false),p(1,a,false),p(1,a,true),p(-1,a,true),0xffffff,.86);
    }
    f.quad(p(-1,-1,true),p(1,-1,true),p(1,1,true),p(-1,1,true),0xffffff);
  }
  return f.geometry();
}
function supports(k:Ward){
  const id=k.site.id,posts=osgiliathPosts(id);
  const geometry=id===bridge?pierGeometry(k.level):id===dome?box:k.level?shaft:fluted;
  const m=limestone(k.level,id===bridge);
  m.color.setHex(id===bridge?grey:stone);
  const mesh=new T.InstancedMesh(geometry,m,posts.length);
  mesh.name="Osgiliath piers";
  k.group.add(mesh);
  return (mask:number)=>{
    mesh.count=0;
    posts.forEach((p,i)=>{
      if(!(mask&1<<i))mesh.setMatrixAt(mesh.count++,new T.Matrix4().makeScale(p.width,p.height,p.depth).setPosition(p.x,p.y,p.z));
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.boundingSphere=null;
  };
}
function skyline(k:Ward){
  const {id,x,z}=k.site;
  if(id===bridge){
    for(const s of sides)k.put(x+s*49,12.6,z,48,3,15,grey);
  }else if(id===dome){
    k.put(x,26,z,22,16,20,ash);
    k.put(x,45,z,17,23,17,stone,0,0,shaft);
    k.put(x,56,z,18,19,18,slate,0,0,distantDome);
  }else{
    for(const r of ruins.filter(r=>r.id===id)){
      const a=r.x-r.w/2,b=r.x+r.w/2,c=r.z-r.d/2,d=r.z+r.d/2,y=r.y-2,h=r.y+r.h;
      for(const u of [a,b])k.quad(new V(u,y,c),new V(u,y,d),new V(u,h,d),new V(u,h-2,c),ash);
      for(const v of [c,d]){
        const top=v===c?h-2:h;
        k.quad(new V(a,y,v),new V(b,y,v),new V(b,top,v),new V(a,top,v),grey);
      }
    }
  }
}
function brazier(k:Ward,[x,y,z]:number[]){
  const point=(i:number,r:number,h:number)=>new V(x+r*cos(i*PI/3),y+h,z+r*sin(i*PI/3));
  const bands=[[-.21,.31],[.23,.27],[1.18,.175],[1.26,.29],[1.62,.45],[1.7,.46]];
  for(let i=0;i<6;i++){
    for(let j=1;j<bands.length;j++){
      const [a,u]=bands[j-1],[b,v]=bands[j];
      k.quad(point(i,u,a),point(i+1,u,a),point(i+1,v,b),point(i,v,b),j<3?grey:j===5?0x926d43:soot);
    }
    if(!k.level && i%2===0){
      // A forged lip with three prongs around the bed of coals.
      const spike=point(i,.48,1.93+.09*noise(x+i));
      k.quad(point(i-.17,.47,1.65),point(i+.17,.47,1.65),spike,spike,soot);
      k.quad(point(i,.28,1.26),point(i,.46,1.66),spike,spike,wood);
    }
    const tip=point(1,.08,1.79+.055*noise(x));
    k.quad(point(i,.42,1.69),point(i+1,.42,1.69),tip,tip,0x312a26);
    const j=k.positions.length/3-4;
    k.coals.set(j,.24);
    k.coals.set(j+1,.24);
    k.coals.set(j+2,.76);
    k.coals.set(j+3,.76);
    // Fold the flames into the bowl at dawn. Values above one encode
    // the height of each tip, with unequal tongues around the rim.
    if(k.level<2){
      const crest=point(i+.53,.22,1.66);
      k.quad(point(i,.36,1.67),point(i+1,.36,1.67),crest,crest,soot);
      const end=k.positions.length/3;
      k.coals.set(end-4,.61);
      k.coals.set(end-3,.61);
      const height=1.34+.51*noise(x+z+i);
      k.coals.set(end-2,height);
      k.coals.set(end-1,height);
    }
  }
}
export function osgiliathModel(site:Site,root:T.Group){
  const updates:((mask:number)=>void)[]=[];
  // Register once on the root so fading tiers never double the light.
  const fires=osgiliathFires(site.id);
  const lights=fires.map(([x,y,z])=>({x:x-site.x,y:y+1.98-site.y,z:z-site.z,nx:0,nz:0,flame:true}));
  let broken=0;
  root.userData.syncPosts=(mask:number)=>{
    broken=mask;
    for(const update of updates)update(mask);
  };
  const select=tiers(root,osgiliathLod,level=>{
    const k=new Ward(site,level);
    if(level===3)skyline(k);
    else{
      const sync=supports(k);
      sync(broken);updates.push(sync);
      if(site.id===bridge)greatBridge(k);
      else if(site.id===dome)tower(k);
      else{
        for(const r of ruins)if(r.id===site.id)house(k,r);
        if(level<2)for(const a of arcades)if(a.id===site.id)gallery(k,a);
        quay(k);
        if(!level)square(k);
      }
    }
    if(level<3)for(const fire of fires)brazier(k,fire);
    return k.finish(fires);
  });
  return (_dt:number,time:number,x:number,z:number)=>{
    emberTime.value=time;
    const level=select(hypot(x-root.position.x,z-root.position.z),time);
    root.userData.nightLights=level>=0 && level<3?lights:undefined;
  };
}

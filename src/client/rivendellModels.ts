import * as T from "three";
import type { HeightGrid } from "../shared/heightmap.ts";
import { bridgeDepth, bridgeHeight, cascade, chairs, circle, council, councilArch, crossing, footHeight, gallery, galleryPosts,
  hallColumns, halls, pavilion, pavilionArch, rivendellPosts, rivendellRanges, rivendellSite,
  rivendellWorld, RIVENDELL_X, RIVENDELL_Y, RIVENDELL_YAW, RIVENDELL_Z, spire, stairs, streams
} from "../shared/rivendell.ts";
import { Kit, type Finish } from "./shireModels.ts";
import { stableRangeLod } from "../shared/lod.ts";
import { card } from "./shirePlants.ts";
import { canopy, distant, ledge, light, limestone, mist, shingles, timber, torrent } from "./rivendellMaterials.ts";

const {sin,cos,PI}=Math,tau=PI*2,sides=[-1,1];
const ivory=0xe8d5ac,sand=0xc4ab89,bronze=0xb89153,oak=0x765038,slate=0x587675;
const rand=(i:number)=>.5+.5*sin(173.31*i+sin(i*2.13)*45);
type Point={x:number;z:number};
type XYZ=[number,number,number];
const vector=(a:XYZ)=>new T.Vector3(...a);
class Valley extends Kit {
  override material(k:Finish){
    switch(k){
      case "metal":return light;
      case "cloth":return torrent;
      case "turf":return mist;
      case "foliage":return canopy();
      case "produce":return distant;
      case "wood":return timber;
      case "moss":return ledge;
      case "slate":return shingles;
      default:return limestone;
    }
  }
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    super.add(g,!this.detail && k!=="cloth" && k!=="turf" && k!=="metal"?"produce":k,c,x,y,z,rz,rx,ry);
  }
  column(x:number,z:number,y:number,h:number,r:number,top=r,c=sand,n=this.near?10:6,k:Finish="stone"){
    this.add(new T.CylinderGeometry(top,r,h,n,1,true),k,c,x,y+h/2,z);
  }
  // Continuous ribbons of carving along each branch.
  curve(points:XYZ[],r:number,c=ivory,k:Finish="stone",steps=this.near?7:4){
    const line=new T.CatmullRomCurve3(points.map(vector));
    this.add(new T.TubeGeometry(line,steps,r,this.near?5:3,false),k,c,0,0,0);
  }
  lamp(x:number,y:number,z:number){
    this.nightLights.push({x,y,z,nx:0,nz:1,flame:true});
    this.add(new T.OctahedronGeometry(.34).scale(.8,2,.8),"metal",0xffcf83,x,y,z);
    if(this.near)for(const d of sides)this.column(x,z,y+d*.49-.12,.24,d>0?.31:.09,d>0?.09:.31,bronze);
  }
  // Branches meet in a pointed arch. A second, reverse-bent pair forms leaf eyes.
  arcade(path:Point[],y:number,h:number,skip:(i:number)=>boolean=()=>false){
    path.forEach(({x,z},i)=>{
      if(!skip(i))this.column(x,z,y,h,.33,.21,ivory);
      if(!this.detail)return;
      if(this.near){
        this.column(x,z,y,.56,.52,.36);
        this.column(x,z,y+h*.58,.3,.24,.43,bronze);
      }
      if(!i)return;
      const prev=path[i-1];
      const p=(t:number,v:number):XYZ=>[x+(prev.x-x)*t,y+v*h,z+(prev.z-z)*t];
      for(const side of [0,1]){
        const d=1-2*side;
        this.curve([p(side,.55),p(side+.08*d,.79),p(side+.34*d,.92),p(.5,1.01)],.19);
        if(this.near)this.curve([p(side,.74),p(side+.18*d,.97),p(side+.28*d,.89),p(side+.11*d,.83),p(side,1.08)],.068,bronze);
      }
      if(this.near && i%2)this.lamp(x,y+h*.69,z+.36);
    });
  }
}

function hall(k:Valley,h:typeof halls[number]){
  const {x,y,z,w,d}=h,eave=y+h.h,front=z+d/2,half=w/2+2;
  k.box("wood",oak,x,y+h.h/2,z-2.5,w,h.h,d-5);
  k.box("stone",sand,x,y+.55,z-2.5,w+.22,1.1,d-4.8);
  k.box("wood",oak,x,eave-.17,z,w+.6,.6,d+.4);
  const path=hallColumns.filter(p=>p.z===front);
  k.arcade(path,y,h.h,()=>h===halls[0]);
  if(!k.detail)k.box("metal",0x5a3926,x,y+h.h*.46,front-4.91,w*.86,h.h*.46,.12);
  if(k.detail){
    for(let i=0;i<6;i++){
      const u=x+w*((i+.5)/6-.5),v=front-4.91,b=w/18;
      k.box("metal",0x644124,u,y+h.h*.46,v,b*2,h.h*.61,.12);
      k.box("wood",oak,u,y+h.h*.46,v+.1,.14,h.h*.62,.18);
      for(const sign of sides)k.curve([[u+sign*b,y+1,v+.1],[u+sign*b,y+h.h*.63,v+.1],
        [u,y+h.h*.84,v+.1]],.13,ivory);
      if(k.near){
        for(const sign of sides)k.curve([[u,y+1.6,v+.17],[u+sign*b*.74,y+h.h*.47,v+.17],[u,y+h.h*.71,v+.17]],.06,bronze);
        k.box("wood",bronze,u,y+h.h*.34,v+.16,b*2,.12,.12);
      }
    }
    for(const sign of sides){
      for(let j=0;j<5;j++){
        const v=z-d/2+2+j*(d-5)/5;
        k.box("metal",0x583d2a,x+sign*(w/2+.04),y+h.h*.53,v,.14,h.h*.48,2);
        k.box("wood",bronze,x+sign*(w/2+.12),y+h.h*.53,v,.16,h.h*.52,.15);
        k.column(x+sign*(w/2+.18),v-1.6,y,h.h,.32,.22);
      }
      // Interrupted balustrade leaves the centre of each loggia open.
      for(const v of [.24,1.05])k.box("stone",ivory,x+sign*w/3,y+v,front+.05,w/3,.14,.22);
      if(k.near)for(let j=0;j<17;j++)k.column(x+sign*w*(1/6+j/48),front,y,.99,.072,.048,bronze,5);
    }
  }
  // Ruled roof halves: concave sweep from ridge to eave, lifted at both verges.
  const roof=(u:number,v:number):XYZ=>[x+half*u,eave+.27+half*.82*(1-Math.abs(u))**1.55+
    (2.3-1.5*Math.abs(u))*v**6,z+v*(d/2+2.4)];
  for(const sign of sides){
    const g=new T.PlaneGeometry(1,1,k.near?14:k.detail?7:3,k.near?14:k.detail?6:2);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<p.count;i++){
      const u=uv.getX(i)*sign,v=uv.getY(i)*2-1;
      p.setXYZ(i,...roof(u,v));
      uv.setXY(i,v*d/4.8,Math.abs(u)*half/2.4);
    }
    g.computeVertexNormals();g.userData.coursed=true;
    k.add(g,"slate",slate,0,0,0);
    if(!k.detail)continue;
    const verge=[0,.18,.4,.71,1].map(u=>roof(u*sign,1));
    for(const face of sides){
      k.curve(verge.map(([a,b,t])=>[a,b,z+face*(t-z)]),.32,ivory);
      k.curve([roof(0,face*.74),roof(0,face),[x,verge[0][1]+2,z+face*(d/2+3.4)]],.2,bronze);
    }
    k.curve([-1,-.76,0,.76,1].map(v=>roof(sign,v)),.26,oak,"wood");
    const f=front+2.25;
    for(let j=1;j<=5;j++){
      const [a,b]=roof(sign*j/7,1);
      k.column(a,f,eave,b-eave,.16,.09,bronze);
    }
    k.curve([[x+sign*half*.68,eave,f],[x+sign*half*.32,eave+half*.29,f],
      [x+sign*half*.15,eave+half*.47,f],[x,verge[0][1]-.4,f]],.21);
    if(k.near)k.curve([[x,eave+.4,f],[x+sign*half*.17,eave+half*.31,f],[x,eave+half*.54,f]],.115,bronze);
  }
  if(k.detail){
    k.curve([-1,-.8,-.5,0,.5,.8,1].map(v=>roof(0,v)),.34,bronze,"stone",14);
    if(k.near)for(let i=-16;i<=16;i++){
      const [a,b,t]=roof(0,i/16);
      k.column(a,t,b,.74,.19,.025,bronze,5);
    }
  }
}

function house(k:Valley){
  k.box("stone",sand,0,2,-34.5,40,10,29);
  for(const sign of sides)k.box("stone",sand,48*sign,-2,-19,32,4,34);
  if(k.detail)for(const step of stairs)k.box("stone",ivory,0,step.y/2,step.z,10,step.y,.4);
  else k.box("stone",ivory,0,3.2,-13,10,.55,15.66,0,Math.atan(.5));
  for(const h of halls)hall(k,h);
  if(k.detail)for(const d of sides){
    // Spring mouths set in the retaining wall spill into carved basins.
    const x=d*12;
    k.box("stone",sand,x,.21,-16,6.2,.5,7.8);
    k.box("stone",ivory,x,.59,-12.2,6.4,.36,.34);
    if(k.near)for(const sign of sides)for(let j=0;j<7;j++){
      const u=x+sign*(3.2+.55*rand(j)),z=-12.2-j;
      for(let i=0;i<3;i++)k.add(card("oak",2,1.5),"foliage",j%2?0x58652c:0x85832c,u,.46,z,.1*j,.23,i);
    }
    for(const side of sides){
      k.box("stone",ivory,x+side*3,.59,-16,.36,.36,7.8);
      k.column(x+side*2.6,-19.6,0,7,.48,.32,ivory);
      k.curve([[x+side*2.6,4,-19.6],[x+side*2,5.7,-19.6],[x,6.75,-19.6]],.21);
    }
    k.box("wood",0x2d2720,x,4.7,-19.95,3.4,1.7,.24);
    k.box("stone",ivory,x,4.1,-19.5,4,.34,1.3);
    const spring=new T.PlaneGeometry(1,1,10,5);
    const {position:p,uv}=spring.attributes;
    [[-19.85,4.36,1.5],[-18.74,4.31,1.53],[-18.3,3.82,1.6],[-17.5,.62,1.77],
      [-16,.56,2.82],[-12.3,.53,2.82]].forEach(([z,y,r],i)=>{
      for(let j=0;j<=10;j++){
        const index=11*i+j;
        p.setXYZ(index,x+(j/5-1)*r,y,z+.06*cos(j+i));
        uv.setXY(index,j/10,i*1.8);
      }
    });
    spring.computeVertexNormals();
    k.add(spring,"cloth",0xffffff,0,0,0);
    const color=spring.attributes.color;
    for(let i=0;i<p.count;i++)color.setXYZ(i,Math.floor(i/11)===3?1:0,i<44?1:0,0);
    k.add(new T.PlaneGeometry(5,3),"turf",0xffffff,x,1.16,-16.8);
    for(let j=0;j<4;j++){
      const y=j*2,z=-6-4*j;
      k.column(d*4.9,z,y,1.25,.32,.22,ivory);
      k.lamp(d*4.9,y+1.75,z);
    }
    k.curve([[d*4.9,1,-6],[d*4.9,4.5,-13],[d*4.9,8,-20]],.14,bronze);
  }
  const {x,z,r}=spire;
  k.column(x,z,7,32,r,2,ivory,10);
  k.column(x,z,39,3,2,4,bronze,10);
  k.arcade(circle(x,z,3.5,8),42,8,i=>i===8);
  k.column(x,z,50,14,4.6,.05,slate,10,"slate");
  if(k.detail){
    k.column(x,z,42,8,1.6,1.3,0xffac52,8,"metal");
    for(let i=0;i<8;i++){
      const a=i*PI/4;
      const at=(r:number,y:number):XYZ=>[x+r*sin(a),y,z+r*cos(a)];
      k.curve([at(2.2,36),at(4.4,43),at(3.7,49),at(5.1,53)],.19);
      k.curve([at(4.6,50),at(2.4,55),at(.1,65)],.13,bronze);
    }
  }
}

// Sweep a solid deck and a thinner arch through the same cross sections.
// The long bridge runs along Z, garden crossings along X.
function span(k:Valley,side=0){
  const long=!side,n=long?(k.detail?48:16):(k.detail?12:4);
  const w=long?crossing.halfWidth:2.5;
  const point=(t:number,u:number,drop:number):XYZ=>{
    const v=long?crossing.start+t*(crossing.end-crossing.start):side*(20+t*12);
    return long?[u,bridgeHeight(v)-drop,v]:[v,footHeight(v)-drop,10+u];
  };
  const arch=(t:number)=>long?bridgeDepth(crossing.start+t*(crossing.end-crossing.start)):.45+1.6*(2*t-1)**2;
  for(let i=0;i<n;i++){
    const t=i/n,b=(i+1)/n;
    const g=new T.BoxGeometry(2,2,2),p=g.attributes.position;
    for(let j=0;j<p.count;j++){
      const v=p.getZ(j)<0?t:b;
      p.setXYZ(j,...point(v,p.getX(j)*w,p.getY(j)>0?0:arch(v)));
    }
    g.computeVertexNormals();
    k.add(g,"stone",sand,0,0,0);
  }
  if(!k.detail)return;
  for(const d of sides){
    const line=(f:(t:number)=>number)=>Array.from({length:n+1},(_,i)=>point(i/n,w*d,f(i/n)));
    k.curve(line(arch),long?.43:.15,ivory,"stone",n);
    k.curve(line(()=>0),.21,ivory,"stone",n);
    if(long){
      k.curve(line(()=>-.8),.1,bronze,"stone",n);
      for(let i=0;i<=32;i++){
        const [x,y,z]=point(i/32,w*d,0);
        k.column(x,z,y,i%4?.8:1.5,.23,.14);
        if(i%4===0)k.lamp(x,y+1.96,z);
        if(k.near && i<32)k.curve([[x,y+.78,z],point((i+.5)/32,w*d,.02),point((i+1)/32,w*d,-.8)],.088);
      }
    }
  }
}

// A continuous masonry face folds under each arch and returns at the back.
function retainingWall(k:Valley,left:number,z:number,bays:number){
  const n=k.near?10:6;
  for(let i=0;i<=bays;i++){
    const x=left+i*8;
    k.box("stone",sand,x,-8.3,z-1.8,2,13,3.6);
    if(!k.detail)continue;
    k.box("stone",ivory,x,-6.1,z-1.8,2.6,.58,4.1);
    k.box("stone",sand,x,-12,z-1.8,3,6,4.8);
    if(i===bays)break;
    const vault=new T.PlaneGeometry(1,1,n,3);
    for(let j=0;j<=n;j++){
      const a=PI*j/n;
      for(let row=0;row<4;row++)vault.attributes.position.setXYZ(row*(n+1)+j,
        x+4-3*cos(a),row===0 || row===3?-1.6:-6.2+3.7*sin(a),row<2?z:z-3.6);
    }
    vault.computeVertexNormals();
    k.add(vault,"stone",sand,0,0,0);
  }
  k.box("stone",sand,left+4*bays,-7,z-4.5,8*bays,11,1.9);
}

function gardens(k:Valley){
  retainingWall(k,-16,25.8,4);
  k.box("stone",sand,0,-1,10,40,2,32);
  for(const d of sides){
    k.box("stone",sand,48*d,-1,11,32,2,26);
    span(k,d);
    retainingWall(k,d<0?-64:32,23.8,4);
    if(k.detail){
      k.box("stone",ivory,48*d,-.43,24,32,.26,.68);
      for(const x of [20,32])k.column(d*x,24,0,4,.34,.19,ivory);
      k.curve([[d*20,3,24],[d*21,4.7,24],[d*26,6,24],[d*31,4.7,24],[d*32,3,24]],.25);
    }
    for(const z of [7.65,12.35])k.arcade(galleryPosts.filter(p=>p.x*d>0 && p.z===z),0,5.6);
    // Lower arcade frames the spillway at the outside edge of the court.
    for(const sign of sides){
      const a=26*d+6*sign;
      k.column(a,24,-16,15.9,1.3,.85);
      if(k.detail)k.curve([[a,-7,24],[a-sign,-3,24],[26*d,-.9,24]],.61);
    }
    k.box("stone",ivory,26*d,-.43,24,12,.86,1.2);
    // Twin leaf-carved gate lanterns on stepped plinths.
    const x=d*4;
    k.box("stone",sand,x,.6,22,2.3,1.2,2.3);
    k.column(x,22,1.2,5,.86,.32,ivory);
    if(k.detail){
      for(const i of sides)k.curve([[x,1.2,22.84],[x+.71*i,3.2,22.42],[x,5.1,22.42],
        [x+.66*i,6.4,22],[x,7.65,22]],.13,bronze);
      k.lamp(x,6.58,22);
    }
  }
  for(const p of [pavilion,council]){
    k.add(new T.CylinderGeometry(p.r,p.r-.6,2,k.detail?48:12),"stone",ivory,p.x,-.99,p.z);
    if(k.detail)for(const r of [p.r-.5,p.r-1,3]){
      k.add(new T.TorusGeometry(r,.048,4,k.near?56:28),"stone",bronze,p.x,.01,p.z,0,PI/2);
    }
  }
  k.arcade(councilArch,0,5.6);
  const {x,z}=council;
  k.add(new T.CylinderGeometry(.87,.66,.76,16),"stone",sand,x,.39,z);
  if(k.detail){
    k.add(new T.CylinderGeometry(1,1,.14,24),"stone",ivory,x,.84,z);
    for(const p of chairs){
      k.add(new T.BoxGeometry(1.05,.22,.94),"stone",ivory,p.x,.52,p.z,0,0,p.a);
      k.column(p.x,p.z,0,.44,.38,.26,oak);
      const at=(u:number,y:number,v:number):XYZ=>[p.x+u*cos(p.a)+v*sin(p.a),y,p.z+v*cos(p.a)-u*sin(p.a)];
      k.add(new T.BoxGeometry(.66,1.44,.16),"wood",oak,...at(0,1.05,.45),0,.13,p.a);
      if(k.near)for(const d of sides){
        k.curve([at(.46*d,.18,.39),at(.26*d,1,.34),at(.53*d,1.78,.55),at(0,1.9,.6)],.076,bronze);
        k.curve([at(.44*d,.51,-.32),at(.46*d,.86,-.16),at(.38*d,.94,.43)],.06);
      }
    }
  }
  const p=pavilion;
  k.arcade(pavilionArch,0,6,i=>i%2===0);
  // The upper walk looks down into the open rotunda.
  const {inner,outer,y}=gallery;
  const segments=k.near?36:12;
  k.column(p.x,p.z,y-.85,.85,outer,outer,sand,segments);
  k.column(p.x,p.z,y-.85,.85,inner,inner,ivory,segments);
  for(const h of [y-.85,y])k.add(new T.RingGeometry(inner,outer,segments),"stone",ivory,p.x,h,p.z,0,-PI/2);
  k.arcade(circle(p.x,p.z,8.2,k.near?24:12),6.8,4,i=>i===(k.near?24:12));
  k.column(p.x,p.z,10.75,.44,8.1,8.45,ivory,segments);
  if(k.near){
    for(const [r,h] of [[inner,y],[outer,y],[outer,y-.85],[8.3,11]]){
      k.add(new T.TorusGeometry(r,.13,5,40),"stone",bronze,p.x,h,p.z,0,PI/2);
    }
  }
  for(let i=0;i<(k.detail?12:6);i++){
    const a=i*tau/(k.detail?12:6);
    const at=(r:number,y:number,b=0):XYZ=>[p.x+r*sin(a+b),y,p.z+r*cos(a+b)];
    k.curve([at(8.5,11),at(6.3,14.3),at(3.4,15.7),at(0,16.2)],.21);
    if(k.detail)for(const d of sides)k.curve([at(8.4,11),at(6.8,13.6,.23*d),at(4.1,15.5),at(2,16,.26*d)],.12,bronze);
  }
  k.column(p.x,p.z,16,2,.46,.02,bronze);
  // Projecting drum seated in the cliff.
  k.column(p.x,p.z,-28,27,10,9,sand,18);
  if(k.detail)for(const pt of circle(-48,25,9,6,-PI/2,PI)){
    k.column(pt.x,pt.z,-16,14,1.8,.87,sand,6);
    k.column(pt.x,pt.z,-3,1.2,.92,1.5,ivory,6);
  }
}

function sprayPool(k:Valley,x:number,y:number,z:number,r:number,river=false){
  if(river){
    // Local tangent planes fitted to the two sloping Bruinen triangles.
    const pool=new T.PlaneGeometry(2*r,1.6*r);
    pool.rotateX(-PI/2);
    const {position,uv}=pool.attributes;
    for(let i=0;i<position.count;i++){
      position.setY(i,.12-.105*position.getX(i)+(x<0?.011:.004)*position.getZ(i));
      uv.setX(i,uv.getX(i)+2);
    }
    pool.computeVertexNormals();
    k.add(pool,"turf",0xffffff,x,y,z);
  }
  if(!k.detail && !river)return;
  for(let j=0;j<(k.near?8:k.detail?4:2);j++){
    const a=j*2.4+x,w=r*(1.23+rand(j+x));
    k.add(new T.PlaneGeometry(w,w*.88),"turf",0xffffff,
      x+sin(a)*r*.52,y+r*(.19+.39*rand(j+z)),z+cos(a)*r*.34-(river?3:0),0,0,j*2.4);
  }
}

// Each section gives centre X, height, Z and half-width. The outer rock
// skirt follows each bend and sinks below the water before the final row.
type Section=[number,number,number,number];
function ribbon(k:Valley,path:Section[],pools:number[],n:number){
  const last=path.length-1;
  const g=new T.PlaneGeometry(1,1,n,last);
  const {position:p,uv}=g.attributes;
  const trough=new T.PlaneGeometry(1,1,6,last);
  const bed=trough.attributes.position;
  let length=0;
  path.forEach(([x,y,z,r],i)=>{
    if(i){
      const [a,b,c]=path[i-1];
      length+=Math.hypot(x-a,y-b,z-c);
    }
    for(let j=0;j<=n;j++){
      const u=j/n,index=i*(n+1)+j;
      const ripple=.21*cos(u*31+i)+.13*sin(u*74);
      p.setXYZ(index,x+(2*u-1)*r,y+ripple*.39,z+ripple);
      uv.setXY(index,u,length);
    }
    const skirt=z>55?7:2;
    const offsets=[-r-skirt,-r-.8,-r*.84,0,r*.84,r+.8,r+skirt];
    for(let j=0;j<7;j++){
      const lip=z>55?.47+.43*sin(i*5+j):.83;
      const lift=[z>55?-8:-15,lip,-.45,-1.4,-.45,lip,z>55?-8:-15][j];
      const sink=i===last?4:i===last-1?1.75:0;
      bed.setXYZ(i*7+j,x+offsets[j]+.23*sin(4*i+j),y+lift-sink,z-.46);
    }
    if(pools.includes(i))sprayPool(k,x,y,z,r*1.85);
  });
  trough.computeVertexNormals();
  k.add(trough,"moss",0x696653,0,0,0);
  g.computeVertexNormals();
  k.add(g,"cloth",0xffffff,0,0,0);
  const color=g.attributes.color;
  for(let i=0;i<path.length;i++){
    const next=path[Math.min(i+1,last)],prev=path[Math.max(i-1,0)];
    const fast=prev[1]-next[1]>.5*(next[2]-prev[2]);
    for(let j=0;j<=n;j++)color.setXYZ(i*(n+1)+j,
      pools.includes(i) || i===last-1?1:0,fast?1:0,i===last?1.12:i===last-1?.44:0);
  }
}

function falls(k:Valley,x:number){
  const bends=x<0?[[0,3.1],[-.7,4.8],[.5,3.2],[2,2.7],[4,5.2],[1,3.4],[0,5.1],[0,6]]:
    [[0,3.7],[.5,4.3],[-.5,3.6],[-2,3.1],[-4,4.6],[-3,2.7],[0,4.2],[0,5]];
  const path=cascade(x).map(([z,y],i):Section=>{
    const [dx,r]=bends[i-12]??[0,[4,8].includes(i)?4.55:
      i<8?(x<0?3.6:2.9)+.46*sin(i*2+x):3.78];
    return [x+dx,y,z,r];
  });
  ribbon(k,path,[4,8,13,16],k.near?16:k.detail?7:2);
  sprayPool(k,x,x<0?-34.04:-39.61,x<0?98:96,9,true);
}

function gorge(k:Valley,grid:HeightGrid){
  for(const x of streams)falls(k,x);
  const height=(x:number,z:number)=>{
    const w=rivendellWorld({x,z});
    return grid.elevation(w.x,w.z)-RIVENDELL_Y;
  };
  if(k.detail){
    // Seepage beneath three recessed vaults fans out over the talus.
    for(const [x,z,drift] of [[-36,23,1.5],[43,23,-3],[59,23,4]]){
      const end=42+drift;
      ribbon(k,[[x,-4,z,1.1],[x,-4.6,z+3,1.48],[x+drift*.44,-10,z+6,1.05],
        [x+drift,-10.8,end-5,1.7],[x+drift,height(x+drift,end)-.5,end,2.4]],[3],k.near?7:4);
    }
  }
  // Staggered toes below the piers and along the changing watercourse.
  if(k.detail)for(const [x,z] of [[-62,25],[-56,31],[-49,35],[-41,32],[-32,26],
    [-17,28],[16,27],[33,25],[39,26],[48,27],[55,25],[65,24],
    [-31,56],[-18,67],[-29,75],[32,58],[15,69],[29,77]]){
    for(let j=0;j<(k.near?4:2);j++){
      const u=x+rand(x+j)*3-1.5,v=z+4*j,r=4+rand(x+v)*2;
      const h=v<40?8-j:5;
      const rock=new T.IcosahedronGeometry(1).scale(r,h,r*.92);
      k.add(rock,"moss",j%2?0x656450:0x55583f,u,height(u,v)-j*.65,v,.23*sin(x),.17,x+j);
    }
  }
  // Flared outcrops hide the exposed channel edges at the riverbank.
  if(k.near)for(const x of streams)for(const side of sides)for(let j=0;j<12;j++){
    const seed=x+side*37+j*2.7;
    const z=61+2.42*j+3*rand(seed),r=2.1+rand(seed+9)*2.6;
    const u=x+side*(5.4+rand(seed+24)*3.2)-Math.sign(x)*3*sin((z-62)*.1);
    const rock=new T.IcosahedronGeometry(1,1);
    const p=rock.attributes.position;
    // Displace coincident face vertices together, preserving closed seams.
    for(let v=0;v<p.count;v++){
      const a=p.getX(v),b=p.getY(v),c=p.getZ(v);
      const scale=r*(1+.21*sin(seed+5*a+4*c+3*b));
      p.setXYZ(v,(a+.27*b)*scale,b*scale*(.58+rand(seed+8)),c*scale*1.23);
    }
    rock.computeVertexNormals();
    k.add(rock,"moss",j%3?0x68655a:0x4d563c,u,height(u,z)-.65,z,.22*sin(seed),.21,u);
  }
  for(let i=1;i<=310;i++){
    const x=rand(i)*192-96,z=rand(i+340)*225-157;
    const u=Math.abs(x);
    if(Math.abs(u-26)<7 || (u<68 && z> -54 && z<39) || (u<7 && z>20))continue;
    const y=height(x,z);
    if(k.near || k.detail && i%3===0){
      const r=2+rand(i+400)*4;
      const rock=new T.IcosahedronGeometry(r).scale(1,.9+rand(i+22),.84);
      k.add(rock,"moss",0x62604d,x,y-r*.2,z,rand(i),rand(i+45));
    }
    if(i%5===0 || !k.detail && i%4 || Math.abs(height(x,z-1)-height(x,z+1))>5)continue;
    tree(k,x,y,z,i);
  }
  if(k.detail){
    for(let j=0;j<(k.near?150:60);j++){
      const x=rand(j+78)*152-76;
      if(Math.abs(Math.abs(x)-26)<8)continue;
      const z=j%2?-58-rand(j+341)*72:28+rand(j+141)*19;
      if(z>0 && (Math.abs(x)<10 || z<35))continue;
      const r=2.2+3*rand(j+103);
      const rock=new T.IcosahedronGeometry(r).scale(1,1.4+rand(j)*1.9,1.13);
      k.add(rock,"moss",j%3?0x605f51:0x525743,x,height(x,z)-r,z,rand(j)*.29,.19,rand(j)*3);
    }
  }
  // Uneven fans on the rim, flanking spurs and near bank.
  for(const [cx,cz,count] of [[-97,-76,12],[109,-23,10],[-52,-164,8],
    [24,-170,11],[79,-127,9],[-121,31,9],[91,52,11],[-72,74,12],[50,67,7]]){
    for(let j=0;j<count;j++){
      if(!k.detail && j>0 || !k.near && j%2)continue;
      const i=1300+cx*4+j,a=i*2.4,r=6*Math.sqrt(j);
      const x=cx+r*sin(a),z=cz+r*.58*cos(a);
      if(Math.abs(height(x,z-1)-height(x,z+1))<5)tree(k,x,height(x,z),z,i);
    }
  }
  // Stagger small groves across the gorge walls and behind the side halls.
  if(k.detail)for(let i=0;i<(k.near?56:20);i++){
    const x=(i%2?1:-1)*(35+rand(i+72)*46);
    const z=i%3===0?-41-rand(i+205)*9:40+rand(i+304)*29;
    tree(k,x,height(x,z),z,i+550);
  }
  if(k.near){
    // Low shrubs trail down the exposed rock between the whitewater.
    for(let i=0;i<360;i++){
      const x=rand(i+434)*156-78,z=rand(i+707)*210-155;
      if(Math.abs(Math.abs(x)-26)<5 || z> -52 && z<38 || Math.abs(x)<9 && z>0)continue;
      const y=height(x,z);
      for(let j=0;j<3;j++)k.add(card("oak",3.1,2.8),"foliage",i%3?0x455027:0x996222,x,y+.37,z,.36*i,.32,j);
    }
  }
  if(k.detail)for(const d of sides)for(const [x,z] of [[36,-1],[60,0],[61,8],[59,20],[37,21],[17,17],[17,4],[35,-35],[17,-10]]){
    tree(k,d*x,0,z,x+z+d);
  }
}

function tree(k:Valley,x:number,y:number,z:number,i:number){
  const pine=rand(i+71)<.36,h=(pine?13:8)+rand(i+84)*7;
  const color=pine?0x234638:[0xd79b30,0xf3b944,0xb74820,0xc56b21,0x962f16][Math.abs(i)%5];
  if(!k.detail){
    k.add(new T.OctahedronGeometry(1).scale(4,h*.64,4),"produce",color,x,y+h*.43,z);
    return;
  }
  k.column(x,z,y-2,h*.93,.49,.12,0x493527,k.near?6:4,"moss");
  for(let j=0;j<(k.near?9:4);j++){
    const a=i+j*2.4,r=pine?0:2.65*rand(i+j+2);
    const u=x+sin(a)*r,v=z+cos(a)*r,b=y+h*(.47+j*(k.near?.065:.115));
    const w=pine?6.7*(1-j*(k.near?.086:.14)):6.2;
    if(k.near && !pine && j%4===0 && i<550 && z> -70 && Math.abs(x)<74)k.curve([[x,b-3,z],[(x+u)/2,b-1,z],[u,b,v]],.14,0x493527,"moss",3);
    for(const face of [a,a+PI/2])k.add(card("oak",w,pine?4.2:w*.86),"foliage",color,u,b,v,.24*sin(a),.48*cos(a),face);
  }
}

function finishLevel(k:Valley){
  const level=k.finish();
  for(const m of level.children){
    if(m instanceof T.Mesh && (m.material===torrent || m.material===mist)){
      m.castShadow=m.receiveShadow=false;
      m.renderOrder=m.material===mist?3:2;
    }
  }
  return level;
}

function selectLevel(root:T.Group,build:(lod:number)=>T.Group){
  let current=-2,level:T.Group|undefined;
  return (_dt:number,_seconds:number,x:number,z:number)=>{
    const distance=Math.hypot(x-root.position.x,z-root.position.z);
    const lod=stableRangeLod(distance,rivendellRanges,current,16);
    if(lod===current)return;
    current=lod;
    if(level)root.remove(level);
    root.visible=lod>=0;
    if(root.visible){
      level=build(lod);
      root.add(level);
    }
  };
}

// Independent terrain decoration stays in place after structural damage.
export function rivendellLandscape(grid:HeightGrid){
  const root=new T.Group(),levels:T.Group[]=[];
  root.position.set(RIVENDELL_X,RIVENDELL_Y,RIVENDELL_Z);
  root.rotation.y=RIVENDELL_YAW;
  const tick=selectLevel(root,lod=>{
    if(!levels[lod]){
      const k=new Valley(lod);
      gorge(k,grid);
      levels[lod]=finishLevel(k);
      levels[lod].traverse(m=>{
        if(!(m instanceof T.Mesh))return;
        m.raycast=()=>{};
      });
    }
    return levels[lod];
  });
  return {root,tick};
}

const cache=new Map<string,T.Group>();
export function rivendellModel(id:string){
  const root=new T.Group(),site=rivendellSite(id)!,supports=rivendellPosts(id);
  root.userData.rayRadius=site.radius;
  const shaft=new T.CylinderGeometry(.38,.5,1,8);
  const tint=new T.Color(ivory),rgb=new Float32Array(shaft.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
  shaft.setAttribute("color",new T.BufferAttribute(rgb,3));
  const posts=new T.InstancedMesh(shaft,limestone,supports.length);
  posts.castShadow=posts.receiveShadow=true;
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach(({x,y,z,width,height,depth},i)=>{
      if(!(mask & 1<<i))posts.setMatrixAt(posts.count++,new T.Matrix4().makeScale(width,height,depth).setPosition(x,y,z));
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  const tick=selectLevel(root,lod=>{
    const key=id+":"+lod;
    if(!cache.has(key)){
      const k=new Valley(lod);
      if(id==="rivendell-house")house(k);
      else if(id==="rivendell-gardens")gardens(k);
      else span(k);
      const level=finishLevel(k);
      level.position.set(-site.x,0,-site.z);
      cache.set(key,level);
    }
    return cache.get(key)!.clone();
  });
  return {root,tick};
}

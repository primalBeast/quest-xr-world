import * as T from "three";
import { island } from "../shared/heightmap.ts";
import { bridge, bridgeY, road, gate, tower, curtains, keeps, morgulDeck, morgulLamps, morgulLod, morgulPosts,
  morgulSites, paving, slabY, type Slab } from "../shared/minasMorgul.ts";
import { Faces } from "./osgiliathModels.ts";
import { tiers } from "./ereborMaterials.ts";
import { beacon, beamStrength, morgulStone, seconds, signal, vapour, schist } from "./minasMorgulMaterials.ts";

type Site=typeof morgulSites[number];
const V=T.Vector3,{cos,sin,PI,hypot,abs,max,min}=Math,turn=PI*2,sides=[-1,1];
const stone=0xa5b2a6,pale=0xc3cec0,ash=0x839389,base=0x626e69,iron=0x303b40,black=0x11191d,steel=0x48595e;
const noise=(i:number)=>.5+.5*sin(i*427.13+sin(i*19.23)*35);
const offset=(p:T.Vector3,x:number,y:number,z:number)=>new V(p.x+x,p.y+y,p.z+z);
type Ring=[y:number,r:number,depth?:number,dx?:number,dz?:number];

class Carving extends Faces{
  aura:number[]=[];
  foot=-100;
  power=0;
  constructor(readonly level:number,origin=new V()){super(origin);}
  override quad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,col:number,k=1){
    super.quad(a,b,c,d,col,k);
    for(const p of [a,b,c,d])this.aura.push(this.power || min(1,max(0,1-(p.y-this.foot)/22)));
  }
  override geometry(){
    const g=super.geometry();
    g.setAttribute("aura",new T.Float32BufferAttribute(this.aura,1));
    return g;
  }
  mesh(){return new T.Mesh(this.geometry(),morgulStone(this.level));}
  // Cross sections are radii in X and Z with optional off-axis centres.
  loft(x:number,z:number,rings:Ring[],color:number,n=8,phase=0){
    const point=(j:number,[y,r,d=r,u=0,v=0]:Ring)=>{
      const a=phase+turn*j/n;
      return new V(x+u+r*cos(a),y,z+v+d*sin(a));
    };
    for(let j=0;j<n;j++)for(let i=1;i<rings.length;i++){
      const a=rings[i-1],b=rings[i];
      this.quad(point(j,a),point(j+1,a),point(j+1,b),point(j,b),color,.87+.19*noise(j+x));
    }
  }
  bar(a:T.Vector3,b:T.Vector3,r:number,c:number,end=r,n=5){
    const axis=b.clone().sub(a).normalize();
    const u=new V().crossVectors(axis,abs(axis.y)>.95?new V(1,0,0):new V(0,1,0)).normalize();
    const v=new V().crossVectors(u,axis);
    const point=(p:T.Vector3,j:number,w:number)=>p.clone().addScaledVector(u,w*cos(j*turn/n)).addScaledVector(v,w*sin(j*turn/n));
    for(let i=0;i<n;i++)this.quad(point(a,i,r),point(a,i+1,r),point(b,i+1,end),point(b,i,end),c);
  }
  block(x:number,y:number,z:number,w:number,h:number,d:number,c:number,bevel=.07){
    const edge=min(w/4,h/3,d/4,bevel);
    const p=(i:number,t:number)=>{
      const b=t?edge:0;
      return new V(x+(i&1?1:-1)*(w/2-b),y+(t===2?h:t?h-edge:0),z+(i&2?1:-1)*(d/2-b));
    };
    for(const [a,b] of [[0,1],[1,3],[3,2],[2,0]]){
      this.quad(p(a,0),p(b,0),p(b,1),p(a,1),c);
      if(edge)this.quad(p(a,1),p(b,1),p(b,2),p(a,2),c,1.12);
    }
    this.quad(p(0,2),p(1,2),p(3,2),p(2,2),c);
  }
}

function instances(group:T.Group,k:Carving,points:number[][],material=morgulStone(k.level)){
  if(!points.length)return;
  const mesh=new T.InstancedMesh(k.geometry(),material,points.length);
  points.forEach(([x,y,z,a=0,w=1,h=w,d=w,f=1],i)=>{
    mesh.setMatrixAt(i,new T.Matrix4().makeRotationY(a).scale(new V(w,h,d)).setPosition(x,y,z));
    mesh.setColorAt(i,new T.Color().setScalar(f));
  });
  group.add(mesh);
  return mesh;
}

function pavement(k:Carving,s:Slab){
  k.power=s.id===road?.49:.39;
  const n=s.steps && k.level<2?s.steps:1;
  const h=s.id===tower?25:s.id===gate?18:s.id===bridge?1:6;
  for(let i=0;i<n;i++){
    const p=(a:number,b:number)=>{
      const x=s.x+(s.u-s.x)*(s.dx?(i+a)/n:a),z=s.z+(s.v-s.z)*(s.dz?(i+b)/n:b);
      const y=n===1?slabY(s,x,z):s.y+(s.dx+s.dz)*i/n;
      return new V(x,y,z);
    };
    const corners=[p(0,0),p(1,0),p(1,1),p(0,1)];
    k.quad(corners[0],corners[1],corners[2],corners[3],s.id===bridge?pale:stone,.84+.15*noise(i));
    corners.forEach((a,j)=>{
      const b=corners[(j+1)%4];
      k.quad(a,b,offset(b,0,-h,0),offset(a,0,-h,0),base);
      if(n>1 && !k.level && (s.dx?j===3:j===2))k.bar(a,b,.045,pale,.045,4);
    });
  }
  k.power=0;
  if(k.level>=2 || s.id!==road)return;
  for(const a of sides){
    const along=s.u-s.x>10;
    if(!along && !s.dz)continue;
    const p=(t:number)=>{
      const x=along?s.x+t*(s.u-s.x):s.x+4+a*3.8,z=along?s.z+4+a*3.8:s.z+t*(s.v-s.z);
      return new V(x,slabY(s,x,z)+.09,z);
    };
    k.bar(p(0),p(1),.22,ash,.22,6);
    if(!k.level)for(let i=0;i<15;i++){
      const v=p((i+.5)/15);
      k.block(v.x,v.y-.2,v.z,.44,.41,.44,base);
    }
  }
}

// A flared spur at the salient sweeps down to the next curtain.
// Ribbed blind lancets and a dark comb break the silhouette.
function curtain(k:Carving,[id,x,z,u,v,y,h]:typeof curtains[number]){
  k.foot=y;
  const len=hypot(u-x,v-z),dx=(u-x)/len,dz=(v-z)/len;
  const n=k.level===2?3:Math.ceil(len/(k.level?2.4:1.42));
  const top=(t:number)=>y+h-5+7*(1-t)**3+2*(1-t);
  const p=(t:number,b:number,j:number)=>new V(x+t*(u-x)-b*dz,j,z+t*(v-z)+b*dx);
  for(let i=0;i<n;i++){
    const a=i/n,b=(i+1)/n,A=top(a),B=top(b);
    for(const s of sides){
      k.quad(p(a,s*1.2,y-18),p(b,s*1.2,y-18),p(b,s,B),p(a,s,A),stone,.82+.24*noise(i+z));
      if(k.level===2)continue;
      k.quad(p(a,s*1.15,A-.85),p(b,s*1.15,B-.85),p(b,s*1.33,B+.15),p(a,s*1.33,A+.15),iron);
      const m=(a+b)/2,H=top(m);
      k.quad(p(a+.11/n,s*1.07,A-4),p(b-.11/n,s*1.07,B-4),p(m,s*1.08,H-1),p(m,s*1.08,H-1),black);
      k.bar(p(a,s*1.17,y-7),p(a,s*1.12,A-.5),.38,ash,.21,5);
      if(!k.level){
        for(const t of [a,b])k.bar(p(t,s*1.13,top(t)-3.7),p(m,s*1.14,H-1),.16,pale,.08,4);
        k.bar(p(a,s*1.13,A),p(a-.014,s*1.2,A+.6+noise(i)),.15,iron,0);
      }
    }
    k.quad(p(a,-1.33,A),p(b,-1.33,B),p(b,1.33,B),p(a,1.33,A),base);
  }
  const tip=top(0),reach=id===gate && (x===2935 || x===2939)?7:4;
  k.loft(x,z,[[y-18,1.9],[tip-6,1.36],[tip+1,1.1,1.1,-dx,-dz],
    [tip+reach,0,0,-dx*2,-dz*2]],steel,6);
  k.loft(u,v,[[y-18,1.38],[top(1),1.1],[top(1)+2,0]],ash,6);
  k.foot=-100;
}

function keep(k:Carving,[,x,z,y,r,h]:typeof keeps[number]){
  const n=k.level===2?6:10,H=y+h;
  k.foot=y;
  k.loft(x,z,[[y-18,r*1.1],[H-1,r*.84],[H,r],[H,0]],stone,n);
  if(k.level<2)for(let i=0;i<n;i++){
    const a=i*turn/n,b=(i+1)*turn/n;
    const p=(a:number,d:number,t:number)=>new V(x+r*d*cos(a),H+t,z+r*d*sin(a));
    k.bar(p(a,1,-h),p(a,.89,-.3),.33,ash,.16);
    k.bar(p(a,1,-.4),p(a,1.04,i%3?1:3),.21,iron,0);
    for(const t of k.level?[-3]:[-3,-8,-14]){
      const d=.88-t*.004;
      k.quad(p(a+.2,d,t-2),p(b-.2,d,t-2),p(b-.2,d,t),p(a+.2,d,t),black);
      k.quad(p(a+.2,d,t),p(b-.2,d,t),p((a+b)/2,d-.025,t+.67),p((a+b)/2,d-.025,t+.67),iron);
    }
  }
  k.foot=-100;
}

function gatehouse(k:Carving,group:T.Group){
  k.foot=170;
  for(const s of sides){
    k.block(2941,162,3386+7.6*s,6,29,5.2,ash);
    const p=(x:number,w:number,y:number)=>new V(x,y,3386+w*s);
    const n=k.level?4:10;
    for(let i=0;i<n;i++){
      const arc=(i:number,x:number)=>p(x,5*cos(i*PI/(2*n)),181+6*i/n);
      const a=arc(i,2938),b=arc(i+1,2938);
      k.quad(a,b,arc(i+1,2944),arc(i,2944),iron);
      for(const x of [2938,2944]){
        const c=arc(i,x),d=arc(i+1,x);
        k.quad(c,d,p(x,abs(d.z-3386),192),p(x,abs(c.z-3386),192),steel);
      }
      if(k.level<2){
        k.bar(a,b,.46,iron);
        k.bar(offset(a,-.36,0,0),p(2936.7,5.7-i*4/n,191+4*i/n),.27,steel,.13);
        k.bar(a,offset(a,-.3,-.72,0),.17,iron,0);
      }
    }
    k.bar(p(2938,5,190),p(2938,0,199),2.5,iron,.15,8);
    if(k.level===2)continue;
    // Relief mask over the recessed doorway.
    for(let i=0;i<7;i++){
      k.bar(p(2937,1+i*.52,188),p(2937,1+i*.52,198-i*.91),.41,iron,.05,6);
      k.bar(p(2936.4,0,188+i*.84),p(2936.4,7.5,193+i*.24),.32,steel,.05);
    }
    for(let i=0;i<5;i++)k.bar(p(2937.9,5+i,169),p(2937.9,5+i,193+2*sin(i)),.53,stone,.23,8);
    const leaf=new Carving(k.level);
    leaf.block(0,0,s*2.5,.56,11.5,5,iron);
    for(let j=0;j<9;j++){
      leaf.bar(new V(-.29,0,s*(j+.5)*.55),new V(-.29,11.5,s*(j+.5)*.55),.13,steel);
      leaf.bar(new V(-.34,1+j,s*.1),new V(-.34,3+j,s*4.95),.14,black);
    }
    const panel=leaf.mesh();
    panel.position.set(0,0,-s*5);panel.userData.hinge=s;
    group.add(panel);
  }
  k.loft(2937,3386,[[186,.4],[192,2],[200,.4],[204,0]],iron,6);
  k.foot=-100;
}

function spire(k:Carving,group:T.Group){
  const n=k.level===2?12:24;
  k.foot=190;
  const p=(i:number,r:number,y:number)=>new V(2990+r*cos(turn*i/n),y,3380+r*sin(turn*i/n));
  for(let i=0;i<n;i++){
    const gap=abs(i+.5-n/2)<n/24+.2;
    const bottom=gap?200:185;
    k.quad(p(i,10.45,bottom),p(i+1,10.45,bottom),p(i+1,6,251),p(i,6,251),pale);
    k.quad(p(i,8,bottom),p(i+1,8,bottom),p(i+1,6,215),p(i,6,215),ash);
    if(gap)k.quad(p(i,8,200),p(i+1,8,200),p(i+1,10.45,200),p(i,10.45,200),steel);
    if(k.level===2)continue;
    if(!(i%2) && i!==12){
      k.bar(p(i,12.5,189),p(i,8,227),1.25,ash,.16,6);
      k.bar(p(i,13.4,189),p(i,9.2,217),.53,steel,.09);
    }
    for(const y of k.level?[239]:[211,230,241]){
      const r=6+(251-y)*.087;
      const a=p(i+.32,r,y),b=p(i+.68,r,y),c=p(i+.68,r-.41,y+5),d=p(i+.32,r-.41,y+5);
      k.quad(a,b,c,d,black);
      k.quad(d,c,p(i+.5,r-.5,y+6.2),p(i+.5,r-.5,y+6.2),iron);
      if(!k.level)k.bar(p(i,r,y-2),p(i,r-.6,y+7),.17,ash,.1);
    }
  }
  k.loft(2990,3380,[[215,6.2],[215,0]],steel,n);
  k.loft(2990,3380,[[248,6],[251,8],[252,8],[252,0]],iron,n);
  k.foot=-100;
  const head=new Carving(k.level);
  head.loft(0,0,[[62,7],[63,7.6],[63,4.6],[71,4],[73,6],[74,6],[76,0]],black,n);
  for(let i=0;i<n;i++){
    const a=i*turn/n;
    const v=(r:number,h:number)=>new V(r*cos(a),h,r*sin(a));
    head.bar(v(6.6,62),v(5.6,74),.57,steel,.24);
    head.bar(v(5.6,73),v(6.4,76+(i%3?1:4)+2*sin(a)),.4,iron,0);
    head.bar(v(6.9,63),v(6.5,59),.42,iron,0);
    head.power=1.28;
    head.bar(v(4.62,63),v(4.1,71),.33,pale,.18);
    head.power=0;
  }
  const crown=head.mesh();crown.name="Turning crown";group.add(crown);
  const beam=beacon();beam.name="Signal";group.add(beam);
}

// Projecting shoulder plates, split mantle, folded wings and curling horns.
function watcher(k:Carving,x:number){
  const z=3411;
  k.block(x,145.9,z,2.6,1.35,2.8,ash,.16);
  k.block(x,147.18,z,2.48,.26,2.7,base);
  k.loft(x,z,[[147.4,1,.92],[148.3,.86,.8],[149,.65,.65,0,-.3],[150.3,.91,.56,0,-.31],
    [150.7,.73,.57],[151,.48,.54,0,.15],[151.5,.08,.22,0,-.2]],iron,10);
  for(const s of sides){
    const p=(u:number,h:number,v:number)=>new V(x+s*u,147.4+h,z+v);
    k.loft(x+s*.8,z,[[147.4,.3,1],[149,.32,.74,0,-.39],[151,.2,.49,.22*s,-.78],
      [152.5,0,0,.42*s,-.51]],steel,6);
    k.bar(p(.68,3.45,0),p(.53,2,.82),.42,steel,.24,8);
    k.bar(p(.53,2,.7),p(.49,.24,1),.4,iron,.3,8);
    k.bar(p(.29,3.5,.3),p(.89,3.85,.24),.22,steel,.12);
    k.bar(p(.89,3.85,.24),p(1.28,3.74,.26),.12,steel,0);
    k.bar(p(.34,3.7,.12),p(.61,4.65,-.45),.24,steel,0);
    k.bar(p(.06,3.42,.56),p(.43,3.57,.45),.1,ash,.018);
    if(k.level)continue;
    for(let j=0;j<4;j++){
      k.bar(p(.31+j*.14,2.14,.94),p(.32+j*.14,1.8,1.18),.103,base,.045);
      k.bar(p(.23+j*.16,.36,1),p(.26+j*.16,.05,1.34),.13,steel,.025);
      k.bar(p(.77,j*.75+.28,.28-j*.16),p(1.2,j*.98+1.3,-1.25),.15,iron,.01);
    }
  }
  k.bar(new V(x,150.94,z+.49),new V(x,150.24,z+.96),.2,steel,.02);
}

function whiteBridge(k:Carving){
  const start=k.positions.length;
  if(!k.level){
    // A flush dark joint needs only a face. Follow the grade below.
    const joint=(x:number,z:number,w:number,d:number)=>{
      const p=(u:number,v:number)=>new V(x+w*u,146.006,z+d*v);
      k.quad(p(-.5,-.5),p(.5,-.5),p(.5,.5),p(-.5,.5),base);
    };
    for(let j=0;j<36;j++){
      const z=3409.5+1.42*j;
      joint(2900,z,6.84,.035);
      for(let i=-2;i<=2;i++){
        joint(2900+i*1.27+.28*sin(j*23),z+.71,.028,1.41);
      }
    }
  }
  // Abutment aprons and stone inlay at the inside edge of each parapet.
  k.block(2900,137,3410,10,8,2,base);
  k.block(2900,137,3460,10,8,2,base);
  for(const s of sides){
    for(const [z,d] of [[3425.5,33],[3451.5,19]]){
      k.block(2900+3.65*s,145.94,z,.18,.068,d,base,.01);
      k.block(2900+3.42*s,145.94,z,.055,.069,d,steel,.01);
    }
  }
  for(const [a,b] of [[3409,3420],[3420,3450],[3450,3461]]){
    const n=k.level?8:20;
    const p=(i:number,s:number,r=1)=>new V(2900+5*s,137+7*r*sin(PI*i/n),(a+b-(b-a)*cos(PI*i/n))*.5);
    for(let i=0;i<n;i++){
      k.quad(p(i,-1),p(i,1),p(i+1,1),p(i+1,-1),base);
      for(const s of sides){
        const c=p(i,s),d=p(i+1,s);
        k.quad(c,d,new V(d.x,145,d.z),new V(c.x,145,c.z),stone);
        if(!k.level)k.quad(p(i,s*1.02),p(i+1,s*1.02),p(i+1,s*1.02,1.11),p(i,s*1.02,1.11),pale,.7+.31*noise(i));
      }
    }
  }
  for(const s of sides){
    const x=2900+s*4.6;
    const n=k.level?4:34;
    for(let j=0;j<n;j++){
      const z=3409+52*(j+.5)/n;
      k.block(x,145.94,z,.78,.85,52/n,ash,.045);
      k.block(x,146.76,z,.9,.2,52/n,pale,.055);
      if(!k.level && j%3===0)k.block(x,145,z,.95,2.13,.87,base);
    }
    if(k.level<2)watcher(k,2900+s*4);
  }
  for(let i=start;i<k.positions.length;i+=3)
    k.positions[i+1]+=bridgeY(k.positions[i+2]+k.origin.z)-146;
}

function soldiers(k:Carving,group:T.Group,id:string){
  const unit=new Carving(k.level);
  unit.loft(0,0,[[.43,.32,.24],[.86,.19,.16],[1.25,.34,.23,0,.07],[1.41,.23,.17,0,.12]],iron,7);
  unit.loft(0,.16,[[1.31,.17],[1.61,.2],[1.73,.12],[1.78,0]],steel,7);
  unit.block(0,1.43,.32,.29,.081,.04,black,.01);
  if(!k.level){
    unit.loft(0,0,[[.78,.25,.2],[.87,.24,.2]],base,7);
    unit.loft(0,.16,[[1.51,.206],[1.56,.211]],ash,7);
    unit.bar(new V(0,1.75,.21),new V(0,1.35,.39),.052,base,.025);
    unit.bar(new V(0,1.68,.09),new V(0,1.99,-.14),.1,iron,0);
    for(const s of sides){
      unit.loft(s*.19,s*.19,[[.01,.106,.19,0,.05],[.15,.12,.16],[.34,.102,.11,0,-.09*s]],iron,6);
      unit.bar(new V(.38*s,1,.18),new V(.4*s,1.04,.35),.104,steel,.086);
      unit.bar(new V(.29*s,1.27,.26),new V(0,1.02,.255),.05,base,.024);
      unit.bar(new V(.22*s,1.48,.25),new V(.16*s,1.23,.31),.06,steel,.013);
    }
  }
  for(const s of sides){
    unit.bar(new V(s*.14,.68,0),new V(s*.19,0,s*.21),.132,black,.09);
    unit.bar(new V(s*.28,1.26,.04),new V(s*.37,.91,.22),.145,steel,.07);
    if(!k.level)unit.bar(new V(s*.26,1.26,0),new V(s*.51,1.48,-.09),.19,iron,.01);
  }
  unit.bar(new V(.4,.02,.19),new V(.5,2.46,.22),.034,base);
  unit.bar(new V(.5,2.46,.22),new V(.515,2.84,.22),.09,steel,0);
  unit.loft(-.31,.32,[[.38,.03,.02],[.96,.32,.06],[1.25,.26,.05],[1.37,0]],black,6);
  unit.bar(new V(-.31,.82,.39),new V(-.31,1.32,.41),.045,steel,.01);
  if(!k.level){
    unit.bar(new V(-.31,.88,.32),new V(-.31,.88,.48),.145,steel,.027,7);
    for(const s of sides)unit.bar(new V(-.31,.39,.34),new V(-.31+s*.29,.96,.34),.035,base);
  }
  const positions:number[][]=[];
  function rank(x:number,z:number,yaw:number){
    const j=positions.length,y=morgulDeck(id,x,z)!;
    const w=.88+.23*noise(j);
    positions.push([x-k.origin.x,y-k.origin.y,z-k.origin.z,yaw+.12*sin(j),w,w,w,.67+noise(3*j)]);
    if(j%7===2){
      const t=sin(yaw),u=cos(yaw);
      const p=(a:number,b:number)=>new V(x+.46*u-a*t,y+b,z-.46*t-a*u);
      k.bar(p(0,0),p(0,3.65),.052,base);
      for(let i=0;i<9;i++){
        const a=i/7,b=(i+1)/7;
        k.quad(p(a,3.6-a*.18),p(b,3.6-b*.18),p(b,2.4+.43*noise(i)),p(a,2.4+.43*noise(i-1)),black);
      }
    }
  }
  if(id===road){
    for(let i=0;i<16;i++)rank(2930-i*3.6,3387.85+.43*sin(i),-PI/2);
    for(let i=0;i<4;i++)rank(2871.7,3392+i*3,0);
    for(let i=0;i<7;i++)rank(2876+i*3.5,3402.25,PI/2);
  }else{
    for(let i=0;i<10;i++)rank(2901.95+.32*sin(i),3415+i*2.7,0);
    // Mounted captain at the head of the column.
    const x=2902,z=3442;
    const p=(a:number,b:number,c:number)=>new V(x+a,146+b,z+c);
    k.loft(x,z,[[146.95,.26,.79],[147.29,.45,1.12],[147.66,.33,1],[147.76,0]],black,10);
    k.bar(p(0,1.4,.58),p(0,2.21,1.04),.44,iron,.19,8);
    k.bar(p(0,2.17,1),p(0,1.84,1.67),.26,steel,.135,7);
    if(!k.level){
      for(const s of sides){
        k.bar(p(.1*s,2.19,1.27),p(.18*s,1.82,1.67),.049,ash,.028);
        k.bar(p(.19*s,2.16,1.06),p(.24*s,1.47,.65),.075,base,.028);
        k.bar(p(.24*s,1.88,1.5),p(.26*s,2,.62),.022,base);
        k.bar(p(.35*s,2.33,0),p(.55*s,2.58,-.2),.19,steel,.02);
        k.bar(p(.06*s,2.83,.18),p(.18*s,2.87,.14),.036,ash);
        for(let i=0;i<6;i++){
          k.bar(p(.38*s,1.64,.6-.26*i),p(.46*s,.84+noise(i)*.3,.54-.26*i),.18,iron,.025);
        }
      }
    }
    k.bar(p(0,1.52,-.91),p(0,.45,-1.43),.17,black,.05);
    for(const s of sides){
      for(const t of sides){
        const knee=p(.26*s,.62,.79*t+.16*s*t);
        k.bar(p(.24*s,1.36,t*.75),knee,.2,iron,.098);
        k.bar(knee,p(.25*s,0,t*.8+.26*s),.094,black,.073);
      }
      k.bar(p(.16*s,2.28,.99),p(.17*s,2.57,.92),.08,black,0);
      k.bar(p(.29*s,2.36,0),p(.21*s,2,.63),.136,steel,.08);
    }
    k.loft(x,z,[[146.69,.55,.84,0,-.41],[147.85,.31,.34],[148.34,.44,.3],[148.51,.18,.21],[148.9,.21],[149,0]],black,9);
    for(let i=0;i<9;i++){
      const a=i*turn/9;
      k.bar(p(.21*cos(a),2.7,.2*sin(a)),p(.27*cos(a),3.15+.26*noise(i),.24*sin(a)),.073,steel,0);
    }
  }
  const mesh=instances(group,unit,positions)!;
  // Travel at walking pace along the outside lane. Recycle each file
  // within its own assembly so a broken bridge never carries marchers.
  const matrix=new T.Matrix4(),scale=new V();
  const path=id===road?[[2932,3388],[2872,3388],[2872,3402],[2902,3402],[2902,3409]]:[[2902,3409],[2902,3440]];
  const legs=path.slice(1).map(([x,z],i)=>{
    const [a,b]=path[i],length=hypot(x-a,z-b);
    return {a,b,length,dx:(x-a)/length,dz:(z-b)/length,yaw:Math.atan2(x-a,z-b)};
  });
  const length=legs.reduce((sum,l)=>sum+l.length,0);
  mesh.userData.march=(time:number)=>{
    for(let i=0;i<mesh.count;i++){
      let d=(i*length/mesh.count+time*.91)%length;
      for(const leg of legs){
        if(d>leg.length){d-=leg.length;continue;}
        const {a,b,dx,dz,yaw}=leg;
        const drift=.29*sin(i*2.3),x=a+d*dx+drift*dz,z=b+d*dz-drift*dx;
        const h=morgulDeck(id,x,z)!;
        mesh.setMatrixAt(i,matrix.makeRotationY(yaw).scale(scale.setScalar(positions[i][4]))
          .setPosition(x-k.origin.x,h-k.origin.y,z-k.origin.z));
        break;
      }
    }
    mesh.instanceMatrix.needsUpdate=true;
    mesh.boundingSphere=null;
  };
  const mat=mesh.material,compile=mat.onBeforeCompile;
  mat.customProgramCacheKey=()=>"morgul-march";
  mat.onBeforeCompile=(shader,r)=>{
    compile(shader,r);
    shader.uniforms.seconds=seconds;
    shader.vertexShader="uniform float seconds;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float beat=seconds*4.2+instanceMatrix[3].x+instanceMatrix[3].z*.75;
      transformed.z+=sign(position.x)*.24*sin(beat)*(1.-smoothstep(.05,.59,position.y));
      transformed.y+=.046*abs(sin(beat));
    `);
  };
}

function banks(k:Carving,group:T.Group){
  const grid=island?.grid;
  if(!grid)return;
  const flower=new Carving(k.level);
  flower.bar(new V(0,-.18,0),new V(.04,.75,0),.019,0x626d4b,.009,3);
  for(let i=0;i<4;i++){
    const a=2.4*i,b=new V(.075*cos(a),.42+i*.078,.075*sin(a));
    flower.bar(new V(.02,b.y-.05,0),b,.009,ash,.006,3);
    flower.power=.42;
    for(let j=0;j<6;j++){
      const t=turn*j/6,p=offset(b,.072*cos(t),.042+.03*sin(a+t),.072*sin(t));
      flower.quad(b,offset(p,-.021*sin(t),-.012,.021*cos(t)),p,offset(p,.021*sin(t),-.012,-.021*cos(t)),0xe4e7ce);
    }
    flower.power=0;
  }
  const plants:number[][]=[];
  for(let i=0;i<(k.level?12:43);i++){
    const north=i%2===0,x=2868+noise(i+8)*53,z=north?3411+noise(i+3)*5:3459+noise(i)*16;
    if(abs(x-2900)<7 || !north && abs((x-2885)*.6+z-3470)<5)continue;
    for(let j=0;j<9;j++){
      const a=x+1.65*sin(i+j*9),b=z+noise(i*9+j)*3;
      plants.push([a-2900,grid.elevation(a,b)-137.4,b-3435,i+j,.56+.65*noise(j+i)]);
    }
    if(i%5)continue;
    const p=new V(x,grid.elevation(x,z)-.5,z);
    let trunk=p;
    for(let j=0;j<5;j++){
      const fork=offset(trunk,.42*sin(j+i),1.07,.35*cos(j));
      k.bar(trunk,fork,.36-.062*j,iron,.29-.059*j);
      const branch=offset(fork,1.35*cos(j),.51,1.19*sin(j));
      k.bar(fork,branch,.12,iron,.044);
      k.bar(branch,offset(branch,.35,.91,.12),.055,base,0);
      k.bar(branch,offset(branch,.76,.38,-.47),.04,iron,0);
      k.bar(p,offset(p,1.8*cos(j*3),.3,1.7*sin(j*3)),.29,iron,.05);
      trunk=fork;
    }
  }
  // Leave the diagonal gravel track clear between the asphodels.
  const scree:number[][]=[];
  for(let j=0;j<(k.level?14:44);j++){
    const t=noise(j+38),a=2885+15*t,b=3470-9*t;
    const d=(j%2?-1:1)*(2.9+1.44*noise(j));
    const x=a+.515*d,z=b+.857*d;
    if(x>2894 && z<3461)continue;
    const y=grid.elevation(x,z)-137.4;
    plants.push([x-2900,y,z-3435,j,.63+.41*noise(j+5)]);
    const size=.17+.45*noise(j+22);
    scree.push([x-2900+.42,grid.elevation(x+.42,z)-137.52,z-3435,j,size,size*.74,size*1.35]);
  }
  instances(group,flower,plants);
  // Fractured rock aprons either side of the water upstream of the arch.
  for(let i=0;i<(k.level?24:76);i++){
    const x=2910+65*noise(i+18),bank=3410+.47*abs(x-2962);
    const z=bank+(i%2?-1:1)*(9+noise(i+73)*10);
    const y=grid.elevation(x,z);
    const size=1+3.2*noise(i*3);
    scree.push([x-2900,y-137.4-.25*size,z-3435,i,size*1.43,size,size,.61+.62*noise(i)]);
  }
  const rock=new Carving(k.level);
  rock.loft(0,0,[[-.9,.65],[0,1,.88],[.57,.71,.67,.13],[.73,.38,.48,.22],[.77,0,0,.31]],0x454e52,7);
  // Warp shared edge vertices together so small boulders have broken shoulders.
  const p=rock.positions;
  for(let i=0;i<p.length;i+=3){
    const x=p[i],z=p[i+2];
    p[i]+=.16*sin(6*z+2*x);
    p[i+1]+=.12*sin(5*x+4*z)-.17*z;
    p[i+2]+=.14*sin(6*x-z);
  }
  instances(group,rock,scree,schist());
}

// Irregular, tilted sedimentary beds. Hold each fissure across successive
// rings, adding smaller offsets to split the ledges along their strike.
function cliffs(k:Carving,id:string){
  const grid=island?.grid;
  if(!grid)return;
  const large=id===tower,n=k.level?7:11,m=k.level?5:9;
  for(let j=0;j<(large?68:27);j++){
    const spring=j>=59,south=j>=37,east=j<20;
    const x=spring?2990.9-(j-63)*2:!large?2860+noise(j)*79:south?2926+noise(j)*92:east?3034+noise(j)*27:2905+noise(j)*110;
    const z=spring?3423+(j-63)*4.5:!large?(j%2?3458+noise(j+4)*21:3414+noise(j+4)*3):
      south?3445+max(0,2956-x)*.48+noise(j+4)*31:east?3347+noise(j+6)*70:3313+noise(j+4)*20;
    if(!large && (abs(x-2900)<9 || z>3450 && abs((x-2885)*.6+z-3470)<6))continue;
    const y=spring?180:grid.elevation(x,z),r=spring?(j===63?3.1:6+noise(j)*2):large?10+noise(j+8)*11:.43+noise(j+4)*1.77;
    const h=spring?11+noise(j)*10:large?13+noise(j+2)*(south?21:33):r*.76;
    const point=(i:number,b:number)=>{
      const t=b/m,a=(i%n)*turn/n+j,seed=(i%n)+j*19;
      const cut=.59+.52*noise(seed)+.24*noise(seed+13*b);
      const ledge=1-.24*t-.42*t**4+.095*sin(1.92*b+j);
      const w=r*cut*ledge*(b===m?0:1);
      const dx=w*cos(a),dz=w*sin(a);
      const lift=b===m?0:.084*noise(seed+3*b)+.19*(noise(seed)-.5);
      return new V(x+dx+r*t*(east?.46:.18)+r*t*(noise(j+24)-.5),y+h*(t*1.79-1.05+lift)-.32*dx+.17*dz,
        z+dz+r*t*(south?.58:-.31));
    };
    for(let i=0;i<n;i++)for(let b=0;b<m;b++)
      k.quad(point(i,b),point(i+1,b),point(i+1,b+1),point(i,b+1),0x505960,.61+.45*noise(i+j)+.27*noise(b+j));
  }
}

function lighting(k:Carving,group:T.Group,id:string){
  const lamp=new Carving(k.level);
  lamp.loft(0,0,[[-.45,.36],[.12,.36],[.29,.23],[1.44,.14],[1.66,.39],[1.75,.36]],steel,8);
  lamp.power=1.95;
  lamp.loft(0,0,[[1.72,.21],[2,.25],[2.42,0]],pale,6);
  lamp.power=0;
  for(let i=0;i<4;i++){
    lamp.bar(new V(.34*cos(i*PI/2),1.64,.34*sin(i*PI/2)),new V(.22*cos(i*PI/2),2.48,.22*sin(i*PI/2)),.075,iron,0);
  }
  instances(group,lamp,morgulLamps(id).map(([x,y,z])=>[x-k.origin.x,y-k.origin.y,z-k.origin.z]));
}

function supports(group:T.Group,site:Site,level:number){
  const posts=morgulPosts(site.id);
  const g=new Carving(level);
  g.loft(0,0,[[-.5,.5],[-.39,.5],[-.34,.4],[.37,.37],[.43,.5],[.5,.5],[.5,0]],ash,level?6:10);
  const mesh=new T.InstancedMesh(g.geometry(),morgulStone(level),4);
  mesh.name="Morgul piers";group.add(mesh);
  return (mask:number)=>{
    mesh.count=0;
    posts.forEach((p,i)=>{
      if(!(mask&1<<i))mesh.setMatrixAt(mesh.count++,new T.Matrix4().makeScale(p.width,p.height,p.depth).setPosition(p.x,p.y,p.z));
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.boundingSphere=null;
  };
}

export function morgulModel(site:Site,root:T.Group){
  const {id,x,y,z}=site,updates:((mask:number)=>void)[]=[];
  const lights=morgulLamps(id).map(([u,h,v])=>({x:u-x,y:h+2-y,z:v-z,nx:0,nz:0,flame:true,green:true}));
  let broken=0;
  root.userData.syncPosts=(mask:number)=>{
    broken=mask;
    for(const update of updates)update(mask);
  };
  const select=tiers(root,morgulLod,level=>{
    const group=new T.Group(),k=new Carving(level,new V(x,y,z));
    if(level===3){
      if(id===tower)k.loft(x,z,[[185,13],[250,6],[255,9],[270,4],[270,0]],ash,7);
      if(id===gate || id===tower)k.block(x+10,y-12,z-6,42,37,44,ash,0);
      else for(const s of paving)if(s.id===id)pavement(k,s);
    }else{
      const sync=supports(group,site,level);
      sync(broken);updates.push(sync);
      for(const s of paving)if(s.id===id)pavement(k,s);
      for(const wall of curtains)if(wall[0]===id)curtain(k,wall);
      for(const house of keeps)if(house[0]===id)keep(k,house);
      if(id===gate)gatehouse(k,group);
      if(id===tower)spire(k,group);
      if(id===bridge)whiteBridge(k);
      if(level===2){
        k.power=1.72;
        for(const [u,h,v] of morgulLamps(id))k.loft(u,v,[[h+1,.1],[h+2,.4],[h+2.6,0]],pale,4);
        k.power=0;
      }
      if(level<2){
        if(id===bridge)group.add(vapour(Array.from({length:18},(_,i)=>{
          const u=(i-8)*5;
          // The channel climbs more steeply upstream of the bend.
          // Leave space for the feathered lower edge above the water.
          const rise=.41*u+.065*max(0,u-8);
          return [u,5.3+rise+noise(i),sin(i)*4-max(0,u-8)*.47,15,5];
        })));
        if(id===tower || id===gate)group.add(vapour(curtains.filter(w=>w[0]===id).map(([,a,b,u,v,h])=>
          [(a+u)*.5-x-3,h+6-y,(b+v)*.5-z+4,32,26])));
        lighting(k,group,id);
        if(id===bridge || id===road)soldiers(k,group,id);
        if(id===bridge)banks(k,group);
        if(id===bridge || id===tower){
          const rock=new Carving(level,k.origin);
          cliffs(rock,id);
          if(rock.positions.length)group.add(new T.Mesh(rock.geometry(),schist()));
        }
      }
    }
    group.add(k.mesh());
    return group;
  });
  return (_dt:number,time:number,u:number,v:number)=>{
    const level=select(hypot(u-root.position.x,v-root.position.z),time);
    root.userData.nightLights=level>=0 && level<3?lights:undefined;
    const t=time%78;
    seconds.value=time;
    signal.value=T.MathUtils.smoothstep(t,60,63)*(1-T.MathUtils.smoothstep(t,69,72));
    beamStrength.value=signal.value*T.MathUtils.smoothstep(t,62.5,63.3);
    for(const tier of root.children)for(const child of tier.children){
      child.userData.march?.(time);
      if(child.name==="Turning crown")child.rotation.y=1.222*sin(turn*time/78);
      if(child.name==="Signal")child.visible=beamStrength.value>0;
      if(child.userData.hinge)child.rotation.y=root.userData.gateOpen===false?0:child.userData.hinge*PI/2;
    }
  };
}

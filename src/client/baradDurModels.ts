import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
import { stableRangeLod } from "../shared/lod.ts";
import { baradDurApproach, baradDurBaseTiers, baradDurButtresses, baradDurCrown, baradDurEye,
  baradDurGate, baradDurHorns, baradDurLava, baradDurPosts, baradDurRanges, baradDurSite,
  baradDurSpikes, baradDurSpur, baradDurTowers, baradDurTowerTiers, baradDurWall, wallPanels,
  roadHeight, roadInnerZ } from "../shared/baradDur.ts";
import { basalt, crag, embers, eyeMaterial, fireTime, magma, skyline, steel } from "./baradDurMaterials.ts";
import { project } from "./shireMaterials.ts";
import { Kit, type Finish } from "./shireModels.ts";

const {PI:pi,sin,cos}=Math,tau=pi*2;
const coal=0x1d1d21,iron=0x24262b,trim=0x494950,black=0x060405,rock=0x242123;
const noise=(i:number)=>.5+.5*sin(i*92.73+sin(i*13.71)*47);
const sides=[-1,1];

class Citadel extends Kit {
  override material(k:Finish){
    if(k==="lantern")return embers;
    if(k==="produce")return skyline;
    return k==="slate"?steel:k==="moss"?crag:basalt;
  }
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    super.add(g,this.detail?k:"produce",c,x,y,z,rz,rx,ry);
  }
  drum(x:number,z:number,y:number,b:number,t:number,h:number,c=coal,k:Finish="stone",n=this.detail?36:12){
    this.add(new T.CylinderGeometry(t,b,h,n),k,c,x,y+h/2,z);
  }
  blade(x:number,z:number,y:number,r:number,h:number){
    const spike=new T.ConeGeometry(r,h,this.near?5:4,1,true);
    const p=spike.attributes.position;
    for(let j=0;j<p.count;j++)if(p.getY(j)>0)p.setXYZ(j,h*.092*sin(x+y),h/2,h*.084*cos(z-y));
    spike.computeVertexNormals();
    this.add(spike,"slate",iron,x,y+h/2,z);
    if(this.near && r>1.25)this.drum(x,z,y+.08,r*1.14,r,.39,trim,"slate",6);
  }
  // Tilt a radial member so that its two ends meet the two tier radii.
  rib(a:number,b:number,t:number,y:number,h:number,w:number,d:number,c=iron,k:Finish="slate",x=0,z=0){
    const r=(b+t)/2;
    this.add(new T.BoxGeometry(w,Math.hypot(h,t-b),d),k,c,x+r*sin(a),y+h/2,z+r*cos(a),0,Math.atan2(t-b,h),a);
  }
  slit(a:number,r:number,y:number,i:number,x=0,z=0){
    // Pointed lancet inlay with a projecting iron sill.
    const u=x+r*sin(a),v=z+r*cos(a);
    const face=new T.PlaneGeometry(.74,2.74,2,1);
    face.attributes.position.setY(1,1.95);
    this.add(face,"stone",black,u,y+1.37,v,0,0,a);
    if(noise(i)>.57){
      this.nightLights.push({x:u,y:y+1.3,z:v,nx:sin(a),nz:cos(a),flame:false});
      this.add(new T.PlaneGeometry(.43,2.23),"lantern",iron,
        u+.045*sin(a),y+1.3,v+.045*cos(a),0,0,a);
    }
    if(this.near)this.rib(a,r,r,y-.16,.2,1.1,.57,trim,"slate",x,z);
  }
  turret(x:number,z:number,y:number,r:number,h:number,n=8,foot=r*1.15){
    this.drum(x,z,y,foot,r,this.detail?h-.1:h,coal,"stone",this.detail?n:5);
    if(this.detail)this.drum(x,z,y+h-1.7,r,r*1.29,1.7,iron,"slate",n);
    if(!this.detail){
      this.blade(x,z,y+h,r*.73,r*1.7);
      return;
    }
    this.drum(x,z,y+h-2,r*1.14,r*1.15,.39,trim,"slate",n);
    for(let j=0;j<n;j++){
      const a=tau*j/n;
      this.rib(a,foot,r,y,h,.26*r,.24*r,iron,"slate",x,z);
      if(noise(j+x)>.55)this.blade(x+r*1.1*sin(a),z+r*1.1*cos(a),y+h-.12,r*.38,r*(.58+noise(j+z)*1.64));
      if(this.near && h>10)this.slit(a+pi/n,(r+(foot-r)*6/h)*cos(pi/n)+.06,y+h-6,j+x,x,z);
    }
  }
  crag(x:number,y:number,z:number,r:number,h:number,i:number){
    const g=new T.IcosahedronGeometry(1,this.near && r>3?2:0);
    const p=g.attributes.position;
    for(let j=0;j<p.count;j++){
      const u=p.getX(j),v=p.getY(j),w=p.getZ(j);
      const f=.87+.13*sin(7*u+8*w+v*17+i);
      p.setXYZ(j,r*(u*f+v*.29),h*v*f,r*w*f*.75);
    }
    g.computeVertexNormals();
    this.add(g,"moss",rock,x,y,z,0,0,i*7.2);
  }
}

function gate(k:Citadel){
  const {width,height,z}=baradDurGate,r=width/2,spring=height-r;
  const arch=new T.Shape();
  arch.moveTo(-12,0);arch.lineTo(-r,0);
  arch.lineTo(-r,spring);arch.absarc(0,spring,r,pi,0,true);
  arch.lineTo(r,0);arch.lineTo(12,0);arch.lineTo(12,18);arch.lineTo(-12,18);
  k.add(new T.ExtrudeGeometry(arch,{depth:7,bevelEnabled:false,curveSegments:k.detail?12:4}),"stone",coal,0,0,z-4);
  if(!k.detail)return;
  for(let i=0;i<21;i++){
    const a=pi*(i+.5)/21;
    k.box("slate",i===10?trim:iron,6.83*cos(a),spring+6.83*sin(a),z+3.31,1.73,1.01,i===10?1.6:.84,a);
  }
  for(let i=-9;i<=9;i++){
    const h=2+3*(1-Math.abs(i)/10);
    if(i%3===0)k.blade(i,z,17.78,1.4,h+noise(i)*5);
    if(k.near){
      k.box("slate",iron,i,14.8,z+3.2,.28,5,.58);
      for(const y of [13,16])k.drum(i,z+3.55,y,.16,.11,.25,trim,"slate",5);
    }
  }
  // Splay the open doors out from the jambs, clear of the full road.
  for(const side of sides){
    const angle=side*.53,flare=sin(.53);
    function plate(c:number,u:number,y:number,v:number,w:number,h:number,d:number){
      k.add(new T.BoxGeometry(w,h,d),"slate",c,side*(5.77-u*cos(angle)+v*flare),
        y,z+3+v*cos(angle)+u*flare,0,0,angle);
    }
    plate(coal,0,4.3,3,.62,8.6,6);
    for(const y of [.8,4.2,7.7]){
      plate(trim,.39,y,3,.24,.56,6.24);
      if(k.near)for(let j=0;j<6;j++)plate(iron,.58,y,j+.5,.19,.28,.28);
    }
    for(let j=0;j<=6;j++){
      plate(iron,.32,4.3,j,.21,8.6,.24);
      k.blade(side*(5.77+j*flare),z+3+j*cos(angle),8.5,.43,1.3+Math.abs(j-3)*.64);
    }
    plate(trim,0,4.4,6,.88,8.8,.42);
  }
  // Teeth of the raised portcullis follow the arch.
  for(let i=-5;i<=5;i++){
    const y=spring+Math.sqrt(r*r-i*i);
    k.add(new T.ConeGeometry(.45,i%2?2:3,4),"slate",trim,i,y-.38,z+2,pi);
  }
  for(const y of [12.8,15.96,17.6])k.box("slate",trim,0,y,z+3.34,20,.35,.53);
  const {width:w,endZ}=baradDurApproach;
  const length=endZ-roadInnerZ;
  k.box("stone",iron,0,roadHeight-(k.near?.324:.32),(endZ+roadInnerZ)/2,w,.64,length);
  if(k.near)for(let row=0;row<40;row++){
    const cols=row%2?5:4;
    for(let i=0;i<cols;i++){
      const x=((i+.5)/cols-.5)*w;
      k.box("stone",noise(i+row*3)>.45?trim:0x393539,x,roadHeight-.06,
        roadInnerZ+(row+.5)*length/40,w/cols-.018,.12,length/40-.018);
    }
  }
  if(k.near)for(const s of sides)for(let i=0;i<28;i++){
    k.box("slate",iron,s*(w/2+.26),.1,59+i*2,.54,.57,1.94);
    if(i>11 && i<18 && i%2===0)k.blade(s*5.5,59+i*2,.35,.42,1.86);
  }
}

function lava(k:Citadel){
  const strips:T.BufferGeometry[]=[];
  for(const {radius,width,y,start,end} of baradDurLava){
    const n=k.near?128:k.detail?48:25,g=new T.PlaneGeometry(1,1,n,1);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<=n;i++){
      const a=start+(end-start)*i/n;
      const pool=1+.32*sin(14*a)+.14*sin(51*a);
      for(let j=0;j<2;j++){
        const r=radius+(j-.5)*width*pool+.66*sin(95*a+j*7);
        const index=i+(end>0?j:1-j)*(n+1);
        p.setXYZ(index,r*sin(a),y,r*cos(a));
        uv.setXY(index,i/n,j*2-1);
        if(k.near && i%3===0)k.crag(r*sin(a),0,r*cos(a),.4+noise(i)*1.4,.48+noise(i+1),i);
      }
    }
    // Expose the incandescent lip above grade even at a grazing angle.
    const lip=g.clone();
    for(let i=0;i<=n;i++){
      const outer=i+(end>0?n+1:0),inner=i+(end>0?0:n+1);
      lip.attributes.position.setXYZ(inner,p.getX(outer),y,p.getZ(outer));
      lip.attributes.position.setY(outer,.01);
      lip.attributes.uv.setY(inner,.48);
    }
    if(k.detail)strips.push(g,lip);
    else for(const strip of [g,lip])k.add(strip,"produce",0xff4503,0,0,0);
  }
  if(k.detail)k.group.add(new T.Mesh(mergeGeometries(strips),magma));
}

function fortress(k:Citadel){
  const spur=baradDurSpur;
  const n=k.near?96:k.detail?48:16,rows=k.near?18:k.detail?7:3;
  const g=new T.PlaneGeometry(1,1,n,rows),p=g.attributes.position;
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const a=-tau*(i%n)/n,t=j/rows;
    const f=(1-.57*t)*(1+.035*sin(9*a)+.046*sin(16*a+4*t)+.04*sin(27*a+j));
    p.setXYZ(i+j*(n+1),spur.radiusX*f*sin(a),-2+t*spur.height*(1+.1*sin(7*a)),spur.radiusZ*f*cos(a));
  }
  g.computeVertexNormals();
  k.add(g,"moss",rock,spur.x,0,spur.z);
  if(k.detail){
    // Expose broken seams across the terraces on the two outer flanks.
    for(let i=0;i<24;i++){
      const a=(i%2?1:-1)*(1.07+.52*noise(i+2)),t=i/24;
      const r=72-13*t;
      k.crag(r*sin(a),5+17*t,r*cos(a),8+4*noise(i),9+8*noise(i+5),i);
    }
    for(let i=0;i<(k.near?76:35);i++){
      const a=i*2.4,t=noise(i)*.83;
      if(cos(a)>.75)continue;
      k.crag(63*(1-.59*t)*sin(a),t*24,spur.z+68*(1-.59*t)*cos(a),7+6*noise(i+7),11+13*noise(i+3),i);
    }
    if(k.near)for(let i=0;i<260;i++){
      const a=.21+noise(i)*5.85,r=89+5*noise(i*3);
      k.crag(r*sin(a),-.13,r*cos(a),.26+1.35*noise(i+4),.25+1.16*noise(i+8),i);
    }
  }
  lava(k);
  for(const {radius,start,end,y} of baradDurLava){
    for(let i=0;i<6;i++){
      const a=start+(end-start)*(i+.5)/6;
      k.nightLights.push({x:radius*sin(a),y:y+.4,z:radius*cos(a),nx:0,nz:0,flame:true});
    }
  }
  // Isolated fractured stacks break the foot of the curtain.
  for(const [a,r,h] of [[-.41,72,18],[.69,71,24],[-.94,70,31],
    [1.43,73,27],[-1.62,69,36],[2.63,72,28],[-2.28,73,22]]){
    for(let j=0;j<(k.near?6:k.detail?3:1);j++){
      const angle=a+.24*(noise(j+a)-.5),radius=r+j;
      const height=h*(1-.6*noise(j*2+a)*Math.sign(j));
      k.crag(radius*sin(angle),height*.36,radius*cos(angle),8+noise(j)*5,height*.71,j+a);
    }
  }
  for(const {y,bottom:b,top:t,height:h} of baradDurBaseTiers){
    k.drum(0,0,y,b,t,h-.1);
    k.drum(0,0,y+h-2,t,t+2,2,trim,"slate");
    if(!k.detail)continue;
    for(let i=0;i<24;i++){
      const a=i*tau/24;
      if(i!==0 || y>0)k.rib(a,b+1,t+1,y,h,3,4);
      k.blade((t+1)*sin(a),(t+1)*cos(a),y+h,1.38,3+noise(i+y)*5);
      if(i%4===1)k.turret(b*sin(a),b*cos(a),y,3.1,h+6+noise(i)*12,6);
      for(let j=1;j<5;j++)k.slit(a+pi/24,b+(t-b)*j/5+.41,y+h*j/5-1.4,i*j+y);
    }
  }
  const {radius:r,thickness:d}=baradDurWall;
  for(const {a,h,width} of wallPanels){
    k.rib(a,r,r,0,k.detail?h-.1:h,width,d,coal,"stone");
    if(!k.detail)continue;
    k.rib(a,r,r,h-1,1,width+.2,d+.84,trim);
    k.rib(a,r+2.8,r+2,0,h+1,1.42,2.12);
    if(noise(a)>.48)k.blade((r+2)*sin(a),(r+2)*cos(a),h,1.6,3+noise(a*3)*9);
    if(k.near)for(const s of sides){
      k.slit(a+s*.037,r+2.68,h-5,h+a*s);
      for(let j=1;j<=2;j++)k.rib(a+s*.025*j,r+2,r+2,h,1.2,1.23,1.5);
    }
  }
  for(const t of baradDurTowers)k.turret(t.x,t.z,0,t.radius,t.height,8,t.foot);
  gate(k);
}

function tower(k:Citadel){
  for(const {y,bottom:b,top:t,height:h} of baradDurTowerTiers){
    k.drum(0,0,y,b,t,h-.1);
    k.drum(0,0,y+h-2.8,t,t+2.4,2.8,trim,"slate");
    if(!k.detail)continue;
    for(const offset of [-3,0])k.drum(0,0,y+h+offset-.29,t+2+offset*.5,t+2.3+offset*.5,.38,trim,"slate");
    for(let i=0;i<24;i++){
      const a=tau*i/24;
      const rise=.55+.45*noise(y+i);
      const radius=b+(t-b)*rise;
      k.rib(a,b+.42,radius+.5,y,h*rise,1+noise(i)*2,1.6);
      if(noise(i+y)>.54)k.blade((radius+1)*sin(a),(radius+1)*cos(a),y+h*rise-1,1.6,5+noise(i)*11);
      k.blade((t+1.53)*sin(a),(t+1.53)*cos(a),y+h-.15,.87,2.2+noise(i+y)*6);
      if(k.near){
        for(const s of sides)k.rib(a+s*.036,b+.94,radius+1,y,h*rise,.23,.62,trim);
        k.rib(a,t+2,t+1,y+h-3,8,.58,1.38,iron);
      }
      const rows=k.near?6:4;
      for(let j=0;j<rows;j++){
        const f=(j+.42)/rows;
        k.slit(a+pi/24,b+(t-b)*f+.12,y+(h-4)*f,i*17+j+y);
      }
    }
  }
  baradDurButtresses.forEach(({x,z,yaw:a,y,height:h,width:w,depth:d,topRadius:t},i)=>{
    const b=Math.hypot(x,z)+noise(i)*2;
    k.rib(a,b,t,y,h,w,d,coal,"stone");
    k.blade((t+2)*sin(a),(t+2)*cos(a),y+h-1,w*.59,8+i%3*3);
    // Taper the web into the shaft behind each projecting buttress.
    const web=new T.BoxGeometry(w*1.7,h,b-20);
    const p=web.attributes.position;
    for(let j=0;j<p.count;j++){
      if(p.getY(j)>0)p.setZ(j,p.getZ(j)>0?t:12);
      else p.setZ(j,p.getZ(j)+(b+20)/2);
    }
    web.computeVertexNormals();
    k.add(web,"stone",coal,0,y+h/2,0,0,0,a);
    if(!k.detail)return;
    for(const s of sides)k.rib(a+s*.065,b+3.5,t+3.5,y,h,.66,1.21,trim);
    // Secondary piers terminate at staggered heights above the parapet.
    const r=b+4,rise=12+23*noise(i+6);
    k.rib(a,r,r-1,62,rise,5,6,iron);
    k.rib(a,r+3,r+2,62,rise,.85,.8,trim);
    k.blade((r-1)*sin(a),(r-1)*cos(a),61+rise,3,8+noise(i)*11);
    for(let j=1;j<7;j++){
      const f=j/7,rad=b+(t-b)*f;
      k.rib(a,rad+3.45,rad+3.45,y+f*h,.56,w+.76,1.15,trim);
      if(k.near)k.slit(a,rad+3.87,y+f*h-4.2,i*7+j);
    }
  });
  // Nested pointed breastplates below the two faces of the crown.
  if(k.detail)for(const face of [0,pi])for(let i=-8;i<=8;i++){
    const a=face+i*.152,h=30-1.89*Math.abs(i);
    k.rib(a,15.4,18,244-h,h,1.66,1.9,iron);
    k.rib(a,16.5,19,244-h,h,.32,.66,trim);
    for(let j=0;j<(k.near?3:1);j++)k.rib(a,16.52,16.6,244-h+j*3,.53,2.34,1,trim);
  }
}

// Loft a diamond section along the sweep. Paired sections form raised
// transverse ribs that taper to a single cutting edge near each tip.
function horns(k:Citadel){
  for(const h of baradDurHorns){
    const n=k.near?23:k.detail?13:6;
    const vertices:number[]=[];
    let last:T.Vector3[]=[];
    function section(t:number,scale:number){
      const x=h.x+(h.tipX-h.x)*(1-(1-t)**4+.115*sin(pi*t));
      const y=h.y+(h.tipY-h.y)*t;
      const w=h.width*.5*(1-t)**.89*scale,d=h.depth*.5*(1-t)**.69*scale;
      const ring=[[w,0],[0,-d],[-w,0],[0,d]].map(([dx,dz])=>new T.Vector3(x+dx,y,h.z+dz));
      if(last.length)for(let i=0;i<4;i++){
        const j=(i+1)%4;
        for(const v of [last[i],last[j],ring[i],last[j],ring[j],ring[i]])vertices.push(v.x,v.y,v.z);
      }
      last=ring;
    }
    section(0,1);
    for(let i=1;i<=n;i++){
      if(k.detail && i<n){section((i-.2)/n,1);section((i-.12)/n,1.094);}
      section(i/n,1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    g.setAttribute("uv",new T.Float32BufferAttribute(new Float32Array(vertices.length/3*2),2));
    g.computeVertexNormals();
    k.add(g,"slate",trim,0,0,0);
  }
}

const lenses=[eyeMaterial(false),eyeMaterial(true)];
function crown(k:Citadel){
  const {y,bottom,top,height}=baradDurCrown;
  k.drum(0,0,y,bottom,top,height-.1,coal,"slate");
  k.drum(0,0,y+height-1.1,top+.22,top+.5,1.1,iron,"slate");
  for(const s of baradDurSpikes){
    k.blade(s.x,s.z,s.y,s.radius,s.height);
    if(k.detail){
      k.rib(s.yaw,bottom,s.radius+17,y-4,11,2,2.9);
      k.rib(s.yaw,bottom+.7,19.8,y-3,10,.48,1,trim);
    }
  }
  horns(k);
  // Expand only in the vertex shader so the light cannot intercept tools.
  function lightQuad(tag:number){
    const g=new T.PlaneGeometry();
    g.scale(0,0,0);
    for(let i=0;i<4;i++)g.attributes.uv.setX(i,tag+g.attributes.uv.getX(i));
    return g;
  }
  const lens=new T.SphereGeometry(1,k.detail?40:12,k.detail?24:8);
  const eye=new T.Mesh(mergeGeometries([lightQuad(2),lightQuad(4),lens]),lenses[k.detail?0:1]);
  eye.frustumCulled=false;
  eye.name="Eye of Sauron";
  eye.position.copy(baradDurEye);
  eye.scale.set(baradDurEye.width*.73,baradDurEye.height*.73,baradDurEye.depth*.5);
  k.group.add(eye);
}

const cache=new Map<string,T.Group>();
function tier(id:string,lod:number){
  const key=id+":"+lod;
  let model=cache.get(key);
  if(!model){
    const k=new Citadel(lod);
    if(id==="barad-dur-base")fortress(k);
    if(id==="barad-dur-tower")tower(k);
    if(id==="barad-dur-crown")crown(k);
    model=k.finish();
    cache.set(key,model);
  }
  return model.clone();
}

export function baradDurModel(id:string){
  const root=new T.Group(),supports=baradDurPosts(id);
  root.userData.rayRadius=baradDurSite(id)!.radius;
  const first=supports[0];
  const block=new T.BoxGeometry(first.width,first.height,first.depth);
  project(block,"slate");
  block.setAttribute("color",new T.Float32BufferAttribute(Array.from({length:block.attributes.position.count},()=>new T.Color(iron).toArray()).flat(),3));
  const posts=new T.InstancedMesh(block,steel,supports.length);
  posts.castShadow=posts.receiveShadow=true;
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach(({width,height,depth,x,y,z},i)=>{
      if(mask & (1<<i))return;
      posts.setMatrixAt(posts.count++,new T.Matrix4().makeScale(width/first.width,height/first.height,depth/first.depth).setPosition(x,y,z));
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  let level:T.Group|undefined,current=-2,eye:T.Object3D|undefined;
  function tick(_:number,time:number,x:number,z:number){
    const distance=Math.hypot(root.position.x-x,root.position.z-z);
    const lod=stableRangeLod(distance,baradDurRanges,current,16);
    if(current!==lod){
      current=lod;
      if(level)root.remove(level);
      root.visible=lod>=0;
      if(root.visible){
        posts.material=lod===2?skyline:steel;
        level=tier(id,lod);
        root.add(level);
        eye=level.getObjectByName("Eye of Sauron");
        if(eye)root.userData.scanningEye=()=>eye;
      }
    }
    if(!root.visible)return;
    fireTime.value=time;
    if(eye){
      const phase=time*tau/32;
      eye.rotation.set(.36+.105*sin(phase*2+.7),.64*sin(phase),0,"YXZ");
    }
  }
  return {root,tick};
}

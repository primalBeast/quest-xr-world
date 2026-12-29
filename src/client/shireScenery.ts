import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
import { sceneryRanges, type Kind } from "../shared/shire.ts";
import { Kit, sign, type Finish } from "./shireModels.ts";

const timber=0x95623a,bark=0x61402b,iron=0x403937,green=0x567632;
const pi=Math.PI, tau=pi*2;
const wind={value:0};
const glowing=new T.MeshStandardMaterial({color:0xffdb85,emissive:0xff932e,roughness:.34});
const breezy=new Map<T.Material,T.MeshStandardMaterial>();
function sway(source:T.MeshStandardMaterial){
  let mat=breezy.get(source);
  if(mat)return mat;
  mat=source.clone();
  mat.side=T.DoubleSide;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.shireTime=wind;
    shader.vertexShader="uniform float shireTime; attribute float flex;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float phase=shireTime*1.35+position.x*.78+position.z*.52;
      #ifdef USE_INSTANCING
        phase+=dot(instanceMatrix[3].xz,vec2(.14,.19));
      #endif
      transformed.x+=flex*(sin(phase)+.31*sin(phase*2.14));
      transformed.z+=flex*.67*cos(phase*1.32);
    `);
  };
  breezy.set(source,mat);
  return mat;
}

// A single cutout texture for leafy sprays and blossom sprays. Layer it over
// the solid inner crown to break up its outline without transparent sorting.
let sprayMaterial:T.MeshStandardMaterial;
function spray(){
  if(sprayMaterial)return sprayMaterial;
  let map=null;
  if(typeof document!=="undefined"){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=128;
    const c=canvas.getContext("2d")!;
    for(let i=0;i<410;i++){
      const a=i*2.4,r=(52+10*Math.sin(i*77.1))*Math.pow(i/410,.78);
      const v=150+Math.round(102*Math.sin(i*7)**2);
      c.fillStyle="rgb("+[v,v,v].join(",")+")";
      c.beginPath();c.ellipse(64+r*Math.cos(a),64+r*Math.sin(a),1.8,4.3,a*7,0,tau);c.fill();
    }
    map=new T.CanvasTexture(canvas);
  }
  return sprayMaterial=new T.MeshStandardMaterial({map,alphaTest:.46,vertexColors:true,roughness:.97});
}

class Garden extends Kit {
  laundry=false;
  gnarled=false;
  seed=123;
  rand(){return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296;}
  // The turf bin is reserved for wind-animated cutouts.
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    if(k==="turf" || k==="thatch"){
      const p=g.attributes.position,flex=new Float32Array(p.count);
      for(let i=0;i<p.count;i++){
        const height=y+p.getY(i);
        flex[i]=this.laundry ? .09*Math.max(0,1.72-height) : .018*T.MathUtils.clamp(height,0,3);
      }
      g.setAttribute("flex",new T.BufferAttribute(flex,1));
    }
    super.add(g,k,c,x,y,z,rz,rx,ry);
  }
  override material(kind:Finish){
    if(kind==="turf")return sway(spray());
    if(kind==="thatch")return sway(super.material(kind));
    return super.material(kind);
  }
  tuft(x:number,y:number,z:number,w:number,h:number,c:number,a:number){
    this.add(new T.PlaneGeometry(w,h),"turf",c,x,y,z,0,.12*Math.sin(a*5),a);
  }
  lump(c:number,x:number,y:number,z:number,w:number,h:number,d:number,k:Finish="wood",detail=0){
    this.add(new T.IcosahedronGeometry(1,detail).scale(w,h,d),k,c,x,y,z,0,0,this.rand()*pi);
  }
  limb(a:T.Vector3,b:T.Vector3,r:number,t:number,c=bark,k:Finish="wood"){
    const v=b.clone().sub(a),mid=a.clone().lerp(b,.5);
    const curved=this.gnarled && r>.085;
    const g=new T.CylinderGeometry(t,r,v.length()+.016,curved?10:5,curved?5:1,true);
    if(curved){
      // Spiral bark ridges around a bowed centreline. End rings stay on
      // their shared branch axes so the forks meet across changes of girth.
      const p=g.attributes.position;
      for(let i=0;i<p.count;i++){
        const u=g.attributes.uv.getY(i),angle=g.attributes.uv.getX(i)*tau;
        const ridge=1+.12*Math.cos(4*angle+u*3)+.07*Math.sin(3*angle-u*4);
        p.setXYZ(i,p.getX(i)*ridge+.48*r*Math.sin(tau*u),p.getY(i),p.getZ(i)*ridge+.57*r*Math.sin(pi*u));
      }
      g.computeVertexNormals();
    }
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()));
    this.add(g,k,c,mid.x,mid.y,mid.z);
  }
}
const point=(r:number,a:number,y:number)=>new T.Vector3(r*Math.cos(a),y,r*Math.sin(a));

function tree(k:Garden,kind:Kind){

  const party=kind==="party-tree",oak=party || kind==="oak-tree",willow=kind==="willow-tree";
  const blossom=kind==="blossom-tree",leaf=blossom?0xf3bbcc:willow?0x96ae53:oak?0x63802d:0x779635;
  const radius=party?.43:oak?.32:.19,spread=party?2.85:oak?2.58:willow?2.18:1.75;
  k.gnarled=party && k.near;
  const fork=new T.Vector3(.13,1.52,-.07);
  k.limb(point(0,0,-.25),point(.1,3,.62),radius*1.58,radius);
  k.limb(point(.1,3,.58),fork,radius*1.06,radius*.86);
  if(k.near)for(let j=0;j<11;j++){
    const a=j*2.4,p=point(radius*1.4,a,.18);
    k.limb(point(radius*.7,a+.42,1.1+k.rand()*.36),p,radius*.18,radius*.52,0x795135);
    k.limb(p,point(radius*(2.3+k.rand()*1.6),a-.24,-.17),radius*.52,.023);
  }
  const n=k.near?(party?21:14):8;
  for(let i=0;i<n;i++){
    const a=i*2.4,u=i/n,r=spread*(1-.81*u*u)*(.83+k.rand()*.23);
    const top=point(r,a,2.58+2.17*u+k.rand()*.41);
    const elbow=point(r*.52,a+.36,1.68+u*1.56);
    k.limb(fork,elbow,radius*.64,.115);
    k.limb(elbow,top,.125,.037,bark,"thatch");
    if(k.near){
      const tip=point(r*.88,a+.37,top.y-.22);
      k.limb(elbow,tip,.09,.018,bark,"thatch");
      k.limb(tip,point(r,a+.56,top.y+.28),.045,.008,bark,"thatch");
    }
    const {x,y,z}=top,w=(oak?1.35:1.08)*(k.near?1:1.22);
    k.lump(blossom?0xc08490:0x446227,x,y,z,w*.77,w*.48,w*.77,"wood",k.near?1:0);
    for(let j=0;j<(k.near?22:8);j++){
      const b=j*2.4,d=w*(.5+k.rand()*.43);
      const px=x+d*Math.cos(b),pz=z+d*Math.sin(b),py=y+(k.rand()-.38)*w;
      k.tuft(px,py,pz,w*1.27,w,blossom && j%3===0?0xfff3ee:leaf,b+1.5);
      if(willow && j%2===0){
        for(let l=1;l<=4;l++)k.tuft(px+.065*l,py-l*.43,pz,.52,.91,leaf,b+1.5);
      }
      if(kind==="fruit-tree" && k.near && j%3===0)k.lump(0xcb4023,px,py-.42,pz,.078,.084,.078);
    }
  }
}

function borders(k:Garden,kind:Kind){
  if(kind==="hedge"){
    for(let i=0;i<6;i++){
      const x=i*.42-1,y=.42+k.rand()*.25;
      k.lump(0x40571f,x,y-.17,0,.58,y+.36,.56);
      for(let j=0;j<(k.near?17:4);j++)k.tuft(x+k.rand()*.56-.28,y+k.rand()*.82-.27,k.rand()-.5,.69,.67,j%2?green:0x819238,j*2.4);
    }
    return;
  }
  if(kind==="vegetables"){
    for(const s of [-1,1]){
      k.box("wood",timber,s*.95,.055,0,.09,.4,1.82);
      k.box("wood",timber,0,.06,s*.86,1.85,.4,.08);
      k.box("stone",0x674329,0,.015,s*.41,1.85,.48,.78);
      for(let j=-1;j<=1;j++){
        const x=j*.59,z=s*.4;
        k.lump(s>0?0xec8221:0x8ab151,x,.4,z,.27,.23,.27);
        if(k.near)for(let b=0;b<9;b++){
          const a=b*tau/9;
          if(s>0)k.lump(0xed7716,x+.155*Math.cos(a),.4,z+.155*Math.sin(a),.127,.21,.127,"wood",1);
          else k.add(new T.SphereGeometry(.17,6,4,0,pi).scale(.9,1.4,.45),"wood",b%2?0x71904b:0xb0c670,x+.17*Math.sin(a),.43,z+.17*Math.cos(a),0,-.35,a);
        }
        if(s>0)k.box("wood",green,x,.627,z,.046,.115,.05,.23);
      }
    }
    for(let i=-2;i<=2;i++){
      k.box("wood",timber,i*.4,.83,-.7,.042,1.78,.04,.06*i);
      for(let j=0;j<6;j++)k.tuft(i*.4+.08*Math.sin(j*2),.66+j*.16,-.64,.35,.39,green,j*.51);
    }
    for(let j=0;j<3;j++)k.box("wood",bark,0,.8+j*.38,-.71,1.63,.029,.035);
    return;
  }
  // Folded, tapered grass blades share the bed draw and destruction ID.
  if(k.near){
    const pos:number[]=[],uv:number[]=[];
    for(let j=0;j<86;j++){
      const x=k.rand()*2-.98,z=k.rand()-.5;
      for(let i=0;i<6;i++){
        const a=2.4*i,r=.03+k.rand()*.11,h=.085+k.rand()*.18;
        pos.push(x-.014,-.06,z,x+.014,-.06,z,x+r*Math.cos(a),h,z+r*Math.sin(a));
        uv.push(0,0,1,0,.5,1);
      }
    }
    const blades=new T.BufferGeometry();
    blades.setAttribute("position",new T.Float32BufferAttribute(pos,3));
    blades.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    blades.computeVertexNormals();
    k.add(blades,"thatch",0x89ad38,0,0,0);
  }
  const reed=kind==="reeds";
  for(let i=0;i<(k.near?31:14);i++){
    const x=k.rand()*1.86-.93,z=k.rand()*.72-.36,h=(reed?.61:.22)+k.rand()*.52;
    k.box("wood",green,x,h/2-.06,z,.014,h+.16,.014);
    for(let j=0;j<3;j++){
      const a=j*2.1+i;
      k.add(new T.PlaneGeometry(.055,h*.97),"thatch",0x809942,x+.09*Math.sin(a),h*.31,z+.09*Math.cos(a),.48,0,a);
    }
    if(reed){
      if(i%3===0)k.add(new T.CylinderGeometry(.026,.032,.21,6),"wood",0x683820,x,h,z);
      continue;
    }
    const type=Math.floor((x+1)*2),c=[0x9670d5,0xf04128,0xffffef,0xffaf18][type];
    if(type===0)k.lump(c,x,h,z,.05,.16,.05);
    else {
      k.lump(0xf8b732,x,h,z,.04,.032,.04);
      if(k.near)for(let j=0;j<7;j++){
        const a=j*tau/7;
        k.lump(c,x+.05*Math.sin(a),h+.019,z+.05*Math.cos(a),.044,.025,.041);
      }
      else k.tuft(x,h,z,.23,.23,c,i);
    }
  }
}

function furniture(k:Garden,kind:Kind){
  const plank=(x:number,y:number,z:number,w:number,h:number,d:number,a=0,c=timber)=>
    k.box("wood",c,x,y,z,w,h,d,a);
  const cap=(x:number,y:number,r:number)=>{
    k.add(new T.ConeGeometry(r,r*1.4,4),"wood",timber,x,y,0,0,0,pi/4);
  };
  switch(kind){
    case "fence": case "gate":{
      const gate=kind==="gate",w=gate?1.65:2.96;
      for(const s of [-1,1]){
        plank(s*w/2,.41,0,.145,1.46,.16,0,bark);
        cap(s*w/2,1.21,.116);
        plank(0,.52+s*.23,-.064,w,.096,.095);
      }
      if(gate)plank(0,.52,-.088,1.69,.11,.09,.3,bark);
      const n=gate?7:12;
      for(let j=1;j<=n;j++){
        const x=w*(j/(n+1)-.5),h=.87+.064*Math.cos(j*1.6)+(gate?.18*x*x:0);
        plank(x,h/2,0,.14,h,.068,.016*Math.sin(j),j%2?0xa67449:timber);
        cap(x,h+.055,.096);
        if(k.near)for(const y of [.31,.74])k.disk("metal",iron,x,y,.04,.013,.018);
      }
      break;
    }
    case "sign":
      for(const s of [-1,1])plank(s*.24,1.62,0,.71,.085,.09,-s*.73);
      plank(0,.62,0,.12,1.56,.13);
      sign(k,0,1.2,.094);
      break;
    case "wall":
      for(let j=0;j<4;j++)for(let i=0;i<6;i++){
        const x=(i-2.5)*.408+(j%2-.5)*.16;
        k.lump(i%2?0x857c68:0xa39b82,x,j*.208-.045,.06*k.rand(),.33,.18,.32,"stone",k.near?1:0);
      }
      break;
    case "mailbox":
      plank(0,.49,0,.135,1.34,.15);
      plank(0,.99,0,.43,.09,.68);
      for(let i=-4;i<=4;i++){
        const a=i*pi/9;
        plank(.196*Math.sin(a),1.14+.19*Math.cos(a),0,.08,.05,.63,-a,i%2?timber:bark);
      }
      for(const s of [-1,1]){
        k.disk("wood",timber,0,1.15,s*.3,.19,.038);
        k.ring("metal",iron,0,1.15,s*.25,.209,.017,pi);
      }
      plank(0,1.19,.322,.24,.035,.02,0,iron);
      plank(.23,1.32,0,.027,.4,.026,0,iron);
      plank(.24,1.48,.07,.04,.085,.17,0,0xbe3520);
      break;
    case "lantern":{
      plank(0,1.16,0,.151,2.76,.16,0,bark);
      plank(.21,2.39,0,.82,.11,.14);
      plank(.145,2.17,0,.48,.09,.09,.88);
      cap(0,2.62,.14);
      k.ring("metal",iron,.49,2.28,0,.083,.018);
      for(const s of [-1,1]){
        k.box("metal",iron,.49,1.99+s*.19,0,.34,.052,.34);
        for(const t of [-1,1])k.box("metal",iron,.49+s*.126,1.99,t*.126,.023,.38,.023);
      }
      k.add(new T.ConeGeometry(.294,.18,4),"metal",iron,.49,2.26,0,0,0,pi/4);
      const pane=new T.Mesh(new T.BoxGeometry(.24,.36,.24).translate(.49,1.99,0),glowing);
      k.group.add(pane);
      break;
    }
    case "laundry":{
      k.laundry=true;
      const sag=(x:number)=>1.68+.048*x*x;
      for(const s of [-1,1]){
        plank(2*s,.9,0,.118,2.47,.12);
        plank(2*s,1.89,0,.15,.09,.7);
        cap(2*s,2.19,.105);
      }
      for(let j=0;j<16;j++){
        const x=j/4-2;
        plank(x+.125,sag(x+.125),0,.26,.014,.014,Math.atan(x*.096),0xd4b887);
      }
      for(let i=0;i<6;i++){
        const x=(i-2.5)*.57,c=[0x25858c,0xc24e39,0xffeaca,0x8892ad,0xb58740,0x9ca675][i];
        const h=.51+.22*Math.sin(i*4)**2;
        const cloth=new T.PlaneGeometry(.43,h,8,5),p=cloth.attributes.position;
        for(let j=0;j<p.count;j++){
          const u=p.getX(j),v=.5-p.getY(j)/h;
          p.setXYZ(j,u*(1+v*.15),sag(x+u)-v*h,.039*Math.sin(41*u+i)+.068*v*v);
        }
        cloth.computeVertexNormals();
        k.add(cloth,"thatch",c,x,0,0);
        for(const s of [-1,1]){
          plank(x+s*.16,sag(x+s*.16),.018,.027,.118,.035,s*.18);
          if(i%2)k.box("thatch",c,x+s*.255,sag(x)-.132,0,.18,.21,.03,s*.37);
        }
      }
      break;
    }
    case "bench":
      for(const s of [-1,1]){
        plank(s*.74,.22,0,.115,.64,.54);
        k.box("wood",bark,s*.74,.73,-.245,.094,.74,.083,0,-.16);
      }
      for(let i=0;i<3;i++){
        plank(0,.53,.19*i-.19,1.95,.076,.18);
        plank(0,.727+i*.14,-.25-i*.023,1.95,.125,.074);
      }
      break;
    case "barrow":
      for(const s of [-1,1]){
        k.box("wood",timber,s*.27,.4,0,.069,.09,1.86,0,.26);
        plank(s*.25,.21,-.29,.071,.55,.068);
        for(let i=0;i<3;i++){
          plank(s*(.31+.034*i),.49+.12*i,.09,.05,.115,1.02,-.23*s);
          plank(0,.49+.12*i,.09+s*.49,.65+i*.064,.114,.045);
        }
      }
      for(let i=-2;i<=2;i++)plank(.127*i,.42,.09,.118,.07,1);
      k.add(new T.TorusGeometry(.234,.04,6,18),"metal",iron,0,.26,.74,0,0,pi/2);
      for(let i=0;i<6;i++)k.box("wood",bark,0,.26,.74,.046,.48,.03,0,i*pi/6);
      plank(0,.26,.74,.64,.076,.07);
      break;
    case "barrel":
      for(let i=0;i<16;i++){
        const a=i*pi/8;
        for(const s of [-1,1])k.add(new T.BoxGeometry(.132,.47,.058),"wood",i%3?timber:bark,.31*Math.sin(a),.46+s*.23,.31*Math.cos(a),0,-s*.15,a);
      }
      for(const y of [.092,.37,.55,.83])k.add(new T.CylinderGeometry(.377-.14*Math.abs(y-.46),.377-.14*Math.abs(y-.46),.055,20,1,true),"metal",iron,0,y,0);
      k.add(new T.CylinderGeometry(.28,.28,.035,18),"wood",timber,0,.895,0);
      break;
    case "crates":
      for(let i=0;i<2;i++){
        const x=i*.066;
        for(const s of [-1,1]){
          for(const t of [-1,1])plank(x+s*.32,.21+i*.43,t*.22,.07,.433,.07,0,bark);
          for(let j=0;j<4;j++){
            plank(x,.06+j*.106+i*.43,s*.27,.74,.09,.04);
            plank(x+s*.365,.06+j*.106+i*.43,0,.038,.09,.56);
          }
          plank(x,.22+i*.43,s*.305,.76,.069,.035,.44);
        }
        plank(x,.04+i*.43,0,.68,.065,.5);
      }
      break;
  }
}

// Crossed, alpha-tested silhouettes beyond the detailed garden and crown tiers.
function distant(kind:Kind){
  const tree=kind.endsWith("tree"),hedge=kind==="hedge",lamp=kind==="lantern";
  const w=tree?(kind==="party-tree"?8:kind==="oak-tree"?7:5.7):lamp?.85:kind==="laundry"?4:2.54;
  const h=tree?5.35:lamp?2.65:kind==="laundry"?2.1:hedge?1.5:1;
  let map=null;
  if(typeof document!=="undefined"){
    const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
    const c=canvas.getContext("2d")!;
    c.fillStyle="#63482e";
    if(tree || lamp)c.fillRect(60,24,8,104);
    if(tree || hedge || ["flowers","reeds","vegetables"].includes(kind)){
      for(let i=0;i<165;i++){
        const a=i*2.4,r=Math.sqrt(i/165);
        c.fillStyle=kind==="blossom-tree"?(i%2?"#ebb6c7":"#cd909a"):i%2?"#59752b":"#759339";
        c.beginPath();c.arc(64+51*r*Math.cos(a),(tree?44:76)+(tree?33:49)*r*Math.sin(a),10,0,tau);c.fill();
      }
    }else if(lamp){
      c.fillRect(36,9,86,7);c.fillStyle="#ffcb66";c.fillRect(88,18,25,23);
    }else if(kind==="fence" || kind==="gate" || kind==="laundry"){
      c.fillRect(0,26,128,7);
      for(let i=0;i<128;i+=12)c.fillRect(i,14,6,114);
    }else{
      c.fillStyle=kind==="wall"?"#8c826e":"#8a5b39";
      c.fillRect(kind==="wall"?0:43,30,kind==="wall"?128:42,98);
    }
    map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  }
  const mat=new T.MeshStandardMaterial({map,alphaTest:.48,side:T.DoubleSide});
  const a=new T.PlaneGeometry(w,h).translate(0,h/2,0);
  return new T.Group().add(new T.Mesh(mergeGeometries([a,a.clone().rotateY(pi/2)]),mat));
}

const prototypes=new Map<string,T.Group>();
export function sceneryModel(kind:Kind,lod:number){
  const key=kind+lod;
  let proto=prototypes.get(key);
  if(!proto){
    if(lod===2)proto=distant(kind);
    else {
      const k=new Garden(lod);
      if(kind.endsWith("tree"))tree(k,kind);
      else if(["flowers","vegetables","hedge","reeds"].includes(kind))borders(k,kind);
      else furniture(k,kind);
      proto=k.finish();
    }
    proto.updateMatrixWorld();
    prototypes.set(key,proto);
  }
  return proto;
}

// Keep real, individually addressable mesh surfaces in the physics hierarchy.
// The shared invisible material suppresses duplicate draws, not raycasting.
const collider=new T.MeshBasicMaterial({visible:false,side:T.DoubleSide});
export function sceneryRoot(kind:Kind){
  const root=new T.Group();
  root.userData.shireKind=kind;
  root.userData.ranges=sceneryRanges(kind);
  return root;
}
const scratch=new T.Matrix4(),sphere=new T.Sphere();
export class ShireBatches {
  group=new T.Group();
  daylight=1;
  private batches=new Map<T.Mesh,T.InstancedMesh>();
  private frusta=[new T.Frustum(),new T.Frustum()];

  update(roots:T.Object3D[],x:number,z:number,clock:number,camera?:T.Camera,rig?:T.Object3D){
    wind.value=clock;
    glowing.emissiveIntensity=.14+2.2*(1-this.daylight);
    // Before WebXRManager renders, the eye poses are still in tracking
    // space. Compose the rig without mutating the headset camera matrices.
    let views=0;
    if(camera instanceof T.ArrayCamera && rig){
      rig.updateWorldMatrix(true,false);
      for(const eye of camera.cameras.slice(0,2)){
        scratch.multiplyMatrices(rig.matrixWorld,eye.matrix).invert().premultiply(eye.projectionMatrix);
        this.frusta[views++].setFromProjectionMatrix(scratch);
      }
    }else if(camera){
      camera.updateWorldMatrix(true,false);
      this.frusta[views++].setFromProjectionMatrix(scratch.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    for(const batch of this.batches.values())batch.count=0;
    for(const root of roots){
      const kind:Kind=root.userData.shireKind;
      if(!kind || !root.visible)continue;
      const d=Math.hypot(root.position.x-x,root.position.z-z);
      const [near,mid,far]=root.userData.ranges;
      const lod=d<near?0:d<mid?1:d<far?2:-1;
      if(root.userData.tier!==lod){
        root.userData.tier=lod;
        root.clear();
        if(lod>=0)for(const part of sceneryModel(kind,lod).children){
          const proxy=new T.Mesh((part as T.Mesh).geometry,collider);
          proxy.userData.debrisMaterial=(part as T.Mesh).material;
          proxy.position.copy(part.position);
          root.add(proxy);
        }
      }
      if(lod<0)continue;
      if(root.matrixAutoUpdate)root.updateMatrix();
      const parts=sceneryModel(kind,lod).children as T.Mesh[];
      for(const part of parts){
        scratch.multiplyMatrices(root.matrix,part.matrix);
        if(views){
          if(!part.geometry.boundingSphere)part.geometry.computeBoundingSphere();
          sphere.copy(part.geometry.boundingSphere!).applyMatrix4(scratch);
          sphere.radius+=.35;
          if(!this.frusta[0].intersectsSphere(sphere) && (views===1 || !this.frusta[1].intersectsSphere(sphere)))continue;
        }
        let batch=this.batches.get(part);
        if(!batch || batch.count===batch.instanceMatrix.count){
          const next=new T.InstancedMesh(part.geometry,part.material,batch?batch.count*2:16);
          next.instanceMatrix.setUsage(T.DynamicDrawUsage);
          next.count=batch?.count??0;
          if(batch){
            next.instanceMatrix.array.set(batch.instanceMatrix.array);
            this.group.remove(batch);batch.dispose();
          }
          batch=next;batch.receiveShadow=true;
          this.group.add(batch);this.batches.set(part,batch);
        }
        batch.setMatrixAt(batch.count++,scratch);
      }
    }
    for(const batch of this.batches.values()){
      batch.visible=batch.count>0;
      if(batch.visible){
        batch.instanceMatrix.needsUpdate=true;
        batch.computeBoundingSphere();
      }
    }
  }
}

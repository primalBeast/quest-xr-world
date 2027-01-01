import { batchFade, hedgeBands, modelChoice, willowBands } from "./shireModelLod.ts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
import { sceneryRanges, type Kind } from "../shared/shire.ts";
import { stableRangeLod } from "../shared/lod.ts";
import { Kit, wallLamp, sign, type Finish } from "./shireModels.ts";
import { wind, card, type Plant } from "./shirePlants.ts";

const timber=0xfff2dd,bark=0xc4b4a1,iron=0x433e39;
const pi=Math.PI,tau=pi*2;
const glowing=new T.MeshStandardMaterial({color:0xffe1a8,emissive:0xffa149,roughness:.15,transparent:true,opacity:.72});
const sag=(x:number)=>1.68+.048*x*x;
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

class Garden extends Kit {
  seed=123;
  rand(){return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296;}
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    if(k==="cloth"){
      const p=g.attributes.position,flex=new Float32Array(p.count);
      for(let i=0;i<p.count;i++){
        const height=y+p.getY(i);
        flex[i]=.12*Math.max(0,sag(x+p.getX(i))-height);
      }
      g.setAttribute("flex",new T.BufferAttribute(flex,1));
    }
    super.add(g,k,c,x,y,z,rz,rx,ry);
  }
  override material(kind:Finish){
    const material=super.material(kind);
    return kind==="cloth"?sway(material):material;
  }
  lump(c:number,x:number,y:number,z:number,w:number,h:number,d:number,k:Finish="wood",detail=0){
    this.add(new T.IcosahedronGeometry(1,detail).scale(w,h,d),k,c,x,y,z,0,0,this.rand()*pi);
  }
  plant(kind:Plant,x:number,y:number,z:number,w:number,h:number,a:number,tilt=0,tint=0xffffff){
    this.add(card(kind,w,h,this.near?w*.105:0),"foliage",tint,x,y,z,.12*Math.sin(a*3),tilt,a);
  }

  // Sweep a tapered, fluted section along each fork. UV distance follows
  // the centreline so bark grain continues around the bends.
  limb(path:T.Vector3[],r:number,t:number,c=0xffffff){
    const curve=new T.CatmullRomCurve3(path),length=curve.getLength();
    const sides=r>.28?12:r>.1?7:4,steps=(path.length-1)*(this.near && r>.09?2:1);
    const g=new T.TubeGeometry(curve,steps,1,sides,false);
    const {position:p,normal,uv}=g.attributes;
    for(let i=0;i<=steps;i++){
      const u=i/steps,centre=curve.getPointAt(u);
      for(let j=0;j<=sides;j++){
        const index=i*(sides+1)+j,a=tau*j/sides;
        const width=(r+(t-r)*u)*(1+.11*Math.cos(4*a+u*4)+.07*Math.sin(3*a-u*3));
        const v=new T.Vector3().fromBufferAttribute(normal,index).multiplyScalar(width).add(centre);
        p.setXYZ(index,v.x,v.y,v.z);
        uv.setXY(index,j/sides*Math.max(.13,pi*(r+t)/2),u*length/2);
      }
    }
    this.add(g,"bark",c,0,0,0);
  }
}
const point=(r:number,a:number,y:number)=>new T.Vector3(r*Math.cos(a),y,r*Math.sin(a));

function willowTree(k:Garden){
  const fork=point(.15,-.6,1.46);
  // Distribute the skirts around the entire crown independently of the forks.
  // Alternate tangential and radial sprays, including a shaded inner curtain.
  const sprays=k.near?16:k.detail?11:9;
  for(let i=0;i<sprays;i++){
    const a=tau*i/sprays+.09*Math.sin(7*i);
    for(let j=0;j<(k.near?6:k.detail?4:3);j++){
      const inner=j===0,radial=j===1;
      const b=a+.22*Math.sin(13*i+4*j);
      const radius=(inner?1.05:radial?1.66:2.06)+.44*(k.rand()-.5);
      const top=4.91-.27*radius*radius+.52*(k.rand()-.5);
      const bottom=.22+1.12*k.rand()+.53*Math.sin(b*3)+.51*(j%2);
      const h=top-bottom,w=(k.near?1.58:k.detail?1.86:2.32)*(.88+.24*k.rand());
      const curtain=card("willow",w,h,k.near?.14:0);
      const p=curtain.attributes.position;
      for(let v=0;v<p.count;v++){
        const f=.5-p.getY(v)/h;
        p.setX(v,p.getX(v)*(1-(.13+.23*k.rand())*f));
        p.setY(v,p.getY(v)+.35*(k.rand()-.5));
        p.setZ(v,p.getZ(v)+f*(radial?.09:.14+.39*k.rand()));
      }
      curtain.computeVertexNormals();
      k.add(curtain,"foliage",inner?0xa4b682:j%2?0xe8edaf:0xd7e9bd,
        radius*Math.cos(b),(top+bottom)/2,radius*Math.sin(b),
        .15*Math.sin(i+j),0,pi/2-b+(radial?pi/2:0)+.86*(k.rand()-.5));
    }
  }
  if(!k.detail)k.limb([point(0,0,-.26),fork,point(.2,2,3.6)],.24,.07);
  else{
    k.limb([point(0,0,-.26),point(.11,3,.46),point(.12,4,1),fork],.305,.16);
    if(k.near)for(let i=0;i<6;i++){
      const a=i*2.4;
      k.limb([point(.13,a+.42,1.1),point(.27,a,.2),point(.77,a-.11,-.16)],.087,.018);
    }
  }
  // Cross open sprays of small leaves along a rounded envelope. Keep the
  // upper ends of the hanging shoots buried in this layer from every side.
  for(let i=0;i<sprays;i++){
    const a=i*2.4,r=2.07*Math.sqrt(1-(i+.5)/sprays);
    const tip=point(r,a,4.76-.26*r*r+.19*Math.sin(i*7));
    if(k.detail && i%3!==1){
      const elbow=point(.59*r,a+.32,tip.y-.79);
      k.limb([fork,elbow,tip],.089,.024);
      if(k.near)k.limb([elbow,point(r*.93,a+.54,tip.y-.14)],.05,.013);
    }
    for(let j=0;j<(k.near?14:k.detail?8:5);j++){
      const b=a+2.4*j,size=(k.near?1.46:k.detail?1.78:2.18)*(.83+.34*k.rand());
      k.add(card("oak",size,size*.83),"foliage",j%3?0xe3eeaf:0xb7cd92,
        tip.x+.47*Math.cos(b),tip.y+.56*(k.rand()-.55),tip.z+.47*Math.sin(b),
        b,.19+1.09*k.rand(),b);
    }
  }
}

function tree(k:Garden,kind:Kind){
  if(kind==="willow-tree")return willowTree(k);
  const party=kind==="party-tree",oak=party || kind==="oak-tree";
  const blossom=kind==="blossom-tree";
  const leaf=blossom?"blossom":oak?"oak":"apple";
  const radius=party?.45:oak?.32:.19,spread=party?3.18:oak?2.58:1.86;
  const wood=blossom?0xb39b93:0xfff6df;
  const fork=point(.15,-.6,1.46);
  k.limb([point(0,0,-.26),point(.11,3,.46),point(.12,4,1),fork],radius*1.6,radius*.83,wood);
  if(k.near)for(let j=0;j<(party?12:7);j++){
    const a=j*2.4;
    k.limb([point(radius*.66,a+.49,.96+k.rand()*.4),point(radius*1.34,a,.26),
      point(radius*2.15,a-.22,.07),point(radius*(3+k.rand()*1.8),a-.05,-.18)],radius*.47,.021,wood);
  }
  const n=k.near?(party?18:11):k.detail?8:5;
  for(let i=0;i<n;i++){
    const a=i*2.4,u=i/n,r=spread*(1-.86*u*u)*(.85+k.rand()*.24);
    const top=point(r,a,2.54+2.15*u+k.rand()*.46);
    const elbow=point(r*.53,a+.34,1.82+u*1.68);
    const joint=point(r*.79,a-.06,top.y-.43);
    const start=point(r*.27,a+.25,1.55+u*.81+k.rand()*.32);
    if(party){
      elbow.y+=.34*Math.sin(5*a);
      joint.y+=.29*Math.cos(3*a);
    }
    const base=party && i%4===0?point(.09,4,1.05):fork;
    k.limb(k.near?[base,start,elbow,joint,top]:[base,elbow,top],radius*(.56-.23*u),.022,wood);
    const tips=[top];
    if(k.near){
      const side=point(r*.9,a+.64,top.y-.19);
      k.limb([elbow,point(r*.73,a+.59,side.y-.29),side],radius*.25,.018,wood);
      tips.push(side);
      for(const [j,p] of tips.entries()){
        const twig=p.clone().add(point(.44,a+j*2+.9,.49));
        k.limb([p,twig],.035,.006,wood);
        k.limb([p.clone().lerp(j?elbow:joint,.48),p.clone().add(point(.53,a-1.23,.18))],.031,.006,wood);
      }
    }
    for(const tip of tips){
      const size=(party?1.25:oak?1.23:1.02)*(k.near?1:k.detail?1.53:2.14);
      for(let j=0;j<(k.near?(party?17:11):k.detail?8:4);j++){
        const b=j*2.4+a,d=size*(.15+k.rand()*.54);
        const x=tip.x+d*Math.cos(b),z=tip.z+d*Math.sin(b),y=tip.y+(k.rand()-.33)*size;
        const tint=blossom?(j%3?0xffebef:0xffffff):j%3?0xedf8d0:0xc3daae;
        k.plant(leaf,x,y,z,size*(.97+k.rand()*.44),size,b+1.53,(k.rand()-.5)*2.55,tint);
      }
    }
  }
}

function vegetables(k:Garden){
  if(!k.detail){
    k.box("wood",bark,0,.06,0,1.96,.38,1.82);
    for(const x of [-.51,.51])for(const a of [0,pi/2])k.plant("hawthorn",x,.85,-.56,.72,1.64,a);
    return;
  }
  for(const s of [-1,1]){
    k.box("wood",timber,s*.95,.055,0,.054,.4,1.82);
    k.box("wood",timber,0,.06,s*.88,1.85,.4,.05);
    for(let i=-2;i<=2;i++)k.box("dirt",0x926e59,0,.044,s*.42+i*.162,1.85,.36,.165,.004*i);
    for(let j=-1;j<=1;j++){
      const x=j*.59,z=s*.38;
      if(s>0){
        const g=new T.SphereGeometry(1,k.near?36:12,k.near?9:5),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
          const a=Math.atan2(p.getX(i),p.getZ(i)),r=(.218+.023*Math.sin(9*a))*(1+.074*j);
          p.setXYZ(i,p.getX(i)*r,p.getY(i)*(.188-.032*p.getY(i)**8),p.getZ(i)*r);
        }
        g.computeVertexNormals();k.add(g,"produce",[0xc96719,0xe08824,0xdf6915][j+1],x,.368,z);
        if(k.near)for(let i=0;i<5;i++){
          const a=i*2.4+j;
          k.plant("hawthorn",x+.21*Math.sin(a),.261,z+.21*Math.cos(a),.32,.26,a,1.21);
        }
        const stem=[new T.Vector3(x,.51,z),new T.Vector3(x+.02,.64,z),new T.Vector3(x+.1,.65,z+.04),new T.Vector3(x+.09,.61,z+.06)];
        k.add(new T.TubeGeometry(new T.CatmullRomCurve3(stem),8,.013,5),"produce",0x627030,0,0,0);
      }else for(let b=0;b<(k.near?14:8);b++){
        const a=b*2.4,t=b/(k.near?14:8);
        const g=new T.PlaneGeometry(.28,.3,k.near?6:3,k.near?4:2),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
          const u=p.getX(i)/.14,v=g.attributes.uv.getY(i);
          p.setXYZ(i,u*.14*(.54+.46*Math.sin(pi*v)),v*(.18+.1*t)-.045*u*u+.014*Math.sin(13*u+b)*v,
            v*(.22-.2*t)+.09*Math.sin(pi*v)-.046*u*u);
        }
        g.computeVertexNormals();
        k.add(g,"produce",b%3?0x86ae65:0xbace86,x,.215,z,0,0,a);
      }
    }
  }
  for(const x of [-.51,.51])for(let b=0;b<3;b++){
    const a=b*tau/3;
    k.add(new T.CylinderGeometry(.012,.02,1.61,5),"wood",timber,x+.12*Math.sin(a),1,-.57+.12*Math.cos(a),0,-.22,a);
    for(let i=0;i<6;i++){
      const d=.27-.044*i;
      k.plant("hawthorn",x+d*Math.sin(a),.58+.2*i,-.57+d*Math.cos(a),.36,.43,a+i);
    }
  }
}

function borders(k:Garden,kind:Kind){
  if(kind==="hedge"){
    // Bevel the shoulders of a closed core. Sample only the opaque leaf
    // cluster, with several repeats along the row to keep leaf scale small.
    const repeats=k.near?5:k.detail?3:2;
    const core=new T.BoxGeometry(2.64,1.22,.88,repeats,k.detail?2:1,1);
    const {position,uv}=core.attributes;
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      const taper=1-.16*(x/1.32)**6;
      position.setXYZ(i,x*(y>0?.97:1),y+.055*Math.sin(6*x+z)-.055,z*taper*(y>0?.62:.91));
      const u=uv.getX(i)*(Math.abs(core.attributes.normal.getX(i))>.5?1:repeats);
      uv.setXY(i,(3.33+.34*Math.abs(u%2-1))/4,1-(.33+.34*uv.getY(i))/3);
    }
    core.setAttribute("flex",new T.Float32BufferAttribute(new Float32Array(position.count),1));
    core.computeVertexNormals();
    k.add(core,"foliage",0x647348,0,.46,0);
    // Scatter short sprays into the gaps between deeper, shaded clumps.
    const n=k.near?9:k.detail?6:4;
    for(let i=0;i<n;i++){
      const x=2.48*((i+.5)/n-.5),top=1+.18*k.rand();
      const w=(k.near?.82:k.detail?1.1:1.54)*(.83+.32*k.rand());
      for(const side of [-1,1]){
        const rows=k.near?3:k.detail?2:1;
        for(let j=0;j<rows;j++){
          const y=(j+.25+.5*k.rand())/rows;
          const depth=.35+.17*k.rand();
          const tint=depth<.42?0x839263:y<.42?0x9caa76:i%3?0xbccc92:0xd5d9a1;
          k.add(card("hawthorn",w,1.52/rows+.24),"foliage",tint,
            x+.19*(k.rand()-.5),y,side*depth,k.rand()*pi,side*(.32-y*.65),1.62*(k.rand()-.5));
        }
        if(k.near)k.add(card("hawthorn",.65,.63,.08),"foliage",i%2?0xb0c192:0xd5d6a5,
          x+.16*k.rand(),top-.59*k.rand(),side*(.4+.11*k.rand()),i*2.4,k.rand()-.5,side*(.83+k.rand()));
      }
      k.plant("hawthorn",x,top,0,w,1.12,i*1.9,pi/2+.54*Math.sin(i*4),i%2?0xb6c390:0xd2d6a8);
    }
    for(const side of [-1,1])k.plant("hawthorn",side*1.23,.52,0,1.38,1.52,pi/2,-side*.34,0x9caf7c);
    return;
  }
  if(kind==="vegetables"){vegetables(k);return;}
  const flowers=["foxglove","lupine","daisy","hollyhock","lavender"] as const;
  for(let j=0;j<(k.near?24:k.detail?12:6);j++){
    const x=k.rand()*1.9-.95,z=k.rand()*.78-.39;
    const type=kind==="reeds"?"reed":flowers[Math.floor((x+1)*2.5+.8*z+5)%5];
    const h=(type==="daisy" || type==="lavender"?.46:.88)*(.74+.5*k.rand());
    for(const angle of [j,j+pi/2])k.plant(type,x,h*.45,z,.54,h,angle);
    if(k.near)k.plant("grass",x,.095,z,.48,.29,j*.73);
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
        plank(s*w/2,.4,0,.113,1.38,.113,0,bark);
        cap(s*w/2,1.14,.086);
        plank(0,.52+s*.23,-.045,w,.079,.052);
      }
      if(gate)plank(0,.52,-.079,1.69,.083,.042,.3,bark);
      const n=gate?9:16;
      for(let j=1;j<=n;j++){
        const x=w*(j/(n+1)-.5),h=.87+.064*Math.cos(j*1.6)+(gate?.18*x*x:0);
        const shape=new T.Shape();
        shape.moveTo(-.046,-.13);shape.lineTo(.046,-.13);
        shape.lineTo(.046,h-.045);shape.lineTo(0,h+.025);shape.lineTo(-.046,h-.045);
        shape.closePath();
        const slat=new T.ExtrudeGeometry(shape,{depth:.034,bevelEnabled:false});
        k.add(slat,"wood",j%2?0xe3d9c8:timber,x,0,-.017,.012*Math.sin(j));
        if(k.near)for(const y of [.29,.75])k.add(new T.CylinderGeometry(.008,.008,.006,5),"metal",iron,x,y,.017,0,pi/2);
      }
      break;
    }
    case "sign":
      for(const s of [-1,1])plank(s*.24,1.62,0,.71,.058,.052,-s*.73);
      plank(0,.62,0,.096,1.56,.093);
      sign(k,0,1.2,.094);
      break;
    case "wall":
      for(let j=0;j<4;j++)for(let i=0;i<6;i++){
        const x=(i-2.5)*.408+(j%2-.5)*.16;
        k.lump(i%2?0x857c68:0xa39b82,x,j*.208-.045,.06*k.rand(),.33,.18,.32,"stone",k.near?1:0);
      }
      break;
    case "mailbox":
      plank(0,.47,0,.1,1.28,.11);
      plank(0,.99,0,.44,.052,.63);
      plank(0,1.15,0,.37,.29,.55,0,bark);
      for(const s of [-1,1]){
        plank(s*.119,1.345,0,.284,.039,.69,-s*.52);
        plank(0,1.302,s*.276,.26,.092,.03);
      }
      k.box("painted_wood",0x497066,0,1.15,.294,.348,.267,.025);
      k.box("metal",iron,0,1.21,.312,.245,.03,.014);
      k.box("metal",iron,0,1.026,.32,.22,.025,.026);
      k.box("metal",iron,.205,1.282,.15,.018,.33,.023);
      k.box("metal",0xbd3926,.205,1.421,.21,.023,.082,.145);
      k.add(new T.CylinderGeometry(.031,.031,.05,10),"metal",iron,.2,1.12,.15,pi/2);
      break;
    case "lantern":{
      plank(0,1.16,0,.115,2.76,.116,0,bark);
      k.box("metal",iron,.25,2.52,0,.64,.035,.039);
      k.box("metal",iron,.17,2.36,0,.47,.026,.028,.79);
      cap(0,2.61,.094);
      k.add(new T.TorusGeometry(.058,.01,5,12),"metal",iron,.49,2.455,0);
      k.add(new T.SphereGeometry(.04,8,6),"metal",iron,.49,2.38,0);
      for(const s of [-1,1]){
        k.box("metal",iron,.49,1.99+s*.19,0,.304,.032,.304);
        for(const t of [-1,1])k.box("metal",iron,.49+s*.126,1.99,t*.126,.016,.38,.016);
      }
      k.add(new T.ConeGeometry(.253,.18,4),"metal",iron,.49,2.26,0,0,0,pi/4);
      const pane=new T.Mesh(new T.BoxGeometry(.24,.36,.24).translate(.49,1.99,0),glowing);
      pane.userData.shireEmissive="lantern";
      pane.userData.sources=[{x:.49,y:1.99,z:0,nx:0,nz:0}];
      k.group.add(pane);
      break;
    }
    case "laundry":{
      for(const s of [-1,1]){
        plank(2*s,.9,0,.089,2.47,.091);
        plank(2*s,1.89,0,.104,.068,.7);
        cap(2*s,2.19,.105);
      }
      for(let j=0;j<16;j++){
        const x=(j+.5)/4-2;
        plank(x,sag(x),0,.26,.009,.009,Math.atan(x*.096),0xd4b887);
      }
      for(let i=0;i<6;i++){
        const x=(i-2.5)*.57,c=[0x25858c,0xc24e39,0xffeaca,0x8892ad,0xb58740,0x9ca675][i];
        const trousers=i%3===2,shirt=i%3===1;
        const h=trousers?.27:.51+.22*Math.sin(i*4)**2;
        const cloth=new T.PlaneGeometry(.43,h,k.near?8:4,k.near?5:2),p=cloth.attributes.position;
        for(let j=0;j<p.count;j++){
          const u=p.getX(j),v=.5-p.getY(j)/h;
          const neck=shirt?.049*Math.exp(-240*u*u)*(1-v)**5:0;
          const folds=.033*Math.sin(41*u+i)+.068*v*v;
          p.setXYZ(j,u*(1+v*(i%3===0?.39:.06)),sag(x+u)-v*h-neck,folds);
        }
        cloth.computeVertexNormals();
        k.add(cloth,"cloth",c,x,0,0);
        for(const s of [-1,1]){
          plank(x+s*.16,sag(x+s*.16),.018,.027,.118,.035,s*.18);
          if(shirt)k.add(new T.PlaneGeometry(.18,.19,3,3),"cloth",c,x+s*.246,sag(x)-.12,0,s*.37);
          if(trousers){
            const leg=new T.PlaneGeometry(.195,.51,5,4),q=leg.attributes.position;
            for(let j=0;j<q.count;j++){
              const d=.255-q.getY(j),u=q.getX(j)+s*.109;
              q.setXYZ(j,u+s*d*.061,sag(x+u)-h+.038-d,.056+.028*Math.sin(41*u+i+d)+d*.17);
            }
            leg.computeVertexNormals();
            k.add(leg,"cloth",c,x,0,0);
          }
        }
      }
      break;
    }
    case "bench":
      for(const s of [-1,1]){
        for(const t of [-1,1])plank(s*.74,.19,t*.208,.078,.62,.084);
        plank(s*.74,.462,0,.092,.072,.54);
        k.box("wood",bark,s*.74,.73,-.245,.094,.74,.083,0,-.16);
      }
      for(let i=0;i<3;i++){
        plank(0,.53,.19*i-.19,1.95,.052,.18);
        plank(0,.727+i*.14,-.25-i*.023,1.95,.113,.044);
      }
      break;
    case "barrow":
      for(const s of [-1,1]){
        k.box("wood",timber,s*.27,.4,0,.055,.075,1.86,0,.26);
        plank(s*.25,.21,-.29,.071,.55,.068);
        for(let i=0;i<3;i++){
          plank(s*(.31+.034*i),.49+.12*i,.09,.031,.115,1.02,-.23*s);
          plank(0,.49+.12*i,.09+s*.49,.65+i*.064,.114,.033);
        }
      }
      for(let i=-2;i<=2;i++)plank(.127*i,.42,.09,.118,.049,1);
      k.add(new T.TorusGeometry(.234,.04,6,18),"metal",iron,0,.26,.74,0,0,pi/2);
      for(let i=0;i<6;i++)k.box("wood",bark,0,.26,.74,.046,.48,.03,0,i*pi/6);
      plank(0,.26,.74,.64,.076,.07);
      break;
    case "barrel":{
      const radius=(y:number)=>.36-.26*(y-.46)**2;
      const profile=Array.from({length:9},(_,j)=>new T.Vector2(radius(j*.115),j*.115));
      profile.unshift(new T.Vector2(.273,0));
      profile.push(new T.Vector2(.273,.92));
      for(let i=0;i<16;i++){
        const g=new T.LatheGeometry(profile,2,i*pi/8,pi/8-.006);
        const uv=g.attributes.uv;
        for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getY(j)*.49,(i+uv.getX(j))*.066);
        k.add(g,"wood",i%3?timber:0xe2c8af,0,0,0);
      }
      for(const y of [.092,.33,.59,.828])
        k.add(new T.CylinderGeometry(radius(y+.022)+.005,radius(y-.022)+.005,.044,32,1,true),"metal",iron,0,y,0);
      for(const y of [.045,.875])k.add(new T.CylinderGeometry(.308,.308,.025,32),"wood",bark,0,y,0);
      break;
    }
    case "crates":
      for(let i=0;i<2;i++){
        const x=i*.066;
        for(const s of [-1,1]){
          for(const t of [-1,1])plank(x+s*.32,.21+i*.43,t*.22,.07,.433,.07,0,bark);
          for(let j=0;j<4;j++){
            plank(x,.06+j*.106+i*.43,s*.27,.74,.09,.029);
            plank(x+s*.365,.06+j*.106+i*.43,0,.03,.09,.56);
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
  const w=kind==="gate"?1.65:kind==="fence"?2.96:2.54;
  const h=1;
  let map=null;
  if(typeof document!=="undefined"){
    const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
    const c=canvas.getContext("2d")!;
    c.fillStyle="#63482e";
    if(kind==="fence" || kind==="gate"){
      c.fillRect(0,91,128,8);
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
    if(lod===2 && !kind.endsWith("tree") && !["flowers","hedge","reeds","vegetables","lantern","laundry"].includes(kind))proto=distant(kind);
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
const halfTurn=new T.Matrix4().makeRotationY(pi);
export class ShireBatches {
  group=new T.Group();

  private coverage=new T.Color();
  private batches=new Map<T.Mesh,T.InstancedMesh>();
  private frusta=[new T.Frustum(),new T.Frustum()];

  update(roots:T.Object3D[],x:number,z:number,clock:number,camera?:T.Camera,rig?:T.Object3D){
    wind.value=clock;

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
      const bands=kind==="willow-tree"?willowBands:kind==="hedge"?hedgeBands:null;
      const choice=bands?modelChoice(d,bands,root.userData.tier):null;
      const lod=choice?.tier??stableRangeLod(d,[near,mid,far],typeof root.userData.tier==="number"?root.userData.tier:-2,4);
      if(root.userData.tier!==lod){
        // Choose the outward hedge face once so moving a section keeps
        // its orientation through both LOD passes, raycasts and breakage.
        if(kind==="hedge" && lod>=0)root.userData.reverseHedge??=
          Math.sin(1.31*root.position.x+1.48*root.position.z+.63)<0;
        root.userData.tier=lod;
        root.clear();
        if(kind==="lantern" || root.userData.objectId==="shire-bag-gate-left"){
          root.userData.shirePanes=[];
          if(lod>=0){
            let fixtures=sceneryModel(kind,lod);
            if(kind==="gate"){
              const lamp=new Kit(lod);
              wallLamp(lamp,-.825,1.39,0);
              fixtures=lamp.finish();
              root.add(fixtures);
            }
            root.userData.shirePanes=fixtures.children.filter(o=>o.userData.shireEmissive);
          }
        }
        if(lod>=0)for(const part of sceneryModel(kind,lod).children){
          const proxy=new T.Mesh((part as T.Mesh).geometry,collider);
          proxy.userData.debrisMaterial=(part as T.Mesh).material;
          proxy.position.copy(part.position);
          if(root.userData.reverseHedge)proxy.rotation.y=pi;
          root.add(proxy);
        }
      }
      if(lod<0)continue;
      if(root.matrixAutoUpdate)root.updateMatrix();
      const passes=choice && choice.mix>0 && choice.next>=0?2:1;
      for(let pass=0;pass<passes;pass++){
        const tier=choice?(pass?choice.next:choice.level):lod;
        if(choice)this.coverage.setRGB(pass?0:choice.mix,pass?choice.mix:1,kind==="hedge"?1:0);
        const parts=sceneryModel(kind,tier).children as T.Mesh<T.BufferGeometry,T.Material>[];
        for(const part of parts){
          scratch.multiplyMatrices(root.matrix,part.matrix);
          if(root.userData.reverseHedge)scratch.multiply(halfTurn);
          if(views){
            if(!part.geometry.boundingSphere)part.geometry.computeBoundingSphere();
            sphere.copy(part.geometry.boundingSphere!).applyMatrix4(scratch);
            sphere.radius+=.35;
            if(!this.frusta[0].intersectsSphere(sphere) && (views===1 || !this.frusta[1].intersectsSphere(sphere)))continue;
          }
          let batch=this.batches.get(part);
          if(!batch || batch.count===batch.instanceMatrix.count){
            const material=batch?.material??(choice?batchFade(part.material):part.material);
            const next=new T.InstancedMesh(part.geometry,material,batch?batch.count*2:16);
            if(choice){
              next.instanceColor=new T.InstancedBufferAttribute(new Float32Array(next.instanceMatrix.count*3),3);
              next.instanceColor.setUsage(T.DynamicDrawUsage);
              if(batch)next.instanceColor.array.set(batch.instanceColor!.array);
            }
            if(part.userData.shireEmissive)next.userData.shireEmissive=part.userData.shireEmissive;
            next.instanceMatrix.setUsage(T.DynamicDrawUsage);
            next.count=batch?.count??0;
            if(batch){
              next.instanceMatrix.array.set(batch.instanceMatrix.array);
              this.group.remove(batch);batch.dispose();
            }
            batch=next;batch.receiveShadow=true;
            this.group.add(batch);this.batches.set(part,batch);
          }
          if(choice)batch.setColorAt(batch.count,this.coverage);
          batch.setMatrixAt(batch.count++,scratch);
        }
      }
    }
    for(const batch of this.batches.values()){
      batch.visible=batch.count>0;
      if(batch.visible){
        batch.instanceMatrix.needsUpdate=true;
        if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
        batch.computeBoundingSphere();
      }
    }
  }
}

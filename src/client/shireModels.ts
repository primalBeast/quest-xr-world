import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bag, bridge, deckHeight, doorColors, holes, homeWidth, shirePosts, inn, mill, tiers } from "../shared/shire.ts";

const oak=0x623c24, dark=0x38251c, plaster=0xf0c987, brick=0xa6573c, rock=0x918677, gold=0xe7ae47;
const pi=Math.PI;
export type Finish="wood"|"stone"|"turf"|"glass"|"metal"|"thatch";
const finishes=new Map<Finish,T.MeshStandardMaterial>();
function finish(kind:Finish){
  let mat=finishes.get(kind);
  if(mat)return mat;
  mat=new T.MeshStandardMaterial({vertexColors:true,roughness:kind==="metal"?.29:kind==="wood"?.74:.96,
    metalness:kind==="metal"?.68:0,emissive:kind==="glass"?0xff8d23:0,emissiveIntensity:.48});
  if(typeof document!=="undefined" && kind!=="glass" && kind!=="metal"){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#eee";ctx.fillRect(0,0,256,256);
    let seed=43;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<13000;i++){
      const x=rand()*256,y=rand()*256;
      const len=kind==="wood"?rand()*74:kind==="thatch"?rand()*41:kind==="turf"?rand()*9:rand()*3;
      ctx.strokeStyle=rand()>.38?"#2414002b":"#ffffff70";
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.quadraticCurveTo(x+rand()*4-2,y+len*.5,x+rand()*3-1.5,y+len);ctx.stroke();
    }
    mat.map=mat.bumpMap=new T.CanvasTexture(canvas);
    mat.map.wrapS=mat.map.wrapT=T.RepeatWrapping;
    mat.bumpScale=kind==="wood"?.045:.13;
  }
  finishes.set(kind,mat);
  return mat;
}

// Bake the static pieces into one indexed draw per finish. Moving assemblies
// keep their own pivot. Cached prototypes share geometry across scene rebuilds.
export class Kit {
  group=new T.Group();
  bins=new Map<Finish,T.BufferGeometry[]>();
  get near(){return this.lod===0;}
  get detail(){return this.lod<2;}
  constructor(readonly lod:number){}
  add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x,y,z);
    const count=g.attributes.position.count;
    if(!g.index)g.setIndex(Array.from({length:count},(_,i)=>i));
    const tint=new T.Color(c).multiplyScalar(.91+.09*Math.sin(x*37+y*73+z*29));
    const colors=new Float32Array(3*count);
    for(let i=0;i<count;i++)tint.toArray(colors,i*3);
    g.setAttribute("color",new T.BufferAttribute(colors,3));
    if(!this.bins.has(k))this.bins.set(k,[]);
    this.bins.get(k)!.push(g);
  }
  box(k:Finish,c:number,x:number,y:number,z:number,w:number,h:number,d:number,rz=0,rx=0){
    this.add(new T.BoxGeometry(w,h,d),k,c,x,y,z,rz,rx);
  }
  disk(k:Finish,c:number,x:number,y:number,z:number,r:number,d:number){
    this.add(new T.CylinderGeometry(r,r,d,this.near?40:20),k,c,x,y,z,0,pi/2);
  }
  ring(k:Finish,c:number,x:number,y:number,z:number,r:number,t:number,arc=2*pi){
    this.add(new T.TorusGeometry(r,t,this.near?8:5,this.near?40:20,arc),k,c,x,y,z);
  }
  material(kind:Finish){return finish(kind);}
  finish(){
    for(const [kind,parts] of this.bins){
      const mesh=new T.Mesh(mergeGeometries(parts),this.material(kind));
      mesh.castShadow=this.detail && kind!=="glass";
      mesh.receiveShadow=true;
      this.group.add(mesh);
    }
    return this.group;
  }
}

function windowPane(k:Kit,x:number,y:number,z:number,r:number){
  k.disk("wood",dark,x,y,z,r+.1,.14);
  k.disk("glass",0xe19f51,x,y,z+.08,r,.03);
  if(!k.detail)return;
  k.ring("wood",oak,x,y,z+.1,r,.065);
  for(const t of [-.36,.36]){
    k.box("wood",dark,x+r*t,y,z+.12,.036,1.88*r,.04);
    k.box("wood",dark,x,y+r*t,z+.13,1.88*r,.036,.04);
  }
  k.box("stone",rock,x,y-r-.06,z+.08,2*r+.28,.1,.32);
}

function chimney(k:Kit,x:number,y:number,z:number,c=brick){
  k.box("stone",c,x,y-1.6,z,.66,3.2,.65);
  if(k.detail){
    for(let j=0;j<10;j++){
      const n=j%2?2:3;
      for(let i=0;i<n;i++)k.box("stone",c,x+((i+.5)/n-.5)*.72,y-.18-j*.21,z,.72/n-.012,.197,.71);
    }
    k.box("stone",rock,x,y-.21,z,.81,.1,.8);
    k.box("stone",c,x,y,z,.9,.16,.9);
    k.add(new T.CylinderGeometry(.19,.24,.38,12),"stone",brick,x,y+.24,z);
    k.add(new T.CircleGeometry(.16,12),"stone",0x211916,x,y+.435,z,0,-pi/2);
    if(!k.near)return;
    const smoke=new T.Group();smoke.name="smoke";smoke.position.set(x,y+.45,z);
    for(let i=0;i<4;i++){
      const puff=new T.Sprite(mist());
      smoke.add(puff);
    }
    k.group.add(smoke);
  }
}

let haze:T.SpriteMaterial;
function mist(){
  if(haze)return haze;
  if(typeof document==="undefined")return new T.SpriteMaterial();
  const canvas=document.createElement("canvas");canvas.width=canvas.height=64;
  const ctx=canvas.getContext("2d")!,g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,"#eee9db");g.addColorStop(1,"#eee9db00");ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  return haze=new T.SpriteMaterial({map:new T.CanvasTexture(canvas),transparent:true,opacity:.24,depthWrite:false});
}

export function sign(k:Kit,x:number,y:number,z:number,innSign=false){
  const canvas=typeof document==="undefined"?null:document.createElement("canvas");
  if(canvas){
  canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle=innSign?"#124330":"#ddbf89";ctx.fillRect(0,0,512,256);
  ctx.fillStyle=ctx.strokeStyle=innSign?"#ffda73":"#452119";
  ctx.lineWidth=7;ctx.strokeRect(10,10,492,236);
  ctx.textAlign="center";ctx.font="bold 53px Georgia,serif";
  ctx.fillText(innSign?"GREEN DRAGON":"NO ADMITTANCE",256,116,460);
  ctx.font="italic bold 39px Georgia,serif";
  ctx.fillText(innSign?"✦   INN   ✦":"Except on Party Business",256,185,460);
  }
  const map=canvas?new T.CanvasTexture(canvas):null;if(map)map.colorSpace=T.SRGBColorSpace;
  const w=innSign?1.62:1.05;
  k.box("wood",dark,x,y,z,w+.08,w*.5+.08,.09);
  const plaque=new T.Mesh(new T.PlaneGeometry(w,w/2),new T.MeshStandardMaterial({map}));
  plaque.position.set(x,y,z+.05);k.group.add(plaque);
}

// Small folded leaves, drooping ivy and seed heads soften the cut edge of
// the turf. These share the roof batch and have no independent scene nodes.
function planting(k:Kit,w:number,hero:boolean){
  const pos:number[]=[],uv:number[]=[],rgb:number[]=[],idx:number[]=[];
  let seed=93;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function leaf(x:number,y:number,z:number,a:number,r:number,color:number){
    const i=pos.length/3,dx=r*Math.sin(a),dy=r*Math.cos(a);
    pos.push(x,y,z,x+.4*dx-.26*dy,y+.4*dy+.26*dx,z+.05,x+dx,y+dy,z+.07,x+.4*dx+.26*dy,y+.4*dy-.26*dx,z+.04);
    uv.push(0,0,0,1,1,1,1,0);
    const tint=new T.Color(color).multiplyScalar(.45+rand());
    for(let j=0;j<4;j++)rgb.push(tint.r,tint.g,tint.b);
    idx.push(i,i+2,i+1,i,i+3,i+2);
  }
  for(let j=0;j<w*140;j++){
    const x=w*(rand()*2-1),u=Math.abs(x)/(w+1.85);
    const y=3.12-4.8*u**6+.1*Math.cos(x*1.4);
    leaf(x,y-.04,.59+.14*Math.sin(x*2)+1.4*u**5,rand()-.5,.04+.18*rand(),0x83a83c);
  }
  for(const side of [-1,1]){
    for(const centre of hero?[3.18,w-.29]:[w-.3]){
      for(let j=0;j<18;j++){
        const start=centre+.92*(rand()-.5),l=rand()*2.6;
        for(let d=0;d<l;d+=.049){
          const x=side*(start+.13*Math.sin(j+d*4));
          leaf(x,2.79-d,.78+.23*rand()+.52*(centre/w)**8,pi+rand()*2.9-1.45,.13+rand()*.19,0x427024);
        }
      }
    }
    for(let j=0;j<w*38;j++){
      const x=side*(1.65+rand()*(w-.9)),z=.45+rand()*1.07;
      const height=.22+.48*rand();
      for(let i=0;i<5;i++)leaf(x,0,z,rand()*2-1,height*(.76+rand()*.3),0x638b26);
      if(rand()>.36)continue;
      for(let i=0;i<6;i++)leaf(x,height*.76,z,i*pi/3,.068,j%3===0?0xffc441:j%3===1?0xf38998:0xf8ece3);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
  g.setIndex(idx);g.computeVertexNormals();
  k.bins.get("turf")!.push(g);
}

function smial(k:Kit,id:string){
  const hero=id===bag.id,i=holes.findIndex(h=>h.id===id)+1;
  const color=doorColors[i%6],w=homeWidth(id);
  // Rounded sod shell with a cut face, drooping eaves and buried side toes.
  const cols=k.near?42:20,rows=k.near?18:9;
  const cap=new T.PlaneGeometry(1,1,cols,rows),p=cap.attributes.position;
  for(let j=0;j<=rows;j++)for(let a=0;a<=cols;a++){
    const u=2*a/cols-1,v=j/rows,side=Math.abs(u);
    const x=u*(w+1.85),z=.59-v*9+.14*Math.sin(x*2)+1.4*side**5;
    const y=3.12+1.18*Math.sin(pi*v)-4.8*side**6-.52*v**4+.1*Math.cos(x*1.4+v*4);
    p.setXYZ(j*(cols+1)+a,x,y,z);
    cap.attributes.uv.setXY(j*(cols+1)+a,x/2,z/2);
  }
  const indices=cap.index!.array;
  for(let a=0;a<indices.length;a+=3)[indices[a],indices[a+1]]=[indices[a+1],indices[a]];
  cap.computeVertexNormals();
  k.add(cap,"turf",0x699238,0,0,0);
  // Close the exposed lip down to the plaster.
  const lip=new T.PlaneGeometry(1,1,cols,1);
  for(let a=0;a<=cols;a++)for(let j=0;j<2;j++)
    lip.attributes.position.setXYZ(a+j*(cols+1),p.getX(a),p.getY(a)-j*(.46+.11*Math.sin(a)),p.getZ(a)-j*.15);
  lip.computeVertexNormals();k.add(lip,"turf",0x577e2a,0,0,0);
  if(k.near)planting(k,w,hero);
  // Return the sod around the ends of the retaining wall into the garden.
  for(const s of [-1,1]){
    const side=new T.PlaneGeometry(1,1,10,8);
    for(let j=0;j<=8;j++)for(let a=0;a<=10;a++){
      const v=j/8,u=(s===1?a:10-a)/10;
      const x=w-.78+u*2.63;
      const y=3.08-4.8*(x/(w+1.85))**6;
      side.attributes.position.setXYZ(j*11+a,s*(x-.33*v),y-(y+.35)*v,.23+u+v*(1.05+u)+.17*Math.sin(v*6+u));
    }
    side.computeVertexNormals();k.add(side,"turf",0x618432,0,0,0);
  }
  k.box("stone",hero?plaster:[0xdfbd87,0xc58b62,0xe3ce9e][i%3],0,1.23,-1.45,w*2-1,3.1,3);
  k.box("wood",dark,0,2.72,.12,w*2-1.2,.21,.42);
  k.disk("wood",dark,0,1.29,.11,1.23,.17);
  k.disk("wood",k.detail?dark:color,0,1.29,.213,1.032,.06);
  k.ring("wood",oak,0,1.29,.23,1.145,.087);
  if(k.detail){
    k.ring("wood",dark,0,1.29,.3,1.218,.046,pi);
    for(const s of [-1,1])for(let t=0;t<11;t++){
      const a=pi*(t+.5)/11;
      const r=hero?.575:.675;
      k.box("stone",brick,s*2.2+r*Math.cos(a),1.53+r*Math.sin(a),.13,.19,r*.27,.25,a);
    }
    for(let a=0;a<25;a++){
      const t=(a+.5)*pi/25;
      k.box("stone",a%4?brick:0xbd744a,1.325*Math.cos(t),1.29+1.325*Math.sin(t),.195,.24,.153,.29,t);
    }
    for(let a=-6;a<=6;a++){
      const x=a*.156;
      k.box("wood",color,x,1.29,.25,.143,2*Math.sqrt(1-x*x),.045);
    }
    k.disk("metal",dark,0,1.29,.29,.12,.05);
    k.add(new T.SphereGeometry(.086,12,8),"metal",gold,0,1.29,.39);
    if(k.near)for(let a=-5;a<=5;a++)for(const s of [-1,1])
      k.disk("metal",dark,a*.156,1.29+s*.43,.28,.017,.02);
    k.box("metal",gold,.72,1.2,.28,.095,.19,.03);
    k.disk("metal",dark,.72,1.22,.304,.024,.02);
    k.box("metal",dark,.72,1.18,.306,.022,.065,.01);
    for(const s of [-1,1]){

      k.box("wood",dark,s*1.75,2.47,.21,.12,.66,.24,-s*.79);

      for(let j=0;j<3;j++)for(let a=0;a<Math.floor((w-1)*2);a++)
        k.box("stone",rock,s*(1.27+.5*a+.1*(j%2)),.1+.22*j,.15,.486,.208,.28);
    }
    for(let n=0;n<3;n++)k.box("stone",0xb0a28a,.04*Math.sin(n),.13-.07*n,.48+.48*n,1.72+.13*n,.22,.56,.012*n);
  }
  for(const s of [-1,1]){
    if(i%3===1 && s===-1)continue;
    windowPane(k,s*2.2,1.53,.17,hero?.39:.49);
    if(hero || i%3===0)windowPane(k,s*(hero?4.8:3.74),1.4,.17,.59);
  }
  chimney(k,-w*.52,5.32,-3.6);
  if(hero){
    chimney(k,4.3,5,-2.5);

  }
}

function wing(k:Kit,x:number,z:number,w:number,d:number,h:number,slate=false){
  const rise=slate?3.8:w*.38,front=z+d/2;
  k.box("stone",plaster,x,h/2,z,w,h,d);
  k.box("stone",rock,x,.39,z,w+.25,1.27,d+.25);
  const gable=new T.Shape();
  gable.moveTo(-w/2,0);gable.lineTo(w/2,0);gable.lineTo(0,rise);gable.closePath();
  k.add(new T.ExtrudeGeometry(gable,{depth:d,bevelEnabled:false}),"stone",plaster,x,h,z-d/2);
  const slope=Math.atan2(rise,w/2),length=Math.hypot(rise,w/2);
  const roof=slate?"stone":"thatch",c=slate?0x47505c:0xaf8150;
  for(const s of [-1,1]){
    k.box(roof,c,x+s*w*.25,h+rise*.5,z,length+1.2,slate?.26:.68,d+1.55,-s*slope);
    if(k.detail){
      const courses=slate?14:8;
      for(let j=0;j<courses;j++){
        const u=(j+.5)/courses;
        k.box(roof,c,x+s*(w*.5+.58)*u,h+rise-(rise+.47)*u+(slate?.2:.43),z,
          (length+.82)/courses+.1,slate?.09:.21,d+1.63,-s*slope-.067*s);
      }
      k.box("wood",dark,x+s*w*.25,h+rise*.5,front+.22,length+.43,.24,.3,-s*slope);
      for(let j=0;j<5;j++){
        const zz=z+d*(j/4-.5);
        if(!slate || (j>0 && j<4))k.box("wood",oak,x+s*w*.5,h*.5,zz,.22,h,.23);
        if(j<4){
          k.box("wood",dark,x+s*w*.5,h-.62,zz+d/8,.19,1.58,.14,0,j%2?.77:-.77);
          k.box("glass",0xffb054,x+s*(w*.5+.015),1.86,zz+d/8,.08,1.1,1.02);
          k.box("wood",dark,x+s*(w*.5+.055),1.86,zz+d/8,.09,1.22,.075);
        }
      }
    }
  }
  if(k.near){
    for(const s of [-1,1])for(let i=0;i<32;i++){
      const u=(i+.5)/32;
      const y=h+rise-(rise+.47)*u+(slate?.11:.28);
      const px=x+s*(w*.5+.58)*u;
      if(!slate)k.box("thatch",0x9e7444,px,y,front+.81,.19,.43+.16*Math.sin(83*i),.14,-s*slope);
      if(i%4===0)k.box("wood",dark,x,h+rise+.39,z+(u-.5)*d,.66,.51,.1);
    }
    if(slate)for(let j=0;j<7;j++)for(let i=0;i<14;i++)
      k.box("stone",rock,x+(i-6.5)*.565,.24+j*.36,z-d/2,.55,.348,.18);
  }
  k.box("wood",dark,x,h+rise+.38,z,.48,.4,d+1.87);
  for(const y of [1,h,...(slate?[3.3]:[])])k.box("wood",dark,x,y,z,w+.26,.18,d+.27);
  for(const s of [-1,1]){
    windowPane(k,x+s*w*.31,1.88,front+.08,.61);
    if(slate)windowPane(k,x+s*w*.31,4.6,front+.08,.55);
  }
  if(!k.detail)return;
  for(let j=-3;j<=3;j++){
    const top=h+rise*(1-Math.abs(j)/3);
    k.box("wood",oak,x+w*j/6,(h+top)/2,front+.1,.15,top-h+.1,.2);
    if(j!==0 && Math.abs(j)!==2)k.box("wood",dark,x+w*j/6,h/2,front+.08,.22,h,.24);
    if(Math.abs(j)===2)k.box("wood",oak,x+w*j/6,h-.44,front+.1,.13,1.32,.15,j*.43);
  }
  if(k.near)for(let j=0;j<4;j++)for(let i=0;i<Math.floor(w/.52);i++)
    k.box("stone",rock,x-w/2+.25+i*.52+.12*(j%2),.11+.245*j,front+.13,.506,.23,.14);
  for(let i=-4;i<=4;i++)k.box("wood",slate?oak:0x4d4226,x+i*.17,1.28,front+.23,.164,2.5,.15);
  for(const y of [.35,2.18])k.box("metal",dark,x,y,front+.32,1.6,.095,.06);
  k.ring("metal",gold,x+.45,1.16,front+.36,.11,.024);
}

function tavern(k:Kit){
  wing(k,0,-.6,10,7.4,3.45);
  for(const s of [-1,1]){
    wing(k,s*8.25,.35,6.4,8.8,3.1);
    chimney(k,s*6.7,7.04,-.8,rock);
  }
  windowPane(k,0,4.74,3.25,.69);
  k.box("stone",rock,0,.04,5.35,22,.34,3.5);
  k.box("thatch",0x936a40,0,3.02,4.39,5,.42,3.03,0,.23);
  for(const s of [-1,1]){

    k.box("wood",oak,s*1.68,2.33,5.45,.15,1.08,.17,s*.78);
    if(k.detail){
      k.box("metal",dark,s*1.66,2,5.47,.32,.57,.3);
      k.box("glass",gold,s*1.66,2,5.47,.34,.41,.32);
    }
  }
  if(!k.detail)return;
  for(let j=0;j<4;j++)for(let i=0;i<24;i++)
    k.box("stone",rock,-10.6+i*.92+.09*(j%2),.2,4.4+j*.78,.906,.085,.759);
  for(let i=0;i<27;i++)k.box("stone",rock,-10.4+i*.8,-.47,7,.786,1.48,.49);
  k.box("metal",dark,2.08,3.14,6,.096,.12,1.86);
  k.box("metal",dark,2.08,3.14,6.9,1.8,.1,.1);
  for(const s of [-1,1])k.ring("metal",dark,2.08+s*.54,2.98,6.9,.14,.028);
  sign(k,2.08,2.43,6.9,true);
}

function watermill(k:Kit){
  wing(k,0,0,8.2,7.6,6,true);
  chimney(k,-2.2,9.82,-2);
  if(k.detail){
    // Mill yard loading doors on the dry side and braced axle bearings.
    for(let j=-5;j<=5;j++)k.box("wood",oak,j*.18,1.32,-3.97,.173,2.7,.13);
    for(const y of [.38,2.26])k.box("metal",dark,0,y,-4.04,2,.1,.09);
    for(const s of [-1,1]){
      k.box("wood",oak,s*1.12,1.36,-3.98,.26,2.75,.26);
      k.box("wood",oak,s*1.1,.24,4.38,.24,2.66,.38,-s*.69);
    }
    k.box("wood",dark,0,2.81,-3.98,2.62,.24,.36);
  }
  k.box("wood",dark,0,6.2,5.33,.28,.32,3.6);
  k.box("wood",oak,0,5.51,4.6,.2,2.15,.2,0,.78);
  k.disk("metal",dark,0,6,6.82,.28,.19);
  k.box("wood",0xb39b62,0,4.65,6.86,.04,2.65,.04);
  k.ring("metal",dark,0,3.2,6.86,.16,.039);
  for(let j=0;j<3;j++){
    k.box("wood",oak,3.95+j*.59,1.87,5.28,.58,.19,6,0,.13);
    if(j!==1)k.box("wood",dark,3.95+j*.59,2.11,5.28,.14,.5,6,0,.13);
  }
  for(const z of [4.25,7.54])k.box("wood",dark,4.47,.15,z,.27,3.3,.27);
  const wheel=new Kit(k.lod);
  for(const s of [-1,1]){
    wheel.ring("wood",dark,0,0,s*.52,2.36,.139);
    wheel.ring("wood",oak,0,0,s*.52,2.07,.091);
    for(let i=0;i<6;i++)wheel.box("wood",oak,0,0,s*.52,.16,4.7,.16,i*pi/6);
  }
  for(let i=0;i<24;i++){
    const a=i*pi/12;
    wheel.box("wood",0x89603b,2.4*Math.cos(a),2.4*Math.sin(a),0,.48,.09,1.38,a);
    if(k.near)wheel.disk("metal",dark,2.34*Math.cos(a),2.34*Math.sin(a),.68,.07,.08);
  }
  wheel.disk("wood",dark,0,0,-.94,.29,3.62);
  wheel.disk("metal",rock,0,0,.75,.42,.18);
  const rotor=wheel.finish();rotor.name="wheel";rotor.position.set(0,1.02,6.54);
  k.group.add(rotor);
}

// Extrude a continuous spandrel above both open semicircular waterways.
// Model profile X runs along world Z, centred on the pier.
function viaduct(k:Kit){
  const profile=new T.Shape();
  profile.moveTo(-8,-2);
  for(const mid of [-3,3]){
    profile.lineTo(mid-2.5,-2);
    profile.lineTo(mid-2.5,-.63);
    profile.absarc(mid,-.63,2.5,pi,0,true);
    profile.lineTo(mid+2.5,-2);
  }
  profile.lineTo(8,-2);
  for(let i=16;i>=-16;i--)profile.lineTo(i/2,deckHeight(i/2)-.09);
  profile.closePath();
  k.add(new T.ExtrudeGeometry(profile,{depth:4,bevelEnabled:false,curveSegments:16}),"stone",0x81796a,2,0,0,0,0,-pi/2);
  for(const s of [-1,1]){
    k.box("stone",rock,s*2,.01,0,1.04,3.12,1.04,0,0);
    k.add(new T.ConeGeometry(.8,.57,4),"stone",rock,s*2,1.81,0);
    if(k.detail)for(const mid of [-3,3])for(let i=0;i<29;i++){
      const a=(i+.5)*pi/29;
      k.box("stone",0xb2a896,s*2,-.63+2.69*Math.sin(a),mid+2.69*Math.cos(a),.28,.282,.4,0,-a);
    }
  }
  const n=k.near?40:20,d=16/n;
  for(let i=0;i<n;i++){
    const z=-8+(i+.5)*d,y=deckHeight(z),a=Math.atan(2.9*z/64);
    k.box("stone",0xb69a79,0,y-.095,z,3.74,.18,d*1.08,0,a);
    for(const s of [-1,1]){
      k.box("stone",rock,s*1.87,y+.24,z,.37,.72,d*1.033,0,a);
      if(k.detail)k.box("stone",0xb6a892,s*1.87,y+.64,z,.48,.14,d*1.02,0,a);
    }
    if(k.near)for(let j=-4;j<=4;j++)
      k.box("stone",0xad9981,j*.36+.045*(i%2),y-.017,z,.35,.055,d-.012,0,a);
  }
}

const cache=new Map<string,T.Group>();
export function shireTier(id:string,lod:number){
  const key=id+"/"+lod;
  let proto=cache.get(key);
  if(!proto){
    const k=new Kit(lod);
    if(id===bridge.id)viaduct(k);
    else if(id===inn.id)tavern(k);
    else if(id===mill.id)watermill(k);
    else smial(k,id);
    proto=k.finish();cache.set(key,proto);
  }
  return proto.clone();
}

const postGeometry=new T.BoxGeometry();
const woodPost=new T.MeshStandardMaterial({color:oak,roughness:.82});
const stonePost=new T.MeshStandardMaterial({color:rock,roughness:.93});
export function shireModel(id:string){
  const root=new T.Group();
  const masonry=id===bridge.id;
  const posts=new T.InstancedMesh(postGeometry,masonry?stonePost:woodPost,4);
  posts.castShadow=posts.receiveShadow=true;
  const supports=shirePosts(id).map(({x,y,z,height})=>new T.Matrix4()
    .makeScale(masonry?.52:.22,height,masonry?.64:.28).setPosition(x,y,z));
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach((matrix,i)=>{
      if(!(mask & (1<<i)))posts.setMatrixAt(posts.count++,matrix);
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  let current=-2, wheel:T.Object3D|undefined;
  const chimneys:T.Object3D[]=[];
  root.add(posts);
  let level:T.Group|undefined;
  function tick(_:number,time:number,x:number,z:number){
    const distance=Math.hypot(root.position.x-x,root.position.z-z);
    const lod=tiers.findIndex(radius=>distance<radius);
    if(lod!==current){
      if(level)root.remove(level);
      root.visible=lod>=0;
      current=lod;chimneys.length=0;wheel=undefined;
      if(lod>=0){
        level=shireTier(id,lod);
        root.add(level);
        wheel=level.getObjectByName("wheel");
        level.traverse(o=>{
          if(o.name==="smoke")chimneys.push(o);
          if(o instanceof T.Sprite)o.raycast=()=>{};
        });
      }
    }
    if(wheel)wheel.rotation.z=time*.29;
    for(const ch of chimneys)ch.children.forEach((p,i)=>{
      const f=(time*.23+i*.25+Math.abs(root.position.x%7))%1;
      p.position.set(f*f*1.4+.12*Math.sin(time+f*6),f*3.1,0);
      p.scale.setScalar((.28+1.67*f)*(1-f**6));
    });
  }
  return {root,tick};
}

import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SHIRE_X, SHIRE_Z, WATER_Y, walks, footpaths, buildings, inn, mill, bridge, homeWidth } from "../shared/shire.ts";
import { card, foliage } from "./shirePlants.ts";

// Index the same Catmull-Rom lanes as the terrain mask at quarter-metre resolution.
function clearances(){
  const mask=new Uint8Array(1024*1024);
  for(const [i,path] of [...walks,...footpaths].entries()){
    const curve=new T.CatmullRomCurve3(path.map(([x,z])=>new T.Vector3(x,0,z)));
    const radius=i===0?8:i<walks.length?6:3;
    for(const p of curve.getSpacedPoints(Math.ceil(curve.getLength()*4))){
      for(let x=-radius;x<=radius;x++)for(let z=-radius;z<=radius;z++){
        if(x*x+z*z<=radius*radius)mask[512+Math.round(p.x*4)+x+1024*(512+Math.round(p.z*4)+z)]=1;
      }
    }
  }
  for(const h of buildings){
    if(h===bridge)continue;
    const width=h===inn?10:h===mill?5:homeWidth(h.id)*h.scale;
    for(let z=-20;z<=(h===inn || h===mill?24:4);z++){
      const base=512+h.x*4+1024*(512+h.z*4+z);
      mask.fill(1,base-Math.floor(4*width),base+Math.ceil(4*width));
    }
  }
  return mask;
}

export class ShireLawn {
  private mask=clearances();
  // Reuse samples in the overlapping part of successive 2 m steps.
  private heights=new Float32Array(96*96);
  private keys=new Int32Array(96*96);
  private cx=Infinity;
  private cz=Infinity;
  readonly mesh:T.InstancedMesh;
  constructor(){
    const tuft=card("grass",.56,.31).translate(0,.105,0);
    tuft.setAttribute("color",new T.Float32BufferAttribute(new Float32Array(12).fill(1),3));
    const g=mergeGeometries([tuft,tuft.clone().rotateY(Math.PI/2)]);
    this.mesh=new T.InstancedMesh(g,foliage(true),96*96);
    this.mesh.receiveShadow=true;
    this.mesh.position.set(SHIRE_X,0,SHIRE_Z);
  }
  update(x:number,z:number,height:(x:number,z:number)=>number,dirty=false){
    const cx=Math.round((x-SHIRE_X)/2)*2,cz=Math.round((z-SHIRE_Z)/2)*2;
    if(!dirty && cx===this.cx && cz===this.cz)return;
    this.cx=cx;this.cz=cz;
    const m=this.mesh,mat=new T.Matrix4(),color=new T.Color(),scale=new T.Vector3();
    m.count=0;
    if(dirty)this.keys.fill(0);
    if(Math.abs(cx)>130 || cz< -115 || cz>92){
      m.visible=false;
      return;
    }
    for(let j=-48;j<48;j++)for(let i=-48;i<48;i++){
      if(i*i+j*j>48*48)continue;
      const u=cx*2+i,v=cz*2+j;
      let seed=Math.imul(u,73856093)^Math.imul(v,19349663);
      const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const a=(u+rand())*.5,b=(v+rand())*.5;
      if(Math.abs(a)>104 || b< -89 || b>66 || this.mask[512+Math.round(a*4)+1024*(512+Math.round(b*4))])continue;
      const key=(u+256)*512+v+256,slot=((u+288)%96)*96+(v+288)%96;
      if(this.keys[slot]!==key){
        this.heights[slot]=height(a+SHIRE_X,b+SHIRE_Z);
        this.keys[slot]=key;
      }
      const y=this.heights[slot];
      if(y<WATER_Y+.08)continue;
      const size=.55+.84*rand();
      mat.makeRotationY(rand()*Math.PI).scale(scale.set(size,size*(.56+.68*rand()),size)).setPosition(a,y,b);
      m.setMatrixAt(m.count,mat);
      m.setColorAt(m.count++,color.setRGB(1.06+rand()*.57,1.06+rand()*.46,.7+rand()*.36));
    }
    m.visible=m.count>0;
    m.instanceMatrix.needsUpdate=true;
    if(m.instanceColor)m.instanceColor.needsUpdate=true;
    m.computeBoundingSphere();
  }
}

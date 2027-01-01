import * as T from "three";
import { lodChoice, stableRangeLod, type LodBand } from "../shared/lod.ts";
import { ranges } from "../shared/erebor.ts";
import { advanceCrossfade, crossfadeLevel } from "./lod.ts";

type Pattern="granite"|"stone"|"pine"|"shingle"|"scale"|"leather"|"foam";
const textures=new Map<Pattern,ReturnType<typeof generate>>();
function generate(kind:Pattern){
  const n=256,albedo=new Uint8Array(n*n*4),relief=albedo.slice(),heat=albedo.slice();
  const {sin,cos,abs,floor,PI}=Math;
  const fract=(x:number)=>x-floor(x);
  let seed=37;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n,x=u*PI*2,y=v*PI*2,k=(j*n+i)*4;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const grit=seed/4294967296-.5;
    const streak=sin(7*x+sin(y))+cos(x*17+sin(y*2))+sin(x*37+y);
    const grain=sin(x*2+y*5+streak*.5)+cos(5*x-y*3)+.6*sin(x*21+y*15);
    const rows=kind==="scale"?15:kind==="stone"?6:12;
    const t=v*rows,dx=fract(u*rows*.66+.5*(floor(t)%2))-.5;
    let edge=Math.min(.5-abs(dx),fract(t),1-fract(t)),h=.68+grit*.3+grain*.045;
    if(kind==="granite"){
      // Broken mineral veins, without the regular joints of dressed stone.
      edge=1;
      const vein=Math.max(0,1-6*abs(sin(3*x+y+grain*.6)));
      h+=.095*streak+.24*vein+.13*grit;
    }else if(kind==="pine"){
      edge=.5-abs(fract(v*9)-.5);
      h+=.07*sin(y*64+grain*2)+.055*sin(y*35+sin(x+4*y));
    }else if(kind==="leather"){
      edge=abs(sin(9*x+2*y+.45*grain));
      h+=.05*sin(43*x+5*y+grain)+.04*streak;
    }else if(kind==="scale"){
      const arc=fract(t+.24*cos(2*PI*u*10+PI*floor(t))+.04*grain);
      edge=Math.min(arc,1-arc,.5-abs(dx));
      h+=.25*arc-.14*abs(dx);
    }else if(kind==="foam"){
      edge=1;
      h+=streak*.15;
    }else h+=.043*streak+(kind==="shingle"?.2*fract(t):0);
    const joint=Math.max(0,1-edge*19);
    h=Math.min(1,Math.max(.12,h-joint*.36));
    albedo.set([255*h,252*h,244*h,255],k);
    relief.set([255*h,245-h*50,0,255],k);
    heat.set([255*joint,255*joint,255*joint,255],k);
  }
  function map(data:Uint8Array){
    const t=new T.DataTexture(data,n,n);
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  return {map:map(albedo),bumpMap:map(relief),roughnessMap:map(relief),emissiveMap:map(heat)};
}
export function surface(kind:Pattern){
  if(!textures.has(kind))textures.set(kind,generate(kind));
  const {map,bumpMap,roughnessMap,emissiveMap}=textures.get(kind)!;
  const m=new T.MeshStandardMaterial({map,bumpMap,roughnessMap,bumpScale:kind==="stone"?.32:.14,
    emissiveMap:kind==="scale"?emissiveMap:null,side:T.DoubleSide});
  m.name=kind;
  m.forceSinglePass=true;
  // Use metre-scaled UVs on instanced blocks, including nonuniformly scaled walls.
  if(kind==="stone" || kind==="pine" || kind==="shingle"){
    m.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`
        #include <uv_vertex>
        #ifdef USE_INSTANCING
          vec3 p=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vec2 tile=abs(normal.x)>.6?p.zy:abs(normal.y)>.6?p.xz:p.xy;
          vMapUv=tile/${kind==="stone"?"5.0":"2.7"}+instanceMatrix[3].xy*.13;
          vBumpMapUv=vMapUv;
          vRoughnessMapUv=vMapUv;
        #endif`);
    };
    m.customProgramCacheKey=()=>kind;
  }
  if(kind==="foam")m.map=map.clone();
  return m;
}

export function softDisc(){
  const data=new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++)data.set([255,255,255,255*Math.max(0,1-Math.hypot(i%32-15.5,(i>>5)-15.5)/16)**2],4*i);
  const t=new T.DataTexture(data,32,32);
  t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
}

// Alpha-cut silhouettes also work in the headless geometry tests.
export function silhouette(id:string){
  const n=128,pixels=new Uint8Array(n*n*4);
  const dragon=id==="erebor-smaug",gate=id==="erebor-gate",lake=id==="erebor-laketown",raven=id==="erebor-ravenhill";
  for(let i=0;i<n;i++){
    const x=i/64-1,a=Math.abs(x);
    let low=0,high=.25+.16*Math.sin(31*x)**2+.13*Math.cos(47*x);
    if(dragon){
      const wing=.35+.44*Math.sin(a*2.8);
      high=wing+.09*(1-a);low=wing-(1-a)*(.32+.06*Math.cos(x*29));
      if(a<.095){high=.55;low=.03+a*2;}
    }else if(gate){
      high=1-.14*Math.floor(a*4)-.07*(i%7<2?1:0);
      if(a<.2)low=.27;
    }else if(raven)high=a<.31?.9+.1*Math.sin(i):.16;
    else if(Math.abs(x-(lake?.31:-.58))<.09)high=.99;
    for(let j=Math.max(0,Math.floor(n*low));j<n*high;j++){
      const c=50+15*Math.sin(i*.32)+25*j/n;
      pixels.set(dragon?[91,32,24,255]:[c,c, .93*c,255],4*(j*n+i));
    }
  }
  const map=new T.DataTexture(pixels,n,n);map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  const card=new T.Sprite(new T.SpriteMaterial({map,alphaTest:.4}));
  const [w,h]=dragon?[56,22]:gate?[84,108]:raven?[34,21]:lake?[116,34]:[112,34];
  card.scale.set(w,h,1);card.position.y=dragon?0:h/2;
  return card;
}

export function tiers(root:T.Group,band:LodBand,build:(level:number)=>T.Object3D){
  const levels:T.Object3D[]=[],limits=ranges(band);
  let current=-2,fadeUntil=-1;
  // The shared fade helper leaves transparent enabled on its clones. Restore
  // each local material after the overlap so opaque batches write depth first.
  const initial=new WeakMap<T.Material,{transparent:boolean;depthWrite:boolean}>();
  function remember(object:T.Object3D,restore:boolean){
    object.traverse(child=>{
      if(!(child instanceof T.Mesh || child instanceof T.Sprite))return;
      for(const m of Array.isArray(child.material)?child.material:[child.material]){
        if(restore){
          const flags=initial.get(m);
          if(flags){Object.assign(m,flags);m.needsUpdate=true;}
        }else if(!initial.has(m)){
          m.userData.lodClone=true;
          initial.set(m,{transparent:m.transparent,depthWrite:m.depthWrite});
        }
      }
    });
  }
  function advance(t:number){
    advanceCrossfade(root,t);
    if(fadeUntil>=0 && t>=fadeUntil){
      remember(levels[current],true);
      fadeUntil=-1;
    }
  }
  return (distance:number,time:number)=>{
    advance(time);
    const choice=lodChoice(distance,band,current);
    const level=stableRangeLod(distance,limits,current,band.hysteresis);
    if(level!==current){
      // Finish any interrupted fade before starting a new one.
      advance(Infinity);
      const previous=levels[current];
      previous?.removeFromParent();
      current=level;
      root.visible=level>=0;
      if(level>=0){
        const next=levels[level]??=build(level);
        root.add(next);
        if(previous){
          remember(previous,false);
          remember(next,false);
          crossfadeLevel(root,previous,next,time);
          fadeUntil=time+.45;
        }
      }
    }
    if(choice.mix>0 && choice.next>=0 && !levels[choice.next])levels[choice.next]=build(choice.next);
    return level;
  };
}

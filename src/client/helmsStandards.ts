import * as T from "three";
import { wind } from "./shirePlants.ts";
import type { Kit } from "./shireModels.ts";

// Draw once at texture resolution, sharing the same heraldry on both faces.
function horseField(){
  if(typeof document==="undefined")return null;
  const canvas=document.createElement("canvas");
  canvas.width=384;canvas.height=768;
  const ctx=canvas.getContext("2d")!;
  ctx.scale(1.5,1.5);
  ctx.fillStyle="#254335";
  ctx.fillRect(0,0,256,512);
  ctx.strokeStyle="#938360";
  ctx.lineWidth=2;
  ctx.strokeRect(9,8,238,490);
  ctx.save();
  ctx.translate(9,105);
  ctx.scale(.93,1.12);
  ctx.fillStyle="#dedecd";
  // Coursing horse with a swept mane and split, streaming tail.
  ctx.fill(new Path2D(`M50 48 Q51 40 46 32 L59 41 L65 31 L67 41
    C96 35 97 59 122 51 Q114 60 94 56 Q102 64 115 64 Q104 69 91 61
    C105 83 136 58 161 70 C184 45 205 82 237 53
    Q223 78 194 70 Q214 81 233 72 C211 96 186 62 170 77
    Q181 89 176 98 L195 105 L212 126 L204 125 L190 111
    Q169 109 153 94 Q157 109 173 116 L184 126 L176 129
    L153 114 Q145 109 137 95 Q120 103 97 96 L73 116
    L39 122 L31 118 L38 114 L68 110 L79 96 Q66 105 50 103
    L24 96 L19 89 L29 89 Q58 100 73 81 Q76 72 69 57
    L59 65 Q49 66 44 76 L35 75 Q28 70 35 63 Z`));
  ctx.fillStyle="#254335";
  ctx.fill(new Path2D(`M75 49 Q91 61 83 81 Q86 64 75 49
    M145 76 Q162 68 167 87 Q159 73 145 76
    M42 68 L50 63 L46 68 Z`));
  ctx.beginPath();ctx.arc(56,54,2,0,Math.PI*2);ctx.fill();
  ctx.restore();
  // Faded warp threads and abrasion concentrated along the free hem.
  for(let i=1;i<256;i++){
    ctx.fillStyle=i%3?"#10170f1c":"#b4afa41c";
    ctx.fillRect(i,0,.6,512);
    ctx.fillRect(i,512,1,-(12+10*Math.sin(i*27)+17*Math.cos(i*.16)));
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

const heraldry=horseField();
export const standard=new T.MeshStandardMaterial({map:heraldry,emissiveMap:heraldry,emissive:0xffffff,side:T.DoubleSide,emissiveIntensity:.022,roughness:.96});
standard.onBeforeCompile=shader=>{
  shader.uniforms.windTime=wind;
  shader.vertexShader="uniform float windTime; attribute float flex;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
    #include <begin_vertex>
    float phase=windTime*1.15-flex*2.2+position.y*.57+position.z*.21;
    transformed.z+=flex*(.095*sin(phase)+.03*sin(phase*2.1));
    transformed.y+=flex*.025*cos(phase);
  `);
};

export function banner(k:Kit,x:number,y:number,z:number,size=1){
  const h=3.35*size,w=1.62*size,top=y+1.55;
  // Short bracket over the parapet, with a fixed crossbar and free lower edge.
  k.add(new T.CylinderGeometry(.055,.08,2,8),"metal",0x584739,x,y+.65,z);
  k.box("metal",0x695342,x,top,z-.81,.1,.1,1.72);
  k.add(new T.CylinderGeometry(.055,.055,w+.26,8),"metal",0x95805a,x,top,z-1.62,Math.PI/2);
  const cloth=new T.PlaneGeometry(w,h,k.near?20:10,k.near?16:8);
  const p=cloth.attributes.position,flex=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
    const u=cloth.attributes.uv.getX(i),v=flex[i]=1-cloth.attributes.uv.getY(i);
    const hem=v**8*(.33*Math.abs(2*u-1)+.045*Math.sin(u*51));
    p.setXYZ(i,-p.getX(i),-h*v+hem,v*(.086*Math.sin(u*15+v)+.035*Math.sin(u*29-v*2)));
  }
  cloth.setAttribute("flex",new T.BufferAttribute(flex,1));
  cloth.computeVertexNormals();
  k.add(cloth,"cloth",0xffffff,x,top,z-1.62);
}

export const fire=new T.MeshStandardMaterial({color:0x321709,roughness:.9});
fire.onBeforeCompile=shader=>{
  shader.uniforms.windTime=wind;
  shader.vertexShader="uniform float windTime; attribute float tip; varying float flameHeight;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
    #include <begin_vertex>
    flameHeight=tip;
    float t=windTime*9.+position.z*2.+position.x;
    transformed.x+=tip*(.07*sin(t)+.055*cos(1.7*t));
    transformed.y+=tip*.1*sin(t*1.37);
  `);
  shader.fragmentShader="varying float flameHeight;\n"+shader.fragmentShader.replace("#include <emissivemap_fragment>",`
    #include <emissivemap_fragment>
    totalEmissiveRadiance*=mix(vec3(1.4,1.85,2.3),vec3(.72,.19,.04),smoothstep(.16,.94,flameHeight));
  `);
};

export function torch(k:Kit,x:number,y:number,z:number){
  k.add(new T.CylinderGeometry(.065,.046,.95,6),"metal",0x483325,x,y+.43,z);
  k.add(new T.CylinderGeometry(.2,.09,.29,8),"metal",0x282428,x,y+.95,z);
  const flame=new T.SphereGeometry(.16,8,5);
  const p=flame.attributes.position,tip=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
    const t=tip[i]=p.getY(i)/.32+.5;
    p.setXYZ(i,p.getX(i)*(1.5-t),t*.61,p.getZ(i)*(1.5-t));
  }
  flame.setAttribute("tip",new T.BufferAttribute(tip,1));
  k.add(flame,"lantern",0xffffff,x,y+1.03,z);
}

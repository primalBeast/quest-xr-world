import { nearMorgul, morgulHeight } from "./minasMorgul.ts";
import { nearOsgiliath, osgiliathHeight } from "./osgiliath.ts";
import { nearCirithUngol, cirithUngolHeight } from "./cirithUngol.ts";
import { nearWeathertop, weathertopHeight } from "./weathertop.ts";
import { nearBree, breeHeight } from "./bree.ts";
import { adjustEreborHydrology, nearErebor, ereborHeight } from "./erebor.ts";
import { nearMinasTirith, minasTirithHeight } from "./minasTirith.ts";
import { nearRivendell, rivendellHeight } from "./rivendell.ts";
import { blackGateHeight, nearBlackGate } from "./blackGate.ts";
import { baradDurHeight, nearBaradDur } from "./baradDur.ts";
import { isengardHeight, nearIsengard } from "./isengard.ts";
import { dikeRelief, helmsDike, helmsWorld, helmsDeepHeight, nearHelmsDeep } from "./helmsDeep.ts";
import { DOOM_CAMP } from "./mordor.ts";
import { shireArrival, shireView, millpond, shireHeight, SHIRE_X, SHIRE_Z } from "./shire.ts";
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import type { Landmark, Vec3 } from "./schema.ts";

// PNG filters operate on bytes, even when the samples are 16-bit.
export function decodeHeightPNG(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (view.getUint32(0)!==0x89504e47 || view.getUint32(4)!==0x0d0a1a0a ||
      view.getUint32(12)!==0x49484452 || view.getUint16(24)!==0x1000 ||
      bytes[26] || bytes[27] || bytes[28]) throw Error("Expected non-interlaced grayscale16 PNG");
  const width=view.getUint32(16), height=view.getUint32(20);
  if (width<2 || height<2 || width*height>4096**2) throw Error("Invalid height grid size");
  const data=new Uint8Array(bytes.length);
  let length=0, ended=false;
  for(let p=8;p+12<=bytes.length;){
    const n=view.getUint32(p), tag=view.getUint32(p+4);
    if(p+n+12>bytes.length) throw Error("Truncated PNG");
    if(tag===0x49454e44){ended=true;break;}
    if(tag===0x49444154){data.set(bytes.subarray(p+8,p+8+n),length);length+=n;}
    p+=12+n;
  }
  const stride=2*width+1;
  const raw=unzlibSync(data.subarray(0,length),{out:new Uint8Array(height*stride+1)});
  if(!ended || raw.length!==height*stride) throw Error("Bad PNG data length");
  const samples=new Uint16Array(width*height);
  for(let row=0;row<height;row++){
    const start=row*stride, filter=raw[start];
    if(filter>4) throw Error("Unknown PNG filter");
    for(let i=start+1;i<start+stride;i++){
      const a=i>start+2?raw[i-2]:0, b=row?raw[i-stride]:0, c=row && i>start+2?raw[i-stride-2]:0;
      if(filter===4){
        const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);
        raw[i]+=pa<=pb && pa<=pc?a:pb<=pc?b:c;
      } else raw[i]+=filter===1?a:filter===2?b:filter===3?(a+b)>>1:0;
      if((i-start)%2===0) samples[row*width+(i-start)/2-1]=(raw[i-1]<<8)|raw[i];
    }
  }
  return {width,height,samples};
}

export class HeightGrid {
  shire=false;
  constructor(readonly width:number, readonly height:number, readonly samples:Uint16Array,
    readonly size:number, readonly min:number, readonly max:number, readonly sea:number){
    if(![size,min,max,sea].every(Number.isFinite) || size<=0 || max<=min || width*height!==samples.length)
      throw Error("Invalid heightmap metadata");
  }
  elevation(x:number,z:number){
    const {size,width:w,height:h,samples:s}=this;
    const u=(x/size+.5)*(w-1),v=(z/size+.5)*(h-1);
    if(u<0 || v<0 || u>w-1 || v>h-1)return this.min;
    const col=Math.min(w-2,Math.floor(u)),row=Math.min(h-2,Math.floor(v));
    const i=row*w+col, fx=u-col,fy=v-row;
    const a=s[i]+(s[i+1]-s[i])*fx,b=s[i+w]+(s[i+w+1]-s[i+w])*fx;
    const raw=this.min+(a+(b-a)*fy)*((this.max-this.min)/65535);
    if(!this.shire)return raw;
    // Local Middle-earth grading precedes saved terrain edits.
    if(nearMorgul(x,z))return morgulHeight(x,z,raw);
    if(nearOsgiliath(x,z))return osgiliathHeight(x,z,raw);
    if(nearCirithUngol(x,z))return cirithUngolHeight(x,z,raw);
    if(nearWeathertop(x,z))return weathertopHeight(x,z,raw);
    if(nearBree(x,z))return breeHeight(x,z,raw);
    if(nearErebor(x,z))return ereborHeight(x,z,raw);
    if(nearHelmsDeep(x,z))return helmsDeepHeight(x,z,raw);
    if(nearIsengard(x,z))return isengardHeight(x,z,raw);
    if(nearBaradDur(x,z))return baradDurHeight(x,z,raw);
    if(nearMinasTirith(x,z))return minasTirithHeight(x,z,raw);
    if(nearRivendell(x,z))return rivendellHeight(x,z,raw);
    if(nearBlackGate(x,z))return blackGateHeight(x,z,raw);
    // Retain some natural relief under the camp and ease back into the apron.
    const dx=x-DOOM_CAMP.x,dz=z-DOOM_CAMP.z;
    if(Math.abs(dx)<48 && Math.abs(dz)<48){
      const t=Math.min(1,Math.max(0,(48-Math.hypot(dx,dz))/25));
      return raw+(342.38-raw)*.82*t*t*(3-2*t);
    }
    return shireHeight(x,z,raw);
  }
  normal(x:number,z:number,out:Vec3){
    const e=this.shire && (nearMorgul(x,z) || nearOsgiliath(x,z) || nearCirithUngol(x,z) || nearWeathertop(x,z) || nearBree(x,z) || nearErebor(x,z) || nearHelmsDeep(x,z) || nearIsengard(x,z) || nearBaradDur(x,z) || nearMinasTirith(x,z) || nearRivendell(x,z) || nearBlackGate(x,z) || (Math.abs(x-SHIRE_X)<135 && Math.abs(z-SHIRE_Z)<100)) ? .5 : this.size/(this.width-1);
    const half=this.size/2;
    const loX=Math.max(-half,x-e),hiX=Math.min(half,x+e);
    const loZ=Math.max(-half,z-e),hiZ=Math.min(half,z+e);
    const dx=(this.elevation(loX,z)-this.elevation(hiX,z))*2*e/(hiX-loX);
    const dz=(this.elevation(x,loZ)-this.elevation(x,hiZ))*2*e/(hiZ-loZ);
    const scale=1/Math.sqrt(dx*dx+dz*dz+4*e*e);
    out.x=dx*scale;out.y=2*e*scale;out.z=dz*scale;
    return out;
  }
}

export type RiverPoint=Vec3 & {width:number};
export type Lake={y:number;rings:{x:number;z:number}[][]};
export type Hydrology={rivers:RiverPoint[][];lakes:Lake[]};
export type Viewpoint=Landmark & {camera?:Vec3;lookAt?:Vec3};
export type Island={grid:HeightGrid;water:Hydrology;landmarks:Viewpoint[]};
export let island:Island|undefined;
export function installIsland(value:Island){island=value;}
export const islandFolder="/worlds/middle-earth/";
export const islandAssetFolder="/__cursor/assets/worlds/middle-earth/";
type Fields=Record<string,any>;
function finite(value:unknown):number {
  if(typeof value!=="number" || !Number.isFinite(value))throw Error("Invalid world coordinate");
  return value;
}
function xyz(p:Fields):Vec3 {
  return {x:finite(p.x??p[0]),y:finite(p.y??p[1]),z:finite(p.z??p[2])};
}
export function parseHydrology(data:Fields):Hydrology{
  return {
    rivers:(data.rivers??data.streams??[]).map((r:Fields)=>
      (r.points??r.polyline??r).map((p:Fields)=>({...xyz(p),width:finite(p.width??p.widthMeters??p[3]??r.width??2)}))),
    lakes:(data.lakes??[]).map((lake:Fields)=>({
      y:finite(lake.y??lake.elevation??lake.elevationMeters??lake.waterLevel),
      rings:(lake.rings??[lake.polygon??lake.outline??lake.points]).map((ring:Fields[])=>
        ring.map(p=>({x:finite(p.x??p[0]),z:finite(p.z??p[2]??p[1])})))
    }))
  };
}
export async function loadIsland(read:(file:string)=>Promise<Uint8Array>):Promise<Island>{
  const json=async(file:string)=>JSON.parse(new TextDecoder().decode(await read(file)));
  const [meta,png,water,marks]=await Promise.all([json("metadata.json"),read("heightmap_16bit.png"),json("hydrology.json"),json("landmarks.json")]);
  const {width,height,samples}=decodeHeightPNG(png);
  if((meta.width && width!==meta.width) || (meta.height && height!==meta.height))throw Error("Height grid dimension mismatch");
  const grid=new HeightGrid(width,height,samples,meta.worldSizeMeters??meta.sizeMeters??6144,
    meta.minElevationMeters??meta.minElevation??-60,meta.maxElevationMeters??meta.maxElevation??920,
    meta.seaLevelMeters??meta.seaLevel??0);
  const landmarks:Viewpoint[]=(marks.landmarks??marks.viewpoints??marks).map((m:Fields,i:number)=>{
    const camera=m.suggestedCameraPosition??m.cameraPosition??m.camera?.position;
    const look=m.lookAt??m.target??m.camera?.lookAt;
    return {id:String(m.id??i),name:String(m.name??m.id??i),position:xyz(m.position??m.worldPosition??m),
      camera:camera && xyz(camera),lookAt:look && xyz(look)};
  });
  grid.shire=landmarks.some(m=>m.name==="The Shire" && Math.hypot(m.position.x-SHIRE_X,m.position.z-SHIRE_Z)<1);
  if(grid.shire){
    const {x,z}=shireArrival,y=grid.elevation(x,z);
    const spawn={id:"spawn",name:"Shire Lane",position:{x,y,z}};
    const old=landmarks.find(m=>m.id==="spawn");
    if(old)Object.assign(old,spawn);
    else landmarks.unshift(spawn);
    Object.assign(landmarks.find(m=>m.name==="The Shire")!,shireView(y));
  }else if(!landmarks.some(m=>m.id==="spawn")){
    const summit=landmarks.find(m=>m.name==="Caradhras")?.position;
    const {x,z}=summit && findOverlook(grid,summit) ||
      landmarks.find(m=>grid.elevation(m.position.x,m.position.z)>grid.sea)?.position || {x:0,z:0};
    landmarks.unshift({id:"spawn",name:"Arrival",position:{x,y:grid.elevation(x,z),z}});
  }
  const hydrology=parseHydrology(water);
  if(grid.shire)adjustEreborHydrology(hydrology);
  if(grid.shire)hydrology.lakes.push(millpond());
  return {grid,landmarks,water:hydrology};
}

// Evaluate once per bake, never on a frame. Prefer a level shoulder with a clear
// sightline to the summit and an open foreground on both sides of the player.
function findOverlook(grid:HeightGrid,peak:Vec3){
  let best=Infinity,spot:{x:number;z:number}|undefined;
  for(let d=680;d<=1300;d+=10)for(let i=0;i<360;i++){
    const dx=Math.sin(i*Math.PI/180),dz=Math.cos(i*Math.PI/180);
    const x=peak.x+d*dx,z=peak.z+d*dz,y=grid.elevation(x,z);
    const slope=(peak.y-y)/d;
    if(y<grid.sea+90 || slope<.45 || slope>.79)continue;
    let score=Math.abs(slope-.63)*10+(1-dz)*.6;
    for(let a=-4;a<=4;a+=4)for(let b=-4;b<=4;b+=4)
      score+=Math.abs(grid.elevation(x+a,z+b)-y)*.4;
    if(score>=best)continue;
    for(let r=10;r<d;r*=1.25){
      const rise=(grid.elevation(x-r*dx,z-r*dz)-y)/r;
      score+=Math.max(0,rise-slope+.08)*12;
      if(r<220)for(const side of [-.55,0,.55]){
        const edge=grid.elevation(x-r*(dx+side*dz),z-r*(dz-side*dx));
        score+=Math.max(0,(edge-y)/r+.13);
      }
    }
    if(score<best){best=score;spot={x,z};}
  }
  return spot;
}

// Relative to the saved Dike anchor, independent of later terrain edits.
export function dikeSurface(x:number,z:number){
  const w=helmsWorld({x,z});
  const ground=island?.grid.elevation(w.x,w.z)??helmsDeepHeight(w.x,w.z,helmsDike.y);
  return ground-helmsDike.y+dikeRelief(x,z);
}

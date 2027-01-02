import * as T from "three";
import { footpaths, walks } from "../shared/shire.ts";

// World-space coverage mask. Successive translucent strokes feather the verge
// and leave two more deeply worn tracks on the main carriageway.
export function laneMask(){
  if(typeof window==="undefined" || typeof Image==="undefined")return null;
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle="black";ctx.fillRect(0,0,1024,1024);
  ctx.translate(512,512);ctx.scale(4,4);
  ctx.lineCap=ctx.lineJoin="round";
  function path(points:number[][],width:number){
    const curve=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)));
    const samples=curve.getPoints(points.length*16);
    function stroke(w:number,alpha:number,offset=0){
      ctx.beginPath();
      samples.forEach((p,i)=>{
        const d=curve.getTangent(i/(samples.length-1));
        ctx.lineTo(p.x+d.z*offset,p.z-d.x*offset);
      });
      ctx.lineWidth=w;ctx.strokeStyle=`rgba(255,${offset?255:0},0,${alpha})`;ctx.stroke();
    }
    for(let i=5;i>=0;i--)stroke(width+.25*i,.1+(5-i)*.045);
    if(width>=3)for(const s of [-1,1])stroke(.42,.65,s*.82);
  }
  walks.forEach((w,i)=>path(w,i===0?3.6:2.6));
  for(const spur of footpaths)path(spur,1.22);
  const map=new T.CanvasTexture(canvas);
  map.flipY=false;
  return map;
}

// Keep the PBR samples local to the authored village. The terrain shader
// applies paint last and suppresses this relief under painted surfaces.
export const laneSurface=`
  vec2 mask=texture2D(lanes,(village+.16*fleck)/256.+.5).rg;
  float road=smoothstep(.035,.77,mask.r+.12*fleck);
  vec2 uvGrass=village*vec2(1.,-1.)/2.6;
  vec2 uvDirt=village*vec2(1.,-1.)/3.4;
  vec3 grass=texture2D(grassColor,uvGrass).rgb*vec3(.84,1.92,.66);
  grass*=1.+meadow(village*.12)*.62;
  vec3 clay=texture2D(dirtColor,uvDirt).rgb*vec3(1.24,1.22,1.48)*(1.-.26*mask.g);
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(grass,clay,road),pasture);
  float weight=pasture*(1.-painted.a);
  vec2 slopes=mix(texture2D(grassNormal,uvGrass).rg,texture2D(dirtNormal,uvDirt).rg,road)*2.-1.;
  groundSlope=slopes*.68*weight;
  groundRough=mix(.89,mix(texture2D(grassRough,uvGrass).g,texture2D(dirtRough,uvDirt).g,road),weight);
`;

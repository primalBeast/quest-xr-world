import * as T from "three";
import { footpaths, walks } from "../shared/shire.ts";

// World-space coverage mask. Successive translucent strokes feather the verge
// and leave two more deeply worn tracks on the main carriageway.
export function laneMask(){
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
      ctx.lineWidth=w;ctx.strokeStyle="rgba(255,255,255,"+alpha+")";ctx.stroke();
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

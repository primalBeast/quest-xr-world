import * as T from "three";

const tiles=["skin","iron","hide","mail","fur","wrap","bone","eye","hair","solid"] as const;
export type Finish=typeof tiles[number];
export const tile=(finish:Finish)=>tiles.indexOf(finish);

function atlas(){
  if(typeof document==="undefined")return {};
  const size=512;
  function channel(kind:"albedo"|"height"|"surface"){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext("2d");
    if(!ctx)return null;
    const image=ctx.createImageData(size,size);
    let seed=73;
    for(let i=0;i<size*size;i++){
      const x=i%128,y=Math.floor(i/size)%128;
      const key=tiles[Math.floor(i/128)%4+4*Math.floor(i/(128*size))];
      const n=(seed=Math.imul(seed,16807)>>>0)/4294967296-.5;
      const cloud=(Math.sin(x*.13+Math.cos(y*.24))+Math.sin(y*.31+x*.1)+Math.cos(x*.39-y*.23))/3;
      let v=.95,h=.5,rough=.8,metal=0,rust=0;
      switch(key){
        case "skin":{
          const pore=n<-.43?.31:0;
          const stain=Math.max(0,cloud+.33*Math.sin(.38*x+2*cloud)+n*.48);
          const fold=Math.sin(.89*y+.07*x+2*cloud+Math.sin(.2*x));
          const crease=Math.max(0,fold-.72)*(.6+cloud*.55);
          const cut=Math.abs(x-12-y*.26-2*cloud);
          const scar=cut<1?.24:cut<2.6?-.12:0;
          v=.97-.34*stain+n*.23-pore-crease-scar;
          h+=cloud*.17+n*.29-pore-crease-scar;
          rust=.24*stain+Math.max(0,scar);rough=.79+n*.18;break;
        }
        case "iron":{
          rust=Math.max(0,cloud+n*.4-.25);
          const pit=n>.46?.34:0,scratch=(x+Math.floor(y*.6))%43===0?.18:0;
          v=.86+n*.22-pit+scratch;h+=cloud*.12-pit-scratch;
          metal=.68-rust*.7;rough=.52+rust*.45+n*.26;break;
        }
        case "hide":{
          const grain=Math.sin(y*.69+3*cloud+x*.15);
          v=.83+.08*grain+n*.24;h+=grain*.14+n*.3;rough=.69;break;
        }
        case "mail":{
          const row=Math.floor(y/6),dx=(x+row%2*5)%10-5,dy=y%6-3;
          const link=Math.abs(Math.hypot(dx,dy*1.6)-3.6)<1.2;
          v=link?.78-dy*.11:.27;h=link?.78:.28;rough=.52;metal=.8;break;
        }
        case "hair":case "fur":{
          const tuft=Math.sin(x*2+cloud*2+y*.08);
          h+=tuft*.23+n*.17;v=.77+.21*tuft+n*.18;break;
        }
        case "wrap":
          h+=.12*Math.sin(x*2)+.18*Math.cos(y*2)+(y%19<3?-.28:0);
          v=.65+h*.39+n*.18;break;
        case "bone":{
          const ridge=Math.sin(.86*y+cloud*1.5+.09*x);
          v=.88+n*.21+ridge*.09+cloud*.15;
          h+=ridge*.26+n*.24;rough=.68;break;
        }
        case "eye":{
          const r=Math.hypot(x-64,y-64);
          v=Math.hypot(x-59,y-58)<2.8?1:r<8?.02:r<17?.97+n*.16:r<20?.22:.86;
          rough=.24;break;
        }
      }
      const j=i*4;
      const value=255*(kind==="albedo"?v:kind==="height"?h:rough);
      image.data[j]=value;
      image.data[j+1]=value*(kind==="albedo"?1-rust*.54:1);
      image.data[j+2]=kind==="surface"?metal*255:value*(kind==="albedo"?1-rust*.82:1);
      image.data[j+3]=255;
    }
    ctx.putImageData(image,0,0);
    const texture=new T.CanvasTexture(canvas);
    if(kind==="albedo")texture.colorSpace=T.SRGBColorSpace;
    return texture;
  }
  const surface=channel("surface");
  return {map:channel("albedo"),bumpMap:channel("height"),bumpScale:.00165,
    roughnessMap:surface,metalnessMap:surface,metalness:surface?1:0};
}
let shared:T.MeshStandardMaterial|undefined, users=0;
export function acquireMaterial(){
  shared??=new T.MeshStandardMaterial({vertexColors:true,...atlas()});
  users++;
  return shared;
}
export function releaseMaterial(){
  if(--users || !shared)return;
  for(const map of [shared.map,shared.bumpMap,shared.roughnessMap,shared.emissiveMap])map?.dispose();
  shared.dispose();
  shared=undefined;
}

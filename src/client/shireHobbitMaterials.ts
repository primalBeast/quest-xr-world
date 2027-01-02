import * as T from "three";

const tiles=["solid","tweed","herringbone","plaid","linen","leather","skin","hair","metal","ember","wood","wicker","eye","down"] as const;
export type Finish=typeof tiles[number];
export const tile=(finish:Finish)=>tiles.indexOf(finish);

// One atlas layout for all channels. Pack metalness into roughness' blue
// channel and use a separate black mask for the occasional glowing pipe.
function atlas(){
  if(typeof document==="undefined")return {};
  const size=512;
  let seed=31;
  function channel(kind:"albedo"|"height"|"surface"|"light"){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext("2d");
    if(!ctx)return null;
    const image=ctx.createImageData(size,size);
    seed=31;
    for(let i=0;i<size*size;i++){
      const x=i%128,y=Math.floor(i/size)%128;
      const key=tiles[Math.floor(i/128)%4+4*Math.floor(i/(128*size))];
      const noise=(seed=Math.imul(seed,16807)>>>0)/4294967296-.5;
      if(key==="eye"){
        const dx=(x-64)/4.23,dy=(y-64)/4.23+.6,r=Math.hypot(dx,dy);
        const iris=r<5.1,glint=Math.hypot(dx+1.5,dy+1.8)<.84;
        const shade=glint?1:r<2.15?.075:r>4.5?.14:.32+.1*Math.sin(31*Math.atan2(dy,dx))+noise*.12;
        const v=kind==="albedo"?iris?shade:.98:kind==="surface"?iris?.29:.72:kind==="height"?.5:0;
        const tint=kind==="albedo"&&iris&&!glint;
        image.data.set([255*v,255*v*(tint?.79:1),kind==="surface"?0:255*v*(tint?.57:1),255],4*i);
        continue;
      }
      const weave=Math.sin(x*1.6)*Math.cos(y*1.6);
      let alpha=1, relief=weave*.24+noise*.4, value=.91, rough=.87, metal=0;
      switch(key){
        case "tweed":relief+=.34*Math.sin((x+y)*1.5)+noise*.46+.18*Math.cos((x-y)*.62);break;
        case "herringbone":relief+=.38*Math.sin((y+Math.abs(x%24-12))*.94);break;
        case "plaid":value-=.22*(+(x%32<8)+ +(y%32<8))+.13*+(x%16===0||y%16===0);break;
        case "linen":relief+=.2*Math.sin(x*2)+.16*Math.sin(y*2)+.26*Math.sin(.73*x+.03*y)**14;break;
        case "leather":relief=noise*.42-.36*Math.abs(Math.sin(x*.31+Math.sin(y*.49)+noise*.5))**8;rough=.52-relief*.18;break;
        case "skin":relief=noise*.16;rough=.66;value=.99;break;
        case "hair":{
          const lock=x+13*Math.sin(y*.065+x*.036)+5*Math.cos(y*.1);
          relief=.42*Math.sin(lock*1.3)+.35*Math.sin(lock*.33)+noise*.36;
          rough=.55;break;
        }
        case "down":{
          const strand=x+5*Math.sin(y*.09+x*.045)+.15*y;
          relief=.65*Math.sin(1.8*strand)+noise*.43;
          const edge=((x-64)/53)**2+((y-64)/53)**2;
          alpha=.87-.59*edge+.48*Math.sin(strand*1.8)+.21*Math.cos(strand*.51)+noise*.25;
          value=.81+.13*Math.sin(strand*.7);rough=.61;break;
        }
        case "metal":relief=noise*.17;rough=.24;metal=.74;value=1;break;
        case "wood":relief=.32*Math.sin(x*.8+Math.sin(y*.13))+noise*.3;break;
        case "wicker":relief=.52*Math.sin(x*.5)*Math.sin(y*.88);break;
      }
      const v=kind==="height"?.5+relief*.55:kind==="albedo"?value+relief*.32:
        kind==="light"?+(key==="ember"):rough+noise*.07;
      const j=i*4;
      image.data[j]=image.data[j+1]=v*255;
      image.data[j+2]=(kind==="surface"?metal:v)*255;
      image.data[j+3]=kind==="albedo"?255*alpha:255;
    }
    ctx.putImageData(image,0,0);
    const texture=new T.CanvasTexture(canvas);
    if(kind==="albedo")texture.colorSpace=T.SRGBColorSpace;
    return texture;
  }
  const surface=channel("surface"), emissiveMap=channel("light");
  return {map:channel("albedo"),bumpMap:channel("height"),bumpScale:.00065,
    roughnessMap:surface,metalnessMap:surface,metalness:surface?1:0,
    emissiveMap,emissive:emissiveMap?0xff4707:0,emissiveIntensity:2};
}
let shared:T.MeshStandardMaterial|undefined, users=0;
export function acquireMaterial(){
  shared??=new T.MeshStandardMaterial({vertexColors:true,alphaTest:.42,...atlas()});
  users++;
  return shared;
}
export function releaseMaterial(){
  if(--users || !shared)return;
  for(const map of [shared.map,shared.bumpMap,shared.roughnessMap,shared.emissiveMap])map?.dispose();
  shared.dispose();
  shared=undefined;
}

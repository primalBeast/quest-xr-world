import * as T from "three";

const tiles=["wool","linen","felt","hair","skin","leather","braid","metal","wood","eye","face","face","solid","fibres","face","face"] as const;
export type Finish=typeof tiles[number];
export const tile=(finish:Finish)=>tiles.indexOf(finish);
const {sin,cos,abs}=Math;

// Project the lower-right quadrant in bind-space millimetres. The lids
// and nose share the head projection so folds line up across mesh edges.
export function portraitUV(x:number,y:number){
  return [.75+x/400,.25+(y-1730)/440];
}

function weathering(x:number,y:number,noise:number){
  const a=abs(x),side=x<0?-1:1;
  const bell=(v:number)=>Math.exp(-v*v);
  const grain=sin(x*.47+sin(y*.33))+cos(y*.61+x*.21);
  const wobble=.32*grain+.45*sin(x*.29+y*.17)+noise*.36;
  let groove=0,ridge=0;
  function crease(distance:number,width:number,amount:number){
    const d=(distance+wobble)/width;
    groove+=amount*bell(d);
    ridge+=amount*bell(d+1.65);
  }
  for(let i=0;i<3;i++){
    crease(y-1784-i*9-1.5*sin(.13*x+i)-.0014*x*x,1.15,
      .85*bell(x/52)*(i===0?1-bell(x/15):1));
  }
  crease(a-5-.012*(y-1774)**2,1.45,1.25*bell((y-1780)/13));
  const q=(a-32)/17;
  const bag=1740+5*q*q-2*q+side;
  crease(y-bag,1.55,1.1*bell(q));
  crease(y-bag+5+2*q,1,.76*bell(q-.28));
  for(let i=0;i<4;i++){
    crease(y-1754+2*i+(a-46)*(.33*i-.35),.94,.94*bell((a-55-i)/10));
  }
  crease(a-21-.42*(1710-y),1.9,1.18*bell((y-1693)/22));
  crease(a-43-.24*(1722-y),1.25,.55*bell((y-1710)/18));
  crease(a-56+.16*(1722-y),1,.5*bell((y-1717)/21));
  const socket=bell(q)*bell((y-1756)/14);
  const flush=bell((a-44)/22)*bell((y-1725)/18)+bell(a/18)*bell((y-1712)/13);
  const spot=Math.max(0,grain+noise-1.42);
  return {
    h:.21*noise+.045*grain-.72*groove+.29*ridge-.16*spot,
    v:.97+.067*noise+.017*grain-.26*groove+.069*ridge-.19*socket-.12*spot,
    warmth:.058*flush+.024*groove+.013*grain,
    rough:.64+.1*groove+.08*noise-.13*bell(a/15)*bell((y-1724)/32)
  };
}

// ResidentSurface reserves a margin inside each 128 px tile. Generate all
// channels together so fibres, pores and carved recesses register exactly.
function atlas(){
  if(typeof document==="undefined")return {};
  const size=512;
  function layer(){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext("2d")!;
    const image=ctx.createImageData(size,size);
    return {data:image.data,texture(){
      ctx.putImageData(image,0,0);
      return new T.CanvasTexture(canvas);
    }};
  }
  const albedo=layer(),normal=layer(),surface=layer();
  const height=new Float32Array(size*size);
  let seed=157;
  for(let i=0;i<height.length;i++){
    const x=i%128,y=Math.floor(i/size)%128;
    const key=tiles[Math.floor(i/128)%4+4*Math.floor(i/(128*size))];
    const noise=(seed=Math.imul(seed,16807)>>>0)/4294967296-.5;
    const cloud=(sin(.17*x+cos(.09*y))+cos(.14*y+.08*x)+sin(.32*y-.25*x))/3;
    let h=0,v=1,rough=.86,metal=0,r=1,g=1,b=1,alpha=1;
    switch(key){
      case "linen":
      case "wool":{
        const warp=x*1.68+.51*cloud,weft=y*1.84+.39*sin(.15*x)+noise*.32;
        h=.22*(cos(warp)+cos(weft))+.16*sin(warp/2)*sin(weft/2)+noise*.3;
        if(key==="wool")h+=.19*sin((x+abs(y%24-12))*.84)+noise*.29;
        // Keep the weave low contrast. Garment geometry supplies the folds.
        v=.96+.13*h+.052*cloud;h*=.57;rough=.94;break;
      }
      case "felt":
        h=noise*.48+.14*cloud;v=.97+.29*h+.057*cloud;rough=.98;break;
      case "face":{
        const portrait=weathering((i%size-383.5)*400/size,
          1730+(383.5-Math.floor(i/size))*440/size,noise);
        h=portrait.h;v=portrait.v;rough=portrait.rough;
        g-=portrait.warmth;b-=1.32*portrait.warmth;
        break;
      }
      case "fibres":
      case "hair":{
        const strand=x+5*sin(.11*y+.06*x)+2.7*sin(.26*y+.1*x);
        h=.36*sin(2.3*strand)+.28*sin(.72*strand)+noise*.34;
        const lock=cos(.34*strand);
        h+=.22*lock;v=.92+.34*h+.09*lock;rough=.68-.085*lock;
        if(key==="fibres"){
          const t=(y-9)/110;
          const edge=abs(strand-64)/55;
          const density=.78-.72*edge**2-.76*t**5-.48*(1-t)**9;
          alpha=density+.26*sin(2.93*strand)+.18*cos(.95*strand)+noise*.14;
        }
        break;
      }
      case "skin":{
        h=noise*.19-.038*cloud-(noise<-.46?.1:0);
        rough=.65-.15*h+.07*cloud;v=.97+.21*h;
        g-=.038*(1+cloud);b-=.05*(1+cloud);break;
      }
      case "braid":
      case "leather":{
        h=.23*noise-.12*abs(sin(.43*x+cloud+.29*y))**9;
        if(key==="braid")h+=.43*sin(.57*x+abs(y%36-18)*.45);
        v=.89+.26*h+.06*cloud;rough=.56-.19*h;break;
      }
      case "metal":h=.07*noise;metal=.8;rough=.34;break;
      case "wood":{
        const grain=x+2.7*sin(.1*y+.07*x)+cloud;
        h=.24*sin(.79*grain)+.15*sin(2*grain)-.41*abs(cos(.19*grain))**16+.22*noise;
        v=.84+.34*h;rough=.74;break;
      }
      case "eye":{
        const dx=x-64,dy=y-64,d=Math.hypot(dx,dy);
        rough=.22;
        if(Math.hypot(dx+7,dy+6)<3.4||Math.hypot(dx-10,dy-5)<1.7)break;
        if(d<23){
          const a=Math.atan2(dy,dx);
          v=d<9?.036:d>20?.13:.49+.11*sin(39*a+d*.19)+.08*cos(71*a)+.21*noise;
          r=.63;g=.88;
        }else v=.86-.1*abs(dx/55);
        break;
      }
    }
    height[i]=h;
    albedo.data.set([255*v*r,255*v*g,255*v*b,255*alpha],4*i);
    surface.data.set([255,255*(rough+noise*.045),255*metal,255],4*i);
  }
  for(let i=0;i<height.length;i++){
    const portrait=i%size>=256 && i>=256*size;
    const span=portrait?256:128;
    const x=i%span,y=Math.floor(i/size)%span;
    const dx=x && x<span-1?height[i-1]-height[i+1]:0;
    // Canvas rows run opposite the texture V axis.
    const dy=y && y<span-1?height[i+size]-height[i-size]:0;
    const k=127/Math.hypot(dx,dy,1);
    normal.data.set([128+k*dx,128+k*dy,128+k,255],4*i);
  }
  const map=albedo.texture(),packed=surface.texture();
  map.colorSpace=T.SRGBColorSpace;
  return {map,normalMap:normal.texture(),normalScale:new T.Vector2(.86,.86),
    roughnessMap:packed,metalnessMap:packed,metalness:1};
}

let shared:T.MeshStandardMaterial|undefined,users=0;
export function acquireMaterial(){
  shared??=new T.MeshStandardMaterial({alphaTest:.38,vertexColors:true,side:T.DoubleSide,...atlas()});
  users++;
  return shared;
}
export function releaseMaterial(){
  if(--users || !shared)return;
  shared.map?.dispose();shared.normalMap?.dispose();shared.roughnessMap?.dispose();
  shared.dispose();shared=undefined;
}

import * as T from "three";

export const tiles={stone:0,oak:1,plaster:2,slate:3,cobbles:4,mud:5};
export type Surface=keyof typeof tiles;

// Relief in red and roughness in green share one upload. Keep the surface
// coordinates in metres until fragment shading, so large walls can tile.
function atlas(){
  const n=256,w=n*3,h=n*2;
  const make=()=>{
    const canvas=document.createElement("canvas");
    canvas.width=w;canvas.height=h;
    return canvas.getContext("2d")!;
  };
  const base=make(),packed=make();
  const a=base.createImageData(w,h),p=packed.createImageData(w,h);
  const {sin,cos,abs,floor,min,max,PI}=Math;
  const fract=(x:number)=>x-floor(x);
  // Four wrapped texels on each edge keep filtered samples inside the paving cell.
  const hash=(row:number,col:number)=>fract(sin(row*73+col*17+4)*43758.5453);
  let seed=91;
  for(let k=0;k<6;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const idx=4*((floor(k/3)*n+j)*w+(k%3)*n+i);
    const x=k===4?(i-4)/248:i/n,y=k===4?(j-4)/248:j/n,u=x*PI*2,v=y*PI*2;
    seed=(1664525*seed+1013904223)>>>0;
    const grit=seed/4294967296-.5;
    const cloud=sin(2*u+sin(v*3))+cos(v*3+sin(2*u))+sin(u*5-v*7)*.43;
    const veins=sin(17*u+v*13)+cos(v*19-u*7)+sin(37*u+cloud);
    let tone=211+cloud*9+veins*4+grit*39,relief=153+veins*9+grit*75,rough=202+grit*32,moss=0,tint=0;
    if(k===1){
      const grain=sin(48*v+cloud*2)+cos(23*v+sin(u*3)+cloud);
      tone+=grain*17;relief+=grain*16;
      if(fract(y*5)<.022){tone*=.5;relief=58;}
    }else if(k===4){
      const row=y*13+.16*sin(v*3)+cloud*.055+veins*.013;
      const r=(floor(row)+13)%13,count=8+floor(hash(r,20)*4);
      const col=x*count+r*.5+hash(r,21)*.28+.19*sin(3*u+v)+cloud*.09+veins*.014;
      // Wrap the stagger and stone identity together, including negative gutter pixels.
      const id=floor(col);
      const stone=hash(r,((id%count)+count)%count);
      const dx=abs(fract(col)-.5),dy=abs(fract(row)-.5);
      const edge=max(dx,dy)+dx*dy*(.16+.16*stone)+grit*.026;
      const seam=T.MathUtils.smoothstep(edge,.39,.55);
      tint=(fract(stone*37)-.5)*32;
      tone=199+stone*46+cloud*6+veins*5+grit*41-seam*117;
      relief=213-edge*40+veins*5+grit*30-seam*115;
      rough=117+stone*35+veins*6-seam*48;
    }else if(k===0 || k===3){
      const slate=k===3;
      const row=y*(slate?16:8)+cloud*(slate?.018:.065)+veins*.009;
      const col=x*(slate?11:6)+floor(row)*.5+cloud*.064+veins*.012;
      const dx=abs(fract(col)-.5),dy=abs(fract(row)-.5);
      const joint=max(0,min(1,(max(dx,dy)+(slate?0:dx*dy*.24)-.424)*14));
      tone+=sin(43*floor(row)+17*floor(col))*22-joint*90;
      relief+=slate?fract(row)*75-joint*72:48-joint*117;
      moss=max(0,cloud+veins*.18-1.24)*.55;
      rough=177+cloud*12;
    }else if(k===5){tone+=veins*11;rough=123+cloud*30;}
    a.data.set([tone*(1-moss*.33)+tint,tone*(1-moss*.13),tone*(1-moss*.5)-tint,255],idx);
    p.data.set([relief,rough,0,255],idx);
  }
  base.putImageData(a,0,0);packed.putImageData(p,0,0);
  return {map:new T.CanvasTexture(base.canvas),detail:new T.CanvasTexture(packed.canvas)};
}
let maps:ReturnType<typeof atlas>|undefined;
export function masonry(far:boolean){
  if(far || typeof document==="undefined")return new T.MeshLambertMaterial({vertexColors:true});
  const {map,detail}=maps??=atlas();
  const mat=new T.MeshStandardMaterial({map,bumpMap:detail,roughnessMap:detail,bumpScale:.075,vertexColors:true});
  mat.onBeforeCompile=s=>{
    s.vertexShader="attribute float tile; varying float surfaceIndex;\n"+s.vertexShader.replace("#include <uv_vertex>",
      "#include <uv_vertex>\nsurfaceIndex=tile;");
    s.fragmentShader=`
      varying float surfaceIndex;
      // Differentiate before wrapping so a repeat never selects a coarse atlas mip.
      vec4 atlasSample(sampler2D tex, vec2 uv, vec2 dx, vec2 dy){
        float cell=floor(surfaceIndex+.5);
        vec2 size=vec2(3.,2.);
        vec2 pos=(vec2(mod(cell,3.),1.-floor(cell/3.))+.015625+.96875*fract(uv))/size;
        return textureGrad(tex,pos,dx*.96875/size,dy*.96875/size);
      }
      vec4 atlasSample(sampler2D tex, vec2 uv){
        return atlasSample(tex,uv,dFdx(uv),dFdy(uv));
      }
    `+s.fragmentShader.replace("#include <map_fragment>",T.ShaderChunk.map_fragment.replace("texture2D","atlasSample"))
      .replace("#include <roughnessmap_fragment>",T.ShaderChunk.roughnessmap_fragment.replace("texture2D","atlasSample")+`
        if(abs(surfaceIndex-4.)<.5){
          vec2 p=vMapUv;
          float pool=sin(2.3*p.x+sin(3.1*p.y))+cos(2.8*p.y-1.7*p.x)+.35*sin(7.*p.x+4.*p.y);
          float wet=smoothstep(.35,1.45,pool);
          roughnessFactor=mix(roughnessFactor,.115,wet);
          diffuseColor.rgb*=1.-.18*wet;
        }
      `)
      .replace("#include <bumpmap_pars_fragment>",T.ShaderChunk.bumpmap_pars_fragment
        .replaceAll(/texture2D\( bumpMap, ([^)]+) \)/g,"atlasSample(bumpMap, $1, dSTdx, dSTdy)"));
  };
  return mat;
}

function paint(sign:boolean){
  if(typeof document==="undefined")return null;
  const canvas=document.createElement("canvas");
  canvas.width=512;canvas.height=640;
  const c=canvas.getContext("2d")!;
  if(!sign){
    const glow=c.createRadialGradient(256,380,15,256,320,430);
    glow.addColorStop(0,"#ffd39a");glow.addColorStop(1,"#e78439");
    c.fillStyle=glow;c.fillRect(0,0,512,640);
    c.strokeStyle="#483623";c.lineWidth=11;
    for(let x=-640;x<1200;x+=142)for(const d of [-1,1]){
      c.beginPath();c.moveTo(x,0);c.lineTo(x+d*520,640);c.stroke();
    }
    c.fillStyle="#362519";c.fillRect(245,0,22,640);c.fillRect(0,310,512,18);
  }else{
    c.beginPath();c.moveTo(14,16);c.quadraticCurveTo(256,58,498,16);
    c.lineTo(490,410);c.quadraticCurveTo(482,559,256,625);
    c.quadraticCurveTo(30,559,22,410);c.closePath();
    c.fillStyle="#29483D";c.fill();c.clip();c.strokeStyle="#ce9d56";c.lineWidth=18;c.stroke();
    for(let i=0;i<550;i++){
      c.fillStyle=i%2?"#081b1850":"#bcc29a30";
      c.fillRect(245+255*Math.sin(i*32),i*1.2,100+80*Math.cos(i),1);
    }
    c.fillStyle="#fff3d5";
    c.fill(new Path2D("M320 292 Q354 284 374 308 Q388 252 330 231 Q330 165 275 148 L293 151 Q277 113 228 115 L212 85 L209 121 L188 103 L190 130 L141 174 Q133 193 160 195 L205 176 L188 218 L138 208 L97 255 L116 261 L149 230 L187 250 L145 254 L126 302 L144 299 L163 273 L222 271 Q234 301 282 301 L254 340 L215 350 L211 363 L269 360 L308 315 L325 347 L303 369 L326 369 L351 350 Z"));
    c.fillStyle="#29483D";c.beginPath();c.arc(186,152,5,0,Math.PI*2);c.fill();
    c.fillStyle="#f4c16d";c.textAlign="center";c.shadowColor="#101918";c.shadowOffsetY=5;
    for(const [word,y,size] of [["The",416,46],["Prancing",493,85],["Pony",570,87]] as const){
      c.font="bold italic "+size+"px Georgia,serif";c.fillText(word,256,y,420);
    }
  }
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;
  return t;
}
let lead:T.Texture|null,shield:T.Texture|null;
export function glass(){
  return new T.MeshBasicMaterial({map:lead??=paint(false),toneMapped:false});
}
export function ponySign(){
  return new T.MeshBasicMaterial({map:shield??=paint(true),alphaTest:.5,side:T.DoubleSide});
}
export function skyline(id:string){
  const n=128,pixels=new Uint8Array(n*n*4);
  const trees=id==="bree-hill",gate=id==="bree-gates",inn=id==="bree-pony";
  for(let i=0;i<n;i++){
    const height=trees?73+26*Math.cos(i*.24)+18*Math.sin(i*.49):gate?55+8*Math.sin(i)+(i<10||i>117?52:0):
      115-36*Math.abs(Math.sin(i*Math.PI*(inn?3:14)/128))-12*Math.cos(i*.4);
    for(let j=0;j<height;j++){
      const c=44+Math.floor(j*.31);
      pixels.set(trees||gate?[c-7,c,c-24,255]:j<65 && i%9<2 && j%32<9?[218,153,84,255]:[c,c-4,c-9,255],(j*n+i)*4);
    }
  }
  const map=new T.DataTexture(pixels,n,n);map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,alphaTest:.5}));
  sprite.scale.set(inn?28:trees?72:127,trees?17:gate?8:13,1);
  sprite.position.y=sprite.scale.y/2-(trees?5:1);
  return sprite;
}

let flameMap:T.CanvasTexture|undefined;
export function hearthGlow(){
  if(!flameMap && typeof document!=="undefined"){
    const canvas=document.createElement("canvas");
    canvas.width=96;canvas.height=192;
    const c=canvas.getContext("2d")!,pixels=c.createImageData(96,192);
    for(let j=0;j<192;j++)for(let i=0;i<96;i++){
      const y=1-j/191,x=i/47.5-1;
      const curl=.23*y*Math.sin(10*y)+.08*Math.sin(16*y);
      const width=(.87-.68*y)*(.94+.06*Math.sin(21*y));
      const radius=Math.hypot((x-curl)/width,(y-.24)/(y<.24?.24:.76));
      const heat=1-T.MathUtils.smoothstep(radius,0,1);
      pixels.data.set([255,43+211*heat,6+189*heat**3,192*heat],4*(j*96+i));
    }
    c.putImageData(pixels,0,0);
    flameMap=new T.CanvasTexture(canvas);flameMap.colorSpace=T.SRGBColorSpace;
  }
  const material=new T.MeshBasicMaterial({map:flameMap??null,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false});
  material.forceSinglePass=true;
  return material;
}

let canopy:T.Texture|undefined;
export function foliage(){
  if(!canopy && typeof document!=="undefined"){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=256;
    const c=canvas.getContext("2d")!;
    c.fillStyle="#606458";c.fillRect(0,0,256,256);
    let seed=77;
    const jitter=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<480;i++){
      const x=256*jitter(),y=256*jitter(),tone=70+118*jitter();
      for(let j=0;j<17;j++){
        const angle=j*2.4,t=tone+64*jitter();
        c.fillStyle="rgb("+t+","+t+","+(t*.91)+")";
        c.beginPath();
        c.ellipse(x+11*Math.cos(angle)*jitter(),y+10*Math.sin(angle)*jitter(),2,4,angle,0,2*Math.PI);
        c.fill();
      }
    }
    canopy=new T.CanvasTexture(canvas);
    canopy.wrapS=canopy.wrapT=T.RepeatWrapping;
    canopy.repeat.set(3,2);
  }
  return new T.MeshStandardMaterial({map:canopy??null,roughness:.82,
    emissive:0x263316,emissiveMap:canopy??null});
}

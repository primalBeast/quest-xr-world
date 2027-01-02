import * as T from "three";

export const wind={value:0};
export const tiles=["oak","blossom","willow","hawthorn","foxglove","lupine","daisy","hollyhock","lavender","grass","apple","reed"] as const;
export type Plant=typeof tiles[number];
const tau=Math.PI*2;

// One sheet for all cutouts. Draw in tile pixels, leaving a gutter for mip filtering.
function atlas(){
  const canvas=document.createElement("canvas");
  canvas.width=2048;canvas.height=1536;
  const c=canvas.getContext("2d")!;
  let seed=837;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function oval(x:number,y:number,w:number,h:number,a:number,color:string){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,a,0,tau);c.fill();
  }
  function line(x:number,y:number,u:number,v:number,width:number,color:string){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  }
  function leaf(x:number,y:number,a:number,l:number,oak=false,narrow=false){
    c.save();c.translate(x,y);c.rotate(a);
    const w=l*(narrow?.095:.32),light=23+rand()*25;
    const tone=(v:number)=>`hsl(${75+rand()*23} 42% ${v}%)`;
    for(const s of [-1,1]){
      c.fillStyle=tone(light+4*s);c.beginPath();c.moveTo(0,0);
      if(oak){
        for(let j=0;j<4;j++){
          const d=-l*j/4;
          c.bezierCurveTo(s*w*1.38,d-l*.1,s*w*1.17,d-l*.32,s*w*(j===3?0:.44),d-l*.25);
        }
      }else c.bezierCurveTo(s*w,-l*.24,s*w*1.5,-l*.58,0,-l);
      c.fill();
      for(let j=1;j<=3;j++)line(0,-l*j*.19,s*w*.72,-l*(j*.19+.17),.65,"#e5ef9b77");
    }
    line(0,0,0,-l*.92,l*.026,"#e2e699aa");c.restore();
  }
  function bloom(x:number,y:number,r:number,color:string,n=5){
    const phase=rand()*tau;
    for(let j=0;j<n;j++){
      const a=j*tau/n+phase,u=x+r*.52*Math.cos(a),v=y+r*.52*Math.sin(a);
      oval(u,v,r*.57,r*(n>6?.14:.39),a,color);
      line(x,y,u,v,r*.12,"#84244244");
    }
    oval(x,y,.27*r,.27*r,0,"#d18b23");oval(x-1,y-1,.15*r,.15*r,0,"#ffe875");
  }
  tiles.forEach((kind,i)=>{
    c.save();c.translate(i%4*512,Math.floor(i/4)*512);
    c.beginPath();c.rect(6,6,500,500);c.clip();
    if(kind==="willow"){
      // Taper the spray at both ends so no clipped row of leaves traces
      // the quad. Keep the extra shoots independent of the other tiles.
      const shoot=(j:number)=>{
        const base=52+408*((j*7)%23)/22;
        let x=base,y=14+rand()*62+42*((base-256)/210)**2;
        const n=13+Math.floor(rand()*7);
        const step=(494-y)/19;
        for(let b=0;b<n;b++){
          const u=base+12*Math.sin(j+b*.36);
          line(x,y,u,y+step,1.6,"#716738");
          for(const s of [-1,1])leaf(x,y,s*(2.55+rand()*.49),(35+rand()*21)*(1-.48*b/n),false,true);
          x=u;y+=step;
        }
      };
      for(let j=0;j<11;j++)shoot(j);
      const savedSeed=seed;
      for(let j=11;j<23;j++)shoot(j);
      seed=savedSeed;
    }else if(["oak","hawthorn","blossom","apple"].includes(kind)){
      const pink=kind==="blossom";
      if(kind==="hawthorn"){
        // A shaded, opaque centre doubles as the closed hedge core texture.
        const savedSeed=seed;
        oval(256,256,141,141,0,"#30451c");
        for(let j=0;j<210;j++){
          const a=j*2.4,r=146*Math.sqrt(rand());
          leaf(256+r*Math.cos(a),256+r*Math.sin(a),a+rand()*2,24+rand()*28);
        }
        seed=savedSeed;
      }
      for(let j=0;j<19;j++){
        const a=j*2.4,r=109+rand()*108,dx=Math.cos(a),dy=Math.sin(a);
        // Offset twig origins to break up the repeated radial pattern.
        let x=201+rand()*110,y=211+rand()*110;
        for(let b=1;b<=7;b++){
          const u=x+dx*r/7+rand()*22-11,v=y+dy*r/7+rand()*22-11;
          line(x,y,u,v,5-b*.53,"#503d27");
          for(const s of [-1,1]){
            const angle=a+Math.PI/2+s*(.46+rand());
            const l=(kind==="oak"?32:30)*(.7+.6*rand());
            if(!pink || rand()<.24)leaf(u,v,angle,l,kind==="oak");
            if(pink && rand()>.17){
              const px=u+21*Math.sin(angle),py=v-21*Math.cos(angle);
              line(u,v,px,py,1.6,"#653e32");
              bloom(px,py,6+rand()*9,["#ffeef2","#ef9bb8","#ffd3e1","#fffcf2"][b%4]);
            }
          }
          if(kind==="apple" && b===6 && j%3===0){
            oval(u,v,13,14,0,"#a83921");oval(u-4,v-5,5,6,0,"#ee8350");
          }
          x=u;y=v;
        }
      }
    }else if(kind==="grass" || kind==="reed"){
      const reed=kind==="reed";
      for(let j=0;j<68;j++){
        const x=65+rand()*382,h=105+rand()*356,d=(rand()-.5)*156;
        c.fillStyle=`hsl(${71+rand()*29} 42% ${22+rand()*27}%)`;
        c.beginPath();c.moveTo(x,510);c.quadraticCurveTo(x,510-h*.8,x+d,510-h);
        c.quadraticCurveTo(x+9,510-h*.77,x+12,510);c.fill();
        if(reed && j%17===0){
          line(x,510,x,100,4,"#797431");oval(x,89,8,43,0,"#693f21");
        }
      }
    }else{
      const daisy=kind==="daisy",lav=kind==="lavender",holly=kind==="hollyhock";
      for(let j=0;j<(lav?24:daisy?15:6);j++){
        const x=65+rand()*382,y=38+rand()*149,base=256+(x-256)*.63;
        line(base,510,x,y,lav?3:5,"#54712d");
        for(let b=0;b<12;b++){
          const t=b*.047;
          leaf(base+(x-base)*t,499-(499-y)*t,(b%2?1:-1)*(.55+rand()),(lav?26:56)+rand()*32,false,lav);
        }
        if(daisy)bloom(x,y,17+rand()*14,"#fff9e3",14);
        else for(let b=0;b<18;b++){
          const t=b*.025,u=x+(base-x)*t,v=y+(510-y)*t,s=b%2?1:-1,r=4+b*.65;
          if(holly){
            if(b%3===0)bloom(u+s*r,v,r*2.35,j%2?"#d7436b":"#ffada0");
          }else if(kind==="foxglove"){
            oval(u+s*r,v,r*.8,r*1.32,-s*.59,j%2?"#bf4d89":"#ffadc7");
            oval(u+s*r*1.55,v+r*.74,r*.65,r*.46,-s*.3,"#ffe6ed");
            oval(u+s*r*1.55,v+r*.74,r*.34,r*.27,0,"#832157");
          }else{
            oval(u+s*r*.72,v,lav?4:r,lav?7:r*.72,s*.6,lav?"#9474c3":b%3?"#7455ba":"#b6a0ed");
          }
        }
      }
    }
    c.restore();
  });
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  return map;
}

let sheet:T.CanvasTexture|undefined;
const materials=new Map<boolean,T.MeshStandardMaterial>();
export function foliage(grass=false){
  const cached=materials.get(grass);
  if(cached)return cached;
  const map=typeof document==="undefined"?null:(sheet??=atlas());
  const mat=new T.MeshStandardMaterial({map,alphaTest:.31,side:T.DoubleSide,vertexColors:true,
    bumpMap:map,bumpScale:.028,roughness:.91});
  mat.name=grass?"shire-lawn":"shire-foliage";
  mat.customProgramCacheKey=()=>mat.name;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.shireTime=wind;
    shader.vertexShader="uniform float shireTime; attribute float flex;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      vec3 anchor=position;
      #ifdef USE_INSTANCING
        anchor+=instanceMatrix[3].xyz;
      #endif
      float phase=shireTime*1.24+dot(anchor.xz,vec2(.72,.48));
      transformed.xz+=flex*vec2(sin(phase)+.23*sin(phase*2.14),.6*cos(phase*1.32));
      ${grass?`float fade=1.-smoothstep(7.,22.,distance(cameraPosition.xz,(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xz));
      transformed*=fade;`:""}
    `);
    shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      roughnessFactor-=.22*diffuseColor.g;
    `);
  };
  materials.set(grass,mat);
  return mat;
}

export function card(kind:Plant,w:number,h:number,bend=0){
  const g=new T.PlaneGeometry(w,h,bend?2:1,1),{uv,position:p}=g.attributes;
  const i=tiles.indexOf(kind),flex=[];
  for(let j=0;j<p.count;j++){
    const u=uv.getX(j),v=uv.getY(j);
    p.setZ(j,bend*(1-4*(u-.5)**2));
    flex.push(kind==="willow"?.14*(1-v):.045*v);
    uv.setXY(j,(i%4+u)/4,1-(Math.floor(i/4)+1-v)/3);
  }
  g.setAttribute("flex",new T.Float32BufferAttribute(flex,1));
  if(bend)g.computeVertexNormals();
  return g;
}

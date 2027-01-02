import * as T from "three";
import { surface } from "./ereborMaterials.ts";

export const caveOriginX = { value: 0 };

// Only remove fragments inside the two collars. Keep the surface above
// the vault intact even when a coarse terrain triangle spans the entrance.
export const portalCuts=`
  vec3 mouth=terrainPoint-(terrainPoint.x<3640.?vec3(3520.,662.,3470.):vec3(3760.,718.,3510.));
  float intoBore=mouth.x*(terrainPoint.x<3640.?1.:-1.);
  if(intoBore>=0. && intoBore<9. && abs(mouth.z)<3.55 && mouth.y>-.08 && mouth.y<7.4)discard;
  vec2 ridge=abs(terrainPoint.xz-vec2(3495.,3480.));
  float shadow=(1.-smoothstep(390.,415.,ridge.x))*(1.-smoothstep(52.,80.,ridge.y));
  if(shadow>0.){
    vec3 slope=transformNormalByInverseViewMatrix(vNormal,viewMatrix);
    n=normalize(mix(n,vec3(slope.x,-slope.z,slope.y),shadow));
    vec3 w=pow(abs(slope),vec3(4.));
    w/=dot(w,vec3(1.));
    vec3 p=terrainPoint*.056;
    p.y+=.23*p.x;
    float strata=texture2D(cliff,p.zy).g*w.x+texture2D(cliff,p.xz).g*w.y+texture2D(cliff,p.xy).g*w.z;
    float fleck=meadow(p.xz*4.+p.y)+.57*meadow(p.xz*25.-p.y);
    vec3 basalt=vec3(.055,.061,.066)*clamp(.31+3.7*strata+.46*fleck,.24,1.84);
    diffuseColor.rgb=mix(diffuseColor.rgb,basalt,shadow);
  }
`;

// Periodic value noise shared by the relief and albedo. Distort the
// coarse fracture network with finer grain to avoid parallel streaks.
function weathered(kind:string){
  const n=256,data=new Uint8Array(n*n*4);
  const {floor,abs,min,max}=Math;
  const hash=(x:number,y:number)=>{
    let h=Math.imul(x+15731*y,0x45d9f3b);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    return (h>>>0)/4294967296;
  };
  function noise(u:number,v:number,size:number){
    const x=floor(u*size),y=floor(v*size),a=u*size-x,b=v*size-y;
    const at=(i:number,j:number)=>hash(i&(size-1),j&(size-1));
    return (1-b)*((1-a)*at(x,y)+a*at(x+1,y))+b*((1-a)*at(x,y+1)+a*at(x+1,y+1))-.5;
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n,grit=hash(i,j)-.5;
    const fine=.52*noise(u,v,32)+.32*noise(u,v,64)+.23*noise(u,v,128);
    const field=noise(u,v,4)+.65*noise(u,v,8)+.43*noise(u,v,16)+.41*fine;
    let h=.69+.48*field+.72*fine+.28*grit;
    if(kind==="stone"){
      const row=v*6+.075*fine,col=u*4+.5*floor(row)+.08*fine;
      const edge=min(abs(row-Math.round(row)),abs(col-Math.round(col)));
      h=.29+.59*h;
      h+=.37*(hash(floor(col)&3,floor(row)%6)-.5)-.48*max(0,1-edge*17);
    }else if(kind==="granite"){
      // Displace a periodic cellular fracture network. The gap between
      // the closest two nuclei gives a narrow fissure with a lighter lip.
      const x=u*4+.34*field,y=v*4+.24*field+.12*fine;
      let first=10,second=10,facet=0;
      for(let a=floor(x)-1;a<=floor(x)+1;a++)for(let b=floor(y)-1;b<=floor(y)+1;b++){
        const seed=hash(a&3,b&3),d=(x-a-seed)**2+(y-b-hash((a&3)+11,b&3))**2;
        if(d<first){second=first;first=d;facet=seed;}
        else second=min(second,d);
      }
      const gap=second-first;
      h+=.32*(facet-.5)-.57*max(0,1-gap*17)+.12*max(0,1-abs(gap-.08)*19);
    }else{
      const crease=abs(Math.sin(2*Math.PI*(v*11+field*1.8+.23*fine)));
      h=.58+.29*field+.47*fine+.21*grit-.28*max(0,1-crease*3)+.12*crease;
    }
    const c=255*min(1,max(.1,h));
    data.set([c,c*.98,c*.94,255],(j*n+i)*4);
  }
  const t=new T.DataTexture(data,n,n);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}
const maps=new Map<string,T.DataTexture>();

export function stone(kind:"stone"|"granite"|"leather",interior=false,vertices=true){
  const m=surface(kind);
  if(!maps.has(kind))maps.set(kind,weathered(kind));
  m.map=m.bumpMap=maps.get(kind)!;
  m.roughnessMap=m.map;
  m.bumpScale=kind==="leather"?.31:.26;
  m.vertexColors=vertices;
  m.roughness=kind==="leather"?.84:interior?.72:.94;
  // Restrained baked skylight. Limit direct sun through the buried vault
  // and leave a cool diffuse floor even at midnight.
  const base=m.onBeforeCompile;
  m.onBeforeCompile=(shader,r)=>{
    base.call(m,shader,r);
    // Offset the stone grain per instance so a fissure cannot repeat
    // in the same place down the entire flight of stairs.
    if(kind==="granite")shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vMapUv+=fract(instanceMatrix[3].xy*vec2(.73,.47));
        vBumpMapUv=vMapUv;
        vRoughnessMapUv=vMapUv;
      #endif`);
    if(interior){
      shader.uniforms.caveOriginX=caveOriginX;
      shader.vertexShader=shader.vertexShader
        .replace("#include <common>","#include <common>\nuniform float caveOriginX;\nvarying float vCaveX;")
        .replace("#include <project_vertex>",`#include <project_vertex>
          vec4 caveLocal=vec4(transformed,1.0);
          #ifdef USE_INSTANCING
            caveLocal=instanceMatrix*caveLocal;
          #endif
          vCaveX=(modelMatrix*caveLocal).x+caveOriginX;`);
    }
    if(interior)shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying float vCaveX;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>", interior ? `
      vec3 rockNormal=inverseTransformDirection(normal,viewMatrix);
      float rim=max(0.,dot(rockNormal,vec3(-.35,.81,-.47)));
      float caveDepth=min(vCaveX-3520.0,3760.0-vCaveX);
      float caveDark=smoothstep(1.0,28.0,caveDepth);
      outgoingLight=outgoingLight*mix(.42,1.0,caveDark);
      outgoingLight+=diffuseColor.rgb*vec3(.53,.63,.71)*(1.0-caveDark);
      outgoingLight+=diffuseColor.rgb*vec3(.016,.018,.022)*caveDark;
      outgoingLight+=diffuseColor.rgb*vec3(.73,.93,1.08)*rim*rim*(1.0-caveDark);
      ${kind==="leather"?`
        float shell=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        outgoingLight+=diffuseColor.rgb*vec3(.65,.62,.59)*(.5+.5*rockNormal.x)*(1.0-caveDark*.72);
        outgoingLight+=vec3(.005,.009,.013)*max(0.,rockNormal.y);
        outgoingLight+=vec3(.086,.16,.21)*shell*shell*max(.23,rockNormal.y)*(1.0-caveDark*.55);
      `:""}
      #include <opaque_fragment>` : `
      vec3 rockNormal=inverseTransformDirection(normal,viewMatrix);
      float rim=max(0.,dot(rockNormal,vec3(-.35,.81,-.47)));
      outgoingLight=outgoingLight*.32+diffuseColor.rgb*vec3(.48,.58,.65);
      outgoingLight+=diffuseColor.rgb*vec3(.73,.93,1.08)*rim*rim;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey=()=>"cirith-"+kind+interior+"-cave";
  return m;
}

let silk:T.DataTexture|undefined;
export function webs(){
  if(!silk){
    const n=512,data=new Uint8Array(n*n*4);
    // Draw sparse load-bearing threads first, then fan fibres from
    // broken sections of each thread. Leave the tears completely empty.
    let seed=318;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    function strand(x:number,y:number,u:number,v:number,sag:number,width:number){
      const shade=118+random()*108;
      for(let i=0;i<=n*2;i++){
        const t=i/(2*n),col=Math.floor(n*(x+(u-x)*t));
        const row=Math.floor(n*(y+(v-y)*t-4*sag*t*(1-t)));
        if(col<0 || col>=n || row<0 || row>=n-2)continue;
        for(let k=0;k<width;k++)data.set([shade*.92,shade*.98,shade,255],4*(col+n*(row+k)));
      }
    }
    for(let j=0;j<13;j++){
      const x=random()*.26,u=.72+random()*.28,y=.62+.37*random(),v=.48+.5*random(),sag=.09+.43*random();
      strand(x,y,u,v,sag,j%4?1:2);
      const t=random(),a=x+(u-x)*t,b=y+(v-y)*t-4*sag*t*(1-t);
      const dx=(random()-.5)*.56,dy=-.44*random();
      for(let i=0;i<8+j%7;i++){
        const q=Math.min(1,t+random()*.38);
        strand(x+(u-x)*q,y+(v-y)*q-4*sag*q*(1-q),a+dx+.085*random(),b+dy+.14*random(),.058*random(),1);
      }
    }
    silk=new T.DataTexture(data,n,n);
    silk.magFilter=T.LinearFilter;silk.minFilter=T.LinearMipmapLinearFilter;silk.generateMipmaps=true;silk.needsUpdate=true;
  }
  const silkLight=new T.MeshLambertMaterial({map:silk,alphaTest:.21,side:T.DoubleSide,color:0xc5ced2});
  silkLight.onBeforeCompile=(shader)=>{
    shader.uniforms.caveOriginX=caveOriginX;
    shader.vertexShader=shader.vertexShader
      .replace("#include <common>","#include <common>\nuniform float caveOriginX;\nvarying float vCaveX;")
      .replace("#include <project_vertex>",`#include <project_vertex>
        vec4 caveLocal=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          caveLocal=instanceMatrix*caveLocal;
        #endif
        vCaveX=(modelMatrix*caveLocal).x+caveOriginX;`);
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <common>","#include <common>\nvarying float vCaveX;")
      .replace("#include <opaque_fragment>",`
        float caveDepth=min(vCaveX-3520.0,3760.0-vCaveX);
        outgoingLight*=mix(1.0,.22,smoothstep(1.0,28.0,caveDepth));
        #include <opaque_fragment>`);
  };
  silkLight.customProgramCacheKey=()=>"cirith-webs-cave";
  return silkLight;
}

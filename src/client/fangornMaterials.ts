import * as T from "three";
import { night } from "./isengardLighting.ts";
import { maps } from "./shireMaterials.ts";

export const forestMist=new T.Uniform(0);

export const forestSurface=`
  if(woodland.x>0.){
    vec2 p=terrainPoint.xz;
    float drift=meadow(p*.14)+.34*grain(p*1.6);
    float trail=1.-smoothstep(1.34,2.15,woodland.y+.44*drift);
    vec2 earthUV=p*.39+.067*drift;
    vec2 litter=mat2(.86,-.51,.51,.86)*p;
    float speck=meadow(litter*vec2(8.,14.)+drift*2.7);
    float moss=smoothstep(-.16,.23,drift+.22*speck)*(1.-trail);
    vec3 loam=mix(vec3(.079,.053,.031),vec3(.115,.155,.049),moss);
    loam=mix(loam,vec3(.173,.114,.063),trail*.72);
    float leaves=smoothstep(.29,.48,speck+.28*grain(p*4.)+.24*drift)*closeUp;
    loam+=leaves*vec3(.048,.027,.012);
    loam*=.46+3.4*texture2D(dirtColor,earthUV).rgb;
    loam*=.77+1.7*texture2D(grassColor,litter*.17).ggg;
    loam*=1.-.68*woodland.z;
    float sun=smoothstep(.18,.55,meadow(p*.22)+.44*meadow(p*.88));
    loam*=.62+.35*speck+.31*drift+sun*1.23;
    groundSlope+=woodland.x*closeUp*.65*(texture2D(dirtNormal,earthUV).rg*2.-1.);
    diffuseColor.rgb=mix(diffuseColor.rgb,loam,woodland.x);
  }
`;

// Periodic ridged bark, lichen flecks and perforated leaf cover in one lookup.
let atlas:T.DataTexture|undefined;
function grain(){
  if(atlas)return atlas;
  const n=256,pixels=new Uint8Array(n*n*4);
  const {sin,cos,PI,abs,min,max}=Math;
  let seed=739;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i*2*PI/n,y=j*2*PI/n;
    const grit=((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
    const waves=sin(x*4+cos(y*3))+sin(y*2+sin(x*3))+.21*sin(x*18+y*6);
    const crease=abs(sin(x*7+waves*1.6+.35*sin(6*y+3*x)));
    const fibre=sin(x*68+waves*3+sin(y*7));
    const relief=min(1,max(.08,.59+.24*crease-.44*max(0,1-3*crease)+grit*.43+.13*fibre));
    const tuft=sin(x*7+y*9+waves)+cos(y*16-sin(x*12))+.64*sin(x*26+y*19)+grit;
    pixels.set([relief*255,tuft>1.8?210:0,min(255,max(0,142+tuft*69)),0],4*(j*n+i));
  }
  // Thousands of overlapping leaf pairs, dense at the core and broken at the edges.
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<1070;i++){
    const a=rand()*6.283,r=rand()*(99+16*sin(7*a)+9*cos(13*a)),b=rand()*6.28;
    const x=128+cos(a)*r,y=128+sin(a)*r;
    for(let j=0;j<3;j++){
      const u=Math.round(x+cos(b)*j*6),v=Math.round(y+sin(b)*j*6),c=cos(b+j*2),s=sin(b+j*2),tone=110+rand()*145;
      for(let f=-6;f<=6;f++)for(let g=-6;g<=6;g++){
        if(u+f<0 || u+f>=n || v+g<0 || v+g>=n)continue;
        if(((f*c+g*s)/6)**2+((g*c-f*s)/2.6)**2<1)pixels[((v+g)*n+u+f)*4+3]=tone;
      }
    }
  }
  atlas=new T.DataTexture(pixels,n,n);
  atlas.wrapS=atlas.wrapT=T.RepeatWrapping;
  atlas.generateMipmaps=true;atlas.minFilter=T.LinearMipmapLinearFilter;atlas.magFilter=T.LinearFilter;
  atlas.needsUpdate=true;
  return atlas;
}

export function woodMaterial(mist:T.Uniform<number>,detail=true){
  const mat=detail?new T.MeshStandardMaterial({roughness:.97}):new T.MeshLambertMaterial();
  if(mat instanceof T.MeshStandardMaterial){
    mat.normalMap=maps("bark")?.normalMap??null;
    mat.normalScale.setScalar(.86);
  }
  mat.vertexColors=true;mat.side=T.DoubleSide;mat.forceSinglePass=true;
  mat.customProgramCacheKey=()=>detail?"fangorn-grain":"fangorn-distant";
  mat.onBeforeCompile=shader=>{
    shader.uniforms.woodMist=mist;
    shader.uniforms.night=night;
    if(detail){
      shader.uniforms.rind={value:grain()};
      shader.uniforms.barkMap={value:maps("bark")?.map};
    }
    shader.vertexShader=`varying vec2 coverage;
      attribute float leaf;
      varying vec3 woodUV;
    `+shader.vertexShader.replace("#include <color_vertex>",`
      vColor=vec4(color,1.);
      woodUV=vec3(uv,leaf);
      coverage=vec2(0.,1.);
      #ifdef USE_INSTANCING_COLOR
        coverage=instanceColor.xy;
        vColor.rgb*=instanceColor.z;
      #endif
    `);
    shader.fragmentShader=`varying vec2 coverage;
      varying vec3 woodUV;
      uniform float woodMist,night;
      uniform sampler2D rind,barkMap;
    `+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float noiseCut=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(noiseCut<coverage.x || noiseCut>=coverage.y)discard;
      ${detail?`
        vec4 grain=texture2D(rind,woodUV.xy);
        if(woodUV.z>1.5){
          float fibre=texture2D(rind,woodUV.xy*vec2(.54,.25)).r;
          if(fibre<.54+.2*woodUV.y)discard;
          diffuseColor.rgb*=.6+.7*grain.b;
        }else if(woodUV.z>.5){
          if(grain.a<.32)discard;
          diffuseColor.rgb*=.36+grain.a*grain.a*(.81+grain.b);
        }else if(woodUV.z<-.5){
          diffuseColor.rgb*=.67+.56*grain.b;
        }else{
          diffuseColor.rgb*=.18+1.61*grain.r*grain.r;
          diffuseColor.rgb*=.59+5.1*texture2D(barkMap,woodUV.xy).rgb;
          diffuseColor.rgb+=grain.g*vec3(.053,.063,.033);
        }
      `:""}
    `).replace("#include <opaque_fragment>",`
      // Diffuse light transmitted through the canopy, including back faces.
      outgoingLight+=diffuseColor.rgb*(1.-night)*(woodUV.z>.5?.31:.097);
      float haze=woodMist*smoothstep(12.,83.,length(vViewPosition));
      outgoingLight=mix(outgoingLight,vec3(.097,.116,.092)*(1.-.86*night),haze*.83);
      #include <opaque_fragment>
    `);
  };
  return mat;
}

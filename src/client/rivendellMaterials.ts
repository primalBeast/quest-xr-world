import * as T from "three";
import { buildingMaterial } from "./shireMaterials.ts";
import { foliage, wind } from "./shirePlants.ts";
import { night } from "./isengardLighting.ts";

function finish(kind:"stone"|"wood"|"slate"|"moss"){
  const mat=buildingMaterial(kind).clone();
  mat.name="Imladris "+kind;
  mat.side=T.DoubleSide;
  mat.normalScale.setScalar(kind==="moss"?.92:.36);
  mat.roughness=kind==="slate"?.62:.87;
  mat.customProgramCacheKey=()=>mat.name;
  mat.onBeforeCompile=s=>{
    s.vertexShader="varying float altitude;\n"+s.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n altitude=position.y;");
    s.fragmentShader="varying float altitude;\n"+s.fragmentShader.replace("#include <map_fragment>",`
      #ifdef USE_MAP
        vec2 p=vMapUv;
        float grain=texture2D(map,p).g;
        float stain=texture2D(map,p*vec2(.43,.097)).r;
        diffuseColor.rgb*=clamp(.51+grain*1.74+stain*.69,.47,1.35);
        ${kind==="stone" || kind==="slate"?`
          vec2 tile=p*${kind==="stone"?"vec2(1.75,4.6)":"vec2(6.,8.)"};
          tile.x+=.5*mod(floor(tile.y),2.);
          vec2 edge=.5-abs(fract(tile)-.5);
          float seam=1.-smoothstep(.009,.065,min(edge.x,edge.y)+grain*.04);
          diffuseColor.rgb*=1.-.47*seam*(1.-smoothstep(.12,.6,length(fwidth(tile))));
          ${kind==="slate"?`
            float band=abs(fract((floor(tile.y)+abs(fract(tile.x/12.)-.5)*11.)/13.)-.5);
            diffuseColor.rgb*=mix(vec3(.84,1.,.97),vec3(1.7,1.13,.76),1.-smoothstep(.025,.09,band));
            diffuseColor.rgb*=.74+.36*fract(tile.y);`:`
            float wet=1.-smoothstep(-5.,.3,altitude+2.*stain);
            diffuseColor.rgb*=mix(vec3(1.),vec3(.37,.53,.31),wet);`}
        `:""}
      #endif
    `);
  };
  return mat;
}
export const limestone=finish("stone"),timber=finish("wood"),shingles=finish("slate"),ledge=finish("moss");
export const distant=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
export const light=new T.MeshStandardMaterial({vertexColors:true,emissive:0xff982f,side:T.DoubleSide});
light.onBeforeCompile=s=>{
  s.uniforms.dusk=night;
  s.fragmentShader="uniform float dusk;\n"+s.fragmentShader.replace("#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n totalEmissiveRadiance*=.06+2.3*dusk;");
};

// Preserve the fine oak cutout but let the crown's vertex colour set the season.
export function canopy(){
  const mat=foliage().clone();
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`
      #ifdef USE_MAP
        vec4 leaf=texture2D(map,vMapUv);
        diffuseColor*=vec4(vec3(.48+2.6*leaf.g),leaf.a);
      #endif
    `);
  };
  return mat;
}

const noise=`
  float rand2(vec2 p){return fract(sin(dot(mod(p,256.),vec2(13.71,79.83)))*4375.8);}
  float spray(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(rand2(i),rand2(i+vec2(1,0)),f.x),
      mix(rand2(i+vec2(0,1)),rand2(i+1.),f.x),f.y);
  }
`;
// UV.y is cumulative downstream distance in metres, including vertical drops.
// Vertex red identifies impacts, green the fast falling sections and blue the fade into the pool.
export const torrent=new T.MeshStandardMaterial({roughness:.23,vertexColors:true,side:T.DoubleSide,
  transparent:true,depthWrite:false,forceSinglePass:true});
torrent.onBeforeCompile=s=>{
  s.uniforms.dusk=night;
  s.uniforms.seconds=wind;
  s.vertexShader="varying vec2 flow;\n"+s.vertexShader.replace("#include <begin_vertex>",
    "#include <begin_vertex>\n flow=uv;");
  s.fragmentShader="uniform float seconds,dusk; varying vec2 flow;\n"+noise+s.fragmentShader.replace("#include <emissivemap_fragment>",`
    float t=mod(seconds,1024.);
    vec2 q=vec2(flow.x*24.,flow.y*.19-t*2.2);
    q.x+=.48*spray(q*.36)+.21*sin(flow.y*.83+t);
    float threads=spray(q*vec2(3.4,.76))*.52+spray(q)*.48;
    float froth=smoothstep(.42,.91,threads+.24*vColor.g+.52*pow(vColor.r,4.));
    float rim=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
    diffuseColor.rgb=mix(vec3(.043,.21,.22),vec3(.86,.95,1.),froth)+.24*rim;
    diffuseColor.a=smoothstep(0.,.074,min(flow.x,1.-flow.x))*(.62+.36*froth);
    diffuseColor.a*=1.-smoothstep(.04,1.,vColor.b+.17*(threads-.5));
    diffuseColor.rgb*=mix(vec3(1.),vec3(.53,.7,.87),dusk);
    totalEmissiveRadiance+=mix(vec3(.06,.09,.11),vec3(.004,.009,.016),dusk)*(froth+rim);
  `);
};
export const mist=new T.MeshStandardMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
mist.onBeforeCompile=s=>{
  s.uniforms.seconds=wind;
  s.uniforms.dusk=night;
  s.vertexShader="varying vec2 plume;\n"+s.vertexShader.replace("#include <begin_vertex>",
    "#include <begin_vertex>\n plume=uv;");
  s.fragmentShader="uniform float seconds,dusk; varying vec2 plume;\n"+noise+s.fragmentShader.replace("#include <map_fragment>",`
    // Surface foam shares the spray batch, with U shifted into [2,3].
    bool pool=plume.x>1.5;
    vec2 p=vec2(pool?plume.x-2.:plume.x,plume.y)*2.-1.;
    float haze=spray(p*2.4-vec2(.13,.68)*mod(seconds,1024.));
    float radius=length(p);
    float opacity=(.15+.47*haze)*(1.-smoothstep(.09,1.,radius));
    if(pool){
      float bubbles=spray(p*19.+haze);
      float r=radius+.16*(haze-.5)+.075*(bubbles-.5);
      float rings=abs(fract(r*3.-seconds*.24)-.5);
      opacity=(1.-smoothstep(.61,.97,r))*(.4+.6*bubbles)*
        max(1.-smoothstep(.17,.55,r),1.-smoothstep(.05,.35,rings));
    }
    diffuseColor=vec4(vec3(.83,.93,1.),opacity);
    totalEmissiveRadiance+=mix(vec3(.13,.17,.2),vec3(.006,.013,.022),dusk);
  `);
};

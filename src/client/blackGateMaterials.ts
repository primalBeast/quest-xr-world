import * as T from "three";
import { cliffTexture } from "./textures.ts";
import { night } from "./isengardLighting.ts";
import { buildingMaterial } from "./shireMaterials.ts";

// Use the same view-space glint at all distances. Scale the night fill
// by the weathered vertex tint so recessed plates stay darker than straps.
const moonFill=`
  vec3 sky=mix(vec3(.53),vec3(.54,.66,.86),dusk);
  float rim=grazing*grazing;
  totalEmissiveRadiance+=sky*diffuseColor.rgb
    +vec3(.016,.021,.029)*rim*(.6+1.3*dusk);
`;

// Retain the CC0 normal and roughness channels. Sample the same albedo at
// three scales for pits, long rain streaks and deposits of pale windblown ash.
function surface(kind:"stone"|"slate"|"dirt"){
  const iron=kind==="slate",rock=kind==="dirt";
  const m=buildingMaterial(kind).clone();
  m.name="Morannon "+kind;
  m.normalScale.setScalar(rock?.74:.28);
  m.roughness=rock?.97:.72;
  m.metalness=rock?.04:.61;
  m.customProgramCacheKey=()=>"morannon-"+kind;
  m.onBeforeCompile=s=>{
    s.uniforms.dusk=night;
    if(kind==="dirt")s.uniforms.gneiss={value:cliffTexture()};
    s.fragmentShader=(kind==="dirt"?"uniform sampler2D gneiss;\n":"")+"uniform float dusk;\n"+s.fragmentShader.replace("#include <map_fragment>",`
      #ifdef USE_MAP
        vec2 tile=${iron?"vMapUv.yx":"vMapUv"};
        float pits=texture2D(map,tile).g;
        float rain=texture2D(map,tile*vec2(.6,.043)).r;
        float ash=smoothstep(.055,.27,texture2D(map,tile*.079).g+.3*pits);
        ${rock?`
          diffuseColor.rgb*=mix(vec3(.61,.68,.76),vec3(1.09,.94,.79),ash)
            *(.62+1.64*pits+rain*1.34);`:`
          // Keep the cladding charcoal even where the source tile is pale.
          float grain=clamp(.42+1.05*pits+.63*rain,.45,1.03);
          diffuseColor.rgb*=grain*mix(vec3(.91,.96,1.),vec3(1.08),ash);
        `}
        ${kind==="dirt"?`
          // The same fractured gneiss as the mountains, with strata
          // running obliquely across the smaller outcrops.
          vec2 vein=tile*vec2(.086,.063);
          vein.y+=vein.x*.42;
          float shear=texture2D(gneiss,vein).g;
          float chips=texture2D(gneiss,vein*3.9).g;
          diffuseColor.rgb*=clamp(.33+4.8*shear,.36,2.4)*clamp(.54+3.5*chips,.5,1.7);
        `:""}
        ${kind==="stone"?`
          vec2 course=tile*vec2(1.1,2.75);
          course.x+=.5*mod(floor(course.y),2.);
          vec2 border=(.5-abs(fract(course)-.5))*vec2(2.5,1.);
          float joint=1.-smoothstep(.012,.071,min(border.x,border.y)+.05*pits);
          diffuseColor.rgb*=1.-.72*joint*(1.-smoothstep(.05,.35,length(fwidth(course))));
        `:""}
      #endif
    `).replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
        roughnessFactor=clamp(roughnessFactor+.17*ash+.13-.24*rain,.28,.98);
      #endif
    `).replace("#include <metalnessmap_fragment>",`
      #include <metalnessmap_fragment>
      #ifdef USE_MAP
        metalnessFactor*=1.-.42*ash;
      #endif
    `).replace("#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
      ${rock?`
        totalEmissiveRadiance+=mix(1.,.22,dusk)*(
          diffuseColor.rgb*.24+vec3(.026,.029,.034)*grazing*grazing);`:moonFill}
    `);
  };
  return m;
}
export const steel=surface("slate"),masonry=surface("stone"),crag=surface("dirt");
export const slit=new T.MeshStandardMaterial({vertexColors:true,emissive:0xff480a});
slit.onBeforeCompile=s=>{
  s.uniforms.dusk=night;
  s.fragmentShader="uniform float dusk;\n"+s.fragmentShader.replace("#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n totalEmissiveRadiance*=dusk*.92;");
};
export const skyline=new T.MeshStandardMaterial({vertexColors:true,roughness:.79});
skyline.onBeforeCompile=s=>{
  s.uniforms.dusk=night;
  s.fragmentShader="uniform float dusk;\n"+s.fragmentShader.replace("#include <emissivemap_fragment>",`
    #include <emissivemap_fragment>
    float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
    ${moonFill}
  `).replace("#include <fog_fragment>",
    T.ShaderChunk.fog_fragment.replace("fogColor, fogFactor","fogColor, min(.55, fogFactor)"));
};

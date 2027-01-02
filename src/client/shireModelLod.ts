import * as T from "three";
import { CHARACTER_LOD, FOLIAGE_LOD, SHIRE_PROP_LOD, lodChoice, lodLevel, type LodBand } from "../shared/lod.ts";

type Tier=0|1|2;

// Three physical tiers. Centre the overlap on each switch and spend the last
// overlap fading to empty. Keep discrete state (pose rate / proxy) hysteretic,
// but sample coverage by distance so reversing inside an overlap is continuous.
function bands(source:LodBand){
  const half=source.crossfade/2;
  const stable={...source,far:source.hide};
  return {stable,blend:{...stable,near:source.near+half,mid:source.mid+half}};
}
// Limit double submissions in crowds to two metres per transition.
export const residentBands=bands({...CHARACTER_LOD,crossfade:CHARACTER_LOD.crossfade/2,hysteresis:CHARACTER_LOD.hysteresis/2});
export const willowBands=bands(FOLIAGE_LOD);
// The closed hedge silhouette is readable earlier than other distant props.
export const hedgeBands=bands({...SHIRE_PROP_LOD,mid:46});

export function modelChoice(distance:number,band:typeof residentBands,previous=-2){
  const tier=lodLevel(distance,band.stable,previous);
  const {level,next,mix}=lodChoice(distance,band.blend);
  return {tier,level,next:next===3?-1:next,mix};
}

// Adjacent meshes own disjoint intervals of the same screen-space noise.
// No blending, depth writes stay enabled, and the original alpha test survives.
const discardOutside=`
  float threshold=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(threshold<shireCoverage.x || threshold>=shireCoverage.y) discard;
`;

export function batchFade(source:T.Material){
  const material=source.clone();
  material.customProgramCacheKey=()=>source.customProgramCacheKey()+"-shire-batch";
  material.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    // These batches use vertex tint. Reserve instanceColor.xy for coverage.
    shader.vertexShader="varying vec2 shireCoverage;\n"+shader.vertexShader.replace("#include <color_vertex>",`
      vColor=vec4(color,1.);
      shireCoverage=instanceColor.xy;
    `).replace("#include <project_vertex>",`
      // Vary hedge clumps continuously along a row, including across LODs.
      if(instanceColor.z>0.5){
        vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
        float light=sin(dot(world.xz,vec2(4.1,3.7))+world.y*2.);
        vColor.rgb*=.91+.23*light+.14*sin(dot(world.xz,vec2(8.2,-6.1)));
        transformed.y+=smoothstep(.25,1.1,position.y)*.088*sin(dot(world.xz,vec2(3.5,-4.7)));
      }
      #include <project_vertex>
    `);
    shader.fragmentShader="varying vec2 shireCoverage;\n"+shader.fragmentShader.replace("#include <clipping_planes_fragment>",
      "#include <clipping_planes_fragment>\n"+discardOutside);
  };
  return material;
}

export function residentFade(meshes:T.SkinnedMesh[],source:T.Material){
  let previous=-2;
  const fades=new Map<number,{material:T.Material,range:T.Vector2}>();
  function update(distance:number,opacity=1){
    const {tier,level,next,mix}=modelChoice(distance,residentBands,previous);
    previous=tier;
    for(let i=0;i<meshes.length;i++){
      const mesh=meshes[i];
      const low=i===level?mix*opacity:0,high=i===level?opacity:i===next?mix*opacity:0;
      mesh.visible=high>low;
      if(!mesh.visible || (low===0 && high===1)){
        mesh.material=source;
        continue;
      }
      let fade=fades.get(i);
      if(!fade){
        const material=source.clone(),range=new T.Vector2();
        material.onBeforeCompile=shader=>{
          shader.uniforms.shireCoverage={value:range};
          shader.fragmentShader="uniform vec2 shireCoverage;\n"+shader.fragmentShader.replace("#include <clipping_planes_fragment>",
            "#include <clipping_planes_fragment>\n"+discardOutside);
        };
        fades.set(i,fade={material,range});
      }
      fade.range.set(low,high);
      mesh.material=fade.material;
    }
    return (tier<0?2:tier) as Tier;
  }
  return {update,dispose(){for(const {material} of fades.values())material.dispose();}};
}

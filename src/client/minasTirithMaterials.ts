import * as T from "three";
import { buildingMaterial } from "./shireMaterials.ts";
import { night } from "./isengardLighting.ts";
import { wind } from "./shirePlants.ts";

function masonry(rock=false){
  const m=buildingMaterial("stone").clone();
  m.name=rock?"Mindolluin fracture":"Gondor ashlar";
  m.side=T.DoubleSide;
  m.normalScale.setScalar(rock?.68:.42);
  m.roughness=rock?.94:.81;
  m.customProgramCacheKey=()=>m.name;
  m.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`
      #ifdef USE_MAP
        vec2 p=vMapUv;
        float grit=texture2D(map,p).g;
        float runoff=texture2D(map,p*vec2(.81,.084)).r;
        ${rock?`
          vec2 seam=mat2(.74,-.67,.67,.74)*p;
          float mineral=texture2D(map,seam*.37+vec2(grit,runoff)*.32).g;
          // Offset intersecting joint sets with the low-frequency mineral wash.
          vec2 joint=seam*vec2(.84,1.24)+.34*sin(p.yx*2.7)+vec2(mineral,runoff)*.46+.18*grit;
          vec2 cracks=1.-smoothstep(vec2(.003),vec2(.038),abs(fract(joint)-.5));
          float fissure=max(cracks.x,cracks.y)*smoothstep(.04,.19,mineral);
          diffuseColor.rgb*=clamp(.43+1.6*grit+1.45*mineral+.63*runoff,.55,1.35)
            *(1.-.67*fissure);
        `:`
          vec2 block=p*vec2(2.35,5.5);
          block.x+=.5*mod(floor(block.y),2.);
          vec2 edge=.5-abs(fract(block)-.5);
          float joint=1.-smoothstep(.008,.057,min(edge.x,edge.y)+grit*.04);
          diffuseColor.rgb*=clamp(.59+1.37*grit+.84*runoff,.55,1.24);
          diffuseColor.rgb*=1.-.38*joint*(1.-smoothstep(.12,.55,length(fwidth(block))));
        `}
      #endif
    `);
    if(rock){
      s.uniforms.dusk=night;
      s.fragmentShader="uniform float dusk;\n"+s.fragmentShader.replace("#include <emissivemap_fragment>",`
        #include <emissivemap_fragment>
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        totalEmissiveRadiance+=dusk*diffuseColor.rgb*vec3(.048,.064,.095)*(.38+rim*rim);
      `);
    }
  };
  return m;
}
export const stone=masonry(),rock=masonry(true);
export const slate=buildingMaterial("slate").clone();
slate.side=T.DoubleSide;
slate.onBeforeCompile=s=>{
  s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`
    #ifdef USE_MAP
      diffuseColor.rgb*=.66+2.2*texture2D(map,vMapUv).rgb;
      diffuseColor.rgb*=.79+.28*fract(vMapUv.x*8.);
    #endif
  `);
};
export const iron=new T.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.68,side:T.DoubleSide});
export const distant=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
export const windows=new T.MeshStandardMaterial({vertexColors:true,emissive:0xffa146,side:T.DoubleSide});
windows.onBeforeCompile=s=>{
  s.uniforms.dusk=night;
  s.fragmentShader="uniform float dusk;\n"+s.fragmentShader.replace("#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n totalEmissiveRadiance*=.018+dusk*(1.06+3.9*vColor.r);");
};
export const water=new T.MeshStandardMaterial({vertexColors:true,roughness:.15,metalness:.15,side:T.DoubleSide});
water.onBeforeCompile=s=>{
  s.uniforms.seconds=wind;
  s.vertexShader="varying vec2 basin;\n"+s.vertexShader.replace("#include <begin_vertex>",
    "#include <begin_vertex>\n basin=position.xz-vec2(25.,0.);");
  s.fragmentShader="uniform float seconds; varying vec2 basin;\n"+s.fragmentShader.replace("#include <normal_fragment_maps>",`
    float ripple=sin(32.*length(basin)-seconds*3.+.55*sin(9.*basin.y+seconds));
    normal=normalize(normal+mat3(viewMatrix)*vec3(.12*ripple,.0,.11*cos(21.*basin.x+seconds)));
    diffuseColor.rgb+=.085*ripple+.22*pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
  `);
};

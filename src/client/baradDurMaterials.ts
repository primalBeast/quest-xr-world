import { beamWidth, searchStrength } from "./baradDurLighting.ts";
import * as T from "three";
import { buildingMaterial } from "./shireMaterials.ts";

export const fireTime={value:0};

// Keep the skyline legible through the extra exponential ash fog in Mordor.
export const skyline=new T.MeshStandardMaterial({vertexColors:true,roughness:.72});
skyline.onBeforeCompile=s=>{
  s.uniforms.seconds=fireTime;
  s.vertexShader="varying float eyeHeat;\n"+s.vertexShader.replace("#include <begin_vertex>",`
    #include <begin_vertex>
    eyeHeat=max(0.,1.-length(position-vec3(0.,267.,0.))/30.);
  `);
  s.fragmentShader="varying float eyeHeat; uniform float seconds;\n"+s.fragmentShader.replace("#include <opaque_fragment>",`
    float rim=1.-abs(dot(normal,normalize(vViewPosition)));
    outgoingLight+=vColor.rgb*vec3(.36,.44,.6)+vec3(.012,.018,.028)*rim*rim;
    outgoingLight+=vec3(2.3,.56,.07)*eyeHeat*eyeHeat;
    // Only the merged lava strips carry a high red vertex channel.
    if(vColor.r>.5)outgoingLight=vec3(2.4,.24,.004)*(1.+.09*sin(seconds*1.3));
    #include <opaque_fragment>
  `).replace("#include <fog_fragment>",
    T.ShaderChunk.fog_fragment.replace("fogColor, fogFactor","fogColor, min(.54, fogFactor)"));
};

function weathered(kind:"stone"|"slate"|"moss"){
  const iron=kind==="slate";
  const m=buildingMaterial(kind).clone();
  m.name="Barad-dûr "+kind;
  m.normalScale.setScalar(iron?.23:.56);
  m.metalness=iron?.61:.06;
  m.roughness=iron?.6:.94;
  m.customProgramCacheKey=()=>"barad-"+kind;
  m.onBeforeCompile=s=>{
    s.vertexShader="varying vec3 site;\n"+s.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      site=position;
      #ifdef USE_INSTANCING
        site=(instanceMatrix*vec4(position,1.)).xyz;
      #endif
    `);
    s.fragmentShader="varying vec3 site;\n"+s.fragmentShader.replace("#include <map_fragment>",`
      #ifdef USE_MAP
        vec2 grainUV=${iron?"vMapUv.yx":"vMapUv"};
        float grit=texture2D(map,grainUV).g;
        float stain=texture2D(map,grainUV*vec2(.43,.056)).g;
        float ash=smoothstep(.07,.33,texture2D(map,grainUV*.149).r+.37*grit);
        diffuseColor.rgb*=mix(vec3(.47,.51,.59),vec3(1.05,.87,.69),ash)
          *(.55+grit*1.7+stain*1.1);
        diffuseColor.rgb+=vColor.rgb*vec3(.29,.33,.39)*(.53+ash*.44+grit);
        ${kind==="stone"?`
          vec2 block=grainUV*vec2(1.25,3.5);
          block.x+=.5*mod(floor(block.y),2.);
          vec2 edge=(.5-abs(fract(block)-.5))*vec2(2.24,.8);
          float mortar=1.-smoothstep(.008,.052,min(edge.x,edge.y)+.04*grit);
          diffuseColor.rgb*=1.-.74*mortar*(1.-smoothstep(.04,.25,length(fwidth(block))));
        `:""}
      #endif
    `).replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
        roughnessFactor=clamp(roughnessFactor+.19*ash-.21*stain,.24,.98);
      #endif
    `).replace("#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      float rim=1.-abs(dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance+=vec3(.018,.025,.041)*rim*rim
        +vColor.rgb*vec3(.32,.39,.52)+diffuseColor.rgb*.35;
      float heat=max(0.,1.-length(site-vec3(0.,267.,0.))/30.);
      float bank=length(vec2(length(site.xz)-89.,site.y));
      float lava=max(0.,1.-bank/16.)*smoothstep(8.,15.,abs(site.x))*smoothstep(-61.,-48.,site.z);
      totalEmissiveRadiance+=vec3(1.,.26,.033)*(heat*heat*2.3+lava*lava*.61);
    `);
  };
  return m;
}
export const basalt=weathered("stone"),steel=weathered("slate"),crag=weathered("moss");
export const embers=new T.MeshStandardMaterial({color:0x170905,emissive:0xff4709,emissiveIntensity:.65});

const turbulence=`
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise2d(vec2 p){
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
      mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
  }
  float fire(vec2 p){
    return .53*noise2d(p)+.27*noise2d(2.21*p)+.14*noise2d(4.9*p)+.06*noise2d(11.*p);
  }
`;
export const magma=new T.ShaderMaterial({
  uniforms:{seconds:fireTime},
  vertexShader:`varying vec3 v;
    void main(){v=vec3(position.xz,uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 v;
    uniform float seconds;
    ${turbulence}
    void main(){
      vec2 p=v.xy+.13*seconds*vec2(.8,.46);
      float hot=fire(p*.42+fire(v.xy*.81)*1.7)-.38*pow(abs(v.z),4.)+.06+.032*sin(seconds*1.3+p.x);
      hot-=.3*(1.-smoothstep(.24,.42,hot));
      vec3 melt=mix(vec3(.058,.009,.003),vec3(2.,.105,.003),smoothstep(.19,.46,hot));
      gl_FragColor=vec4(mix(melt,vec3(5.,1.7,.14),smoothstep(.46,.79,hot)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

// The two UV-tagged quads precede the lens in one premultiplied draw.
// Zero alpha adds light over the background without bleaching the pupil.
export function eyeMaterial(far:boolean){
  return new T.ShaderMaterial({
    uniforms:{seconds:fireTime,searchStrength},transparent:true,premultipliedAlpha:true,depthWrite:false,
    vertexShader:`
      uniform float searchStrength;
      varying vec3 v;
      void main(){
        vec4 centre=modelViewMatrix[3];
        if(uv.x>3.){
          vec3 axis=normalize(modelViewMatrix[2].xyz);
          vec3 crossAxis=cross(centre.xyz,axis);
          vec3 side=crossAxis/max(.001,length(crossAxis));
          // Interpolate metres, then normalize by local width per pixel.
          float along=uv.y*1300.;
          v=vec3(((uv.x-4.)*2.-1.)*${beamWidth},along,2.);
          vec3 point=centre.xyz+axis*along+side*v.x*step(.001,searchStrength);
          gl_Position=projectionMatrix*vec4(point,1.);
        }else if(uv.x>1.){
          v=vec3((uv-vec2(2.,0.))*2.-1.,1.);
          centre.xy+=v.xy*vec2(92.,73.);
          gl_Position=projectionMatrix*centre;
        }else{
          v=vec3(position.xy*1.46,0.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      }`,
    fragmentShader:`
      uniform float searchStrength;
      varying vec3 v;
      uniform float seconds;
      ${turbulence}
      void main(){
        float pulse=1.+.044*sin(seconds*4.)+.029*sin(seconds*7.3);
        if(v.z>1.5){
          float along=v.y;
          float offset=v.x/${beamWidth};
          float core=1.-smoothstep(0.,1.,abs(offset));
          float fade=smoothstep(0.,26.,along)*(1.-smoothstep(290.,1300.,along));
          float cone=core*fade*searchStrength/(1.+along*.002);
          gl_FragColor=vec4(vec3(.57,.212,.046)*cone*pulse,0.);
          return;
        }
        if(v.z>.5){
          float glow=pow(max(0.,1.-length(v.xy)),3.);
          gl_FragColor=vec4(vec3(.76,.19,.032)*glow*pulse,0.);
          return;
        }
        vec2 p=v.xy;
        float r=length(vec2(p.x,p.y*(.88+.94*abs(p.x))));
        float flame=${far?"noise2d(p*5.-seconds*.61)":"fire(vec2(p.x*8.,p.y*4.-seconds*1.1)+noise2d(p*4.))"};
        float iris=${far?".55":"fire(vec2(atan(p.y,p.x)*17.+flame*2.,r*4.-seconds*1.4))"};
        r+=.48*(.5-flame)+.19*(.5-iris);
        float slit=abs(p.x)*7.6+pow(abs(p.y)*1.42,2.6);
        float aa=clamp(fwidth(slit)*.42,.045,.82);
        float pupil=1.-smoothstep(1.-aa,1.+aa,slit);
        float heat=iris*1.48+flame*.66-.84*r+.69*exp(-abs(slit-1.));
        vec3 color=mix(vec3(.77,.009,.001),vec3(3.,.28,.003),smoothstep(.15,.83,heat));
        color=mix(color,vec3(6.,3.1,.61),smoothstep(.82,1.34,heat));
        color=mix(color*pulse,vec3(.002,.0001,.0001),pupil);
        float alpha=max(pupil,1.-smoothstep(.78,1.18,r));
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`
  });
}

import * as T from "three";
import { fortressGlow } from "./helmsDeepModels.ts";
import { limestone } from "./osgiliathMaterials.ts";

export const beamStrength=new T.Uniform(0),signal=new T.Uniform(0),seconds=new T.Uniform(0);
export function morgulMist(x:number,z:number){
  return 1-T.MathUtils.smoothstep(Math.hypot(x-2945,z-3410),85,193);
}

export const valeSurface=`
  float vale=1.-smoothstep(107.,184.,length(terrainPoint.xz-vec2(2945.,3410.)));
  if(vale>0.){
    vec3 q=terrainPoint;
    vec3 slope=transformNormalByInverseViewMatrix(vNormal,viewMatrix);
    vec2 ledge=vec2(q.x+.29*q.z,q.y+.27*q.z+.18*q.x);
    float flecks=meadow(ledge*.38)+grain(ground*8.)*.55;
    vec3 weights=pow(abs(slope),vec3(4.));
    weights/=dot(weights,vec3(1.));
    vec3 rock=texture2D(cliff,q.zy/23.+.017*flecks).rgb*weights.x+
      texture2D(cliff,q.xz/19.+.017*flecks).rgb*weights.y+
      texture2D(cliff,q.xy/31.+.017*flecks).rgb*weights.z;
    float seams=meadow(ledge*vec2(.18,1.1)+.3*flecks);
    float grit=texture2D(dirtColor,ground*.26).g;
    n=normalize(mix(n,vec3(slope.x,-slope.z,slope.y),vale));
    groundSlope+=vale*closeUp*.73*(texture2D(dirtNormal,ground*.26).rg*2.-1.);
    vec3 shale=vec3(.057,.073,.082)*(.22+rock*4.6)*(.91+flecks*.67+seams*.51);
    vec3 scree=vec3(.107,.114,.102)*(.35+3.8*grit+.41*flecks+.37*grain(ground*17.));
    vec2 approach=q.xz-vec2(2885.,3470.);
    float track=length(approach-vec2(15.,-9.)*clamp(dot(approach,vec2(15.,-9.))/306.,0.,1.));
    vec3 bed=mix(shale,scree,smoothstep(.74,.99,n.z));
    bed=mix(bed,vec3(.19,.191,.176)*(.27+4.*grit+.42*flecks),1.-smoothstep(1.6,3.4,track+flecks));
    diffuseColor.rgb=mix(diffuseColor.rgb,bed,vale);
  }
`;

// Share the terrain's rock texture. Two scales follow the tilt of the
// sedimentary beds instead of projecting masonry down the cliffs.
export const valeRock=new T.Uniform<T.Texture|null>(null);
export function schist(){
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.88});
  m.forceSinglePass=true;
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{valeRock,fortressGlow});
    shader.vertexShader="varying vec3 outcrop;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        outcrop=(instanceMatrix*vec4(position,1.)).xyz;
      #else
        outcrop=position;
      #endif
    `);
    shader.fragmentShader="varying vec3 outcrop; uniform sampler2D valeRock; uniform float fortressGlow;\n"+
      shader.fragmentShader.replace("#include <opaque_fragment>",`
        vec3 q=outcrop;
        q.y+=.32*q.x-.17*q.z;
        vec3 n=abs(normalize(cross(dFdx(outcrop),dFdy(outcrop))));
        vec3 weight=pow(n,vec3(4.));
        weight/=dot(weight,vec3(1.));
        float grit=texture2D(valeRock,vec2(q.x+.71*q.z,q.y-.52*q.z)*.151).g;
        vec3 mineral=texture2D(valeRock,q.zy*.041+.038*grit).rgb*weight.x+
          texture2D(valeRock,q.xz*.057+.038*grit).rgb*weight.y+
          texture2D(valeRock,q.xy*.047+.038*grit).rgb*weight.z;
        float crack=smoothstep(.02,.16,min(grit,mineral.g));
        outgoingLight=(outgoingLight+vec3(.009,.018,.021)*fortressGlow)*
          vec3(.78,.9,.98)*(.53+.47*crack)*(.35+3.3*mineral+1.6*grit);
        #include <opaque_fragment>
      `);
  };
  return m;
}

// Reuse the same metre-projected weathering as the sister city. Bake the
// uphill falloff into an attribute so each curtain has its own waterline.
export function morgulStone(level:number){
  const m=limestone(level,true);
  const compile=m.onBeforeCompile;
  m.customProgramCacheKey=()=>"morgul-lit";
  m.onBeforeCompile=(shader,renderer)=>{
    compile(shader,renderer);
    shader.uniforms.signal=signal;
    shader.vertexShader=`varying float bloom;
      attribute float aura;
      `+shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        bloom=aura;
      `);
    shader.fragmentShader="uniform float signal; varying float bloom;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      float stain=.83;
      #ifdef USE_MAP
        // Worn courses with staggered ends, mineral blooms and an
        // intermittent mortar groove. Suppress hairlines in the distance.
        if(wall){
          vec2 face=vec2(masonry.x+masonry.z,masonry.y);
          float wear=texture2D(roughnessMap,face*.071).r;
          vec2 cell=face*vec2(.52,1.48)+.044*(wear-.5);
          cell.x+=.51*mod(floor(cell.y),2.);
          vec2 bevel=.5-abs(fract(cell)-.5);
          float seam=min(2.7*bevel.x,bevel.y);
          float fade=1.-smoothstep(.045,.29,fwidth(cell.y));
          float course=texture2D(roughnessMap,(floor(cell)+.5)*.037).r;
          float mortar=1.-.52*fade*(1.-smoothstep(.01,.063,seam));
          float patina=(.58+.58*course+.28*wear)*mortar;
          outgoingLight*=patina/mix(.64,1.27,shade);
          stain=(.62+.37*wear)*patina;
        }
      #endif
      outgoingLight*=vec3(.83,.92,.96);
      outgoingLight+=mix(.18,1.,fortressGlow)*(.85+.67*signal)*vec3(.35,1.,.54)*
        (diffuseColor.rgb*(.154+1.97*stain*pow(min(bloom,1.),2.)) + max(0.,bloom-1.));
      #include <opaque_fragment>
    `);
  };
  return m;
}

// Two crossed, feathered sheets keep the flare readable from the valley
// and above the ramparts. The crown itself rotates independently.
export function beacon(){
  const g=new T.PlaneGeometry(24,174);
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{beamStrength,seconds},
    vertexShader:`varying vec2 p;
      void main(){p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p; uniform float beamStrength,seconds;
      void main(){
        float x=abs(2.*p.x-1.);
        float strand=pow(.5+.5*cos(x*52.+sin(p.y*9.+seconds*2.)),9.);
        float core=exp(-16.*x*x);
        float a=(core*(.68+.16*strand)+.34*exp(-4.*x*x))*(1.-smoothstep(.42,1.,p.y));
        gl_FragColor=vec4(mix(vec3(.16,.88,.42),vec3(.72,1.,.8),core),a*beamStrength*.78);
      }`
  });
  m.forceSinglePass=true;
  const group=new T.Group();
  for(const angle of [0,Math.PI/2]){
    const mesh=new T.Mesh(g,m);
    mesh.rotation.y=angle;mesh.position.y=161;
    mesh.raycast=()=>{};
    group.add(mesh);
  }
  return group;
}

// Soft light scattered by low drifting vapour, one batch per structure.
// Fade near the eyes to prevent sheets crossing the viewer in stereo.
export function vapour(points:number[][]){
  const m=new T.ShaderMaterial({
    uniforms:{seconds,signal},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 p;
      varying float a,phase;
      void main(){
        vec4 v=modelViewMatrix*instanceMatrix[3];
        a=smoothstep(3.,16.,-v.z);
        phase=instanceMatrix[3].x;
        p=uv*2.-1.;
        v.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying float a,phase;
      uniform float seconds,signal;
      void main(){
        float w=sin(phase+p.x*8.+seconds*.39+sin(17.*p.y+.2*seconds));
        float d=max(0.,1.-dot(p,p));
        gl_FragColor=vec4(.46,1.,.73,a*d*d*(.116+.035*w+.066*signal));
      }`
  });
  const haze=new T.InstancedMesh(new T.PlaneGeometry(),m,points.length);
  points.forEach(([x,y,z,w,h],i)=>haze.setMatrixAt(i,new T.Matrix4().makeScale(w,h,1).setPosition(x,y,z)));
  haze.raycast=()=>{};
  return haze;
}

import { cloudLight } from "./baradDurLighting.ts";
import * as T from "three";
import { bodyDirection, LONDON_ONTARIO, type CelestialFrame } from "../shared/ephemeris.ts";

// Apparent radii in radians. Keep the Moon a little larger for headset legibility.
const sunRadius=.010,moonRadius=.014;
const cloudCoordinates=`
  uniform sampler2D field;
  uniform float cover,loaded;
  uniform vec2 drift;
  vec2 cloudUv(vec3 d){return d.xz*(.245/(max(0.,d.y)+.16))-drift;}
  float opacityAt(float height){
    float threshold=.72-.55*cover;
    return loaded*smoothstep(threshold-.065,threshold+.108,height);
  }
`;

// Direction only, even for the two off-centre XR eye projections. Writing at
// far depth lets opaque geometry reject covered sky pixels before shading.
const atInfinity=`
  vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=clip.xyww;
`;
export const skyRadiance=`
  uniform vec4 cloudLight;
  uniform vec3 meteorHead,meteorAxis;
  uniform float meteorPower;
  uniform vec3 top,bottom,horizon,sunDir,moonDir,moonRight,moonUp,moonLight;
  uniform float horizonStrength,phase,flash,moonLoaded;
  uniform sampler2D lunar;
  ${cloudCoordinates}
  vec3 skyColor(vec3 d){
    float h=d.y;
    float band=clamp(1.-abs(h),0.,1.);
    vec3 sky=mix(bottom,top,smoothstep(-.16,.84,h));
    sky=mix(sky,horizon,horizonStrength*band*band*band);
    float day=smoothstep(-.115,.105,sunDir.y);
    float high=smoothstep(-.01,.24,sunDir.y);
    float sunset=(1.-high)*smoothstep(-.14,.01,sunDir.y);
    vec3 sunlight=mix(vec3(1.,.26,.055),vec3(1.,.942,.815),high);
    float above=smoothstep(-.012,.006,h);
    float sd=length(d-sunDir);
    float md=length(d-moonDir);
    float pixel=max(.00005,.52*length(fwidth(d)));
    // A mottled band with a dark dust lane, behind the discs and clouds.
    float night=1.-smoothstep(-.22,-.055,sunDir.y);
    if(night>0. && h>0.){
      vec3 g=vec3(dot(d,vec3(.8,0.,.6)),d.y,d.z*.8-d.x*.6);
      float latitude=.8*g.x+.6*g.y;
      vec2 map=vec2(g.z+.5*g.y,latitude)*.71;
      vec3 dust=texture2D(field,map).rgb;
      float knot=texture2D(field,map*4.7).r;
      float offset=latitude+.096*(dust.g-.5);
      float lane=smoothstep(.008,.065,abs(offset-.035+.06*(knot-.5)));
      float bandLight=exp2(-38.*offset*offset)*(.25+.75*lane);
      float grains=smoothstep(.33,.85,dust.r*.65+knot*.45);
      vec3 galaxy=mix(vec3(.006,.012,.028),vec3(.084,.065,.053),grains);
      sky+=galaxy*bandLight*(.22+grains)*night*loaded*smoothstep(0.,.28,h)
        *(1.-.54*phase*smoothstep(0.,.3,moonDir.y));
      if(meteorPower>0.){
        vec3 delta=meteorHead-d;
        float along=clamp(dot(delta,meteorAxis),0.,.18);
        float width=max(.0013,pixel);
        float r=length(delta-along*meteorAxis)/width;
        float tail=1.-along/.18;
        sky+=meteorPower*night*tail*tail*(vec3(.66,.85,1.)*exp2(-r*r)+vec3(.08,.18,.35)*exp2(-r*.38));
      }
    }
    float solar=sd/${sunRadius};
    float moonDist=md/${moonRadius};
    float nearSun=1./(1.+.0011*solar*solar);
    // Broad forward scattering, tight aureole and a limb-darkened photosphere.
    float glow=nearSun*.23+.49/(1.+.082*solar*solar)+.19*exp2(-.18*solar);
    sky*=1.-.32*sunset*(1.-nearSun);
    sky=mix(sky,sunlight,above*day*min(.94,glow+.31*sunset*band*nearSun));
    float disc=1.-smoothstep(${sunRadius}-pixel,${sunRadius}+pixel,sd);
    float limb=sqrt(max(0.,1.-solar*solar));
    vec3 core=mix(vec3(1.,.78,.27),vec3(1.,.998,.97),high);
    sky=mix(sky,core*(.92+.19*limb),above*disc);
    float moonRise=smoothstep(-.007,.14,moonDir.y);
    vec3 tint=mix(vec3(1.,.50,.25),vec3(.92,.956,1.),moonRise);
    sky+=tint*above*phase*(1.-day)*.12/(1.+.045*moonDist*moonDist);
    if(md<${moonRadius}+pixel && above>0.){
      vec2 p=vec2(dot(d,moonRight),dot(d,moonUp))/${moonRadius};
      float z=sqrt(max(0.,1.-dot(p,p)));
      float incidence=dot(vec3(p,z),moonLight);
      float soft=clamp(pixel/${moonRadius},.015,.17);
      float lit=smoothstep(-soft,soft,incidence);
      float shade=.56+.44*sqrt(max(0.,incidence));
      // NASA SVS 5587 has a 640 px lunar diameter in a 730 px frame.
      float albedo=mix(.64,texture2D(lunar,.5+p*.432).r,moonLoaded);
      float surface=albedo*(lit*shade*1.22+.046*(1.-phase));
      float edge=1.-smoothstep(${moonRadius}-pixel,${moonRadius}+pixel,md);
      sky=mix(sky,sky*(.95*day)+tint*surface*(1.-.45*day),edge*above);
    }
    if(h>0.){
      vec2 uv=cloudUv(d);
      vec3 body=texture2D(field,uv).rgb;
      vec2 fineUv=mat2(2.4,1.7,-1.7,2.4)*uv+drift*1.65;
      vec3 fine=texture2D(field,fineUv).rgb;
      float density=body.r+.19*(fine.r-.5);
      float bank=opacityAt(density);
      float haze=smoothstep(.0,.113,h);
      float storm=smoothstep(.48,.95,cover);
      vec3 light=mix(moonDir,sunDir,day);
      vec2 slope=(body.gb-.5)*2.+.39*(fine.gb-.5);
      // One sunward height comparison gives the billows a shadowed underside.
      float blocker=texture2D(field,uv+light.xz*.032).r;
      float facing=dot(slope,light.xz);
      float relief=clamp(.54+facing*.62+(body.r-blocker)*1.85-.36*density+.32*light.y,0.,1.);
      float silver=(1.-smoothstep(.32,.99,bank))*nearSun*day;
      float veil=loaded*smoothstep(.54,.85,fine.r)*(.08+.16*cover);
      vec3 shade=mix(vec3(.014,.022,.045),vec3(.23,.30,.41),day);
      vec3 bright=mix(vec3(.072,.102,.165)*(.25+phase*moonRise),vec3(1.,.98,.945),day);
      bright=mix(bright,vec3(1.,.49,.22),sunset*(.45+.55*nearSun));
      vec3 cloud=mix(shade,bright,relief)*(1.-.67*storm);
      cloud=mix(cloud,sunlight,min(.9,(silver*.95+.19*nearSun*day)*(1.-storm)));
      cloud+=vec3(.85,.37,.13)*sunset*(.12+.64*nearSun)*relief;
      // Project a broad scattering patch onto the existing cloud density.
      if(cloudLight.w>0.){
        vec3 delta=cloudLight.xyz-cameraPosition;
        float alongRay=max(0.,dot(delta,d));
        vec3 miss=delta-d*alongRay;
        float spill=1.-smoothstep(0.,22500.,dot(miss,miss));
        cloud+=vec3(.52,.115,.018)*spill*cloudLight.w*smoothstep(0.,100.,alongRay);
      }
      cloud+=vec3(.55,.71,1.)*flash;
      cloud=mix(horizon,cloud,.26+.74*haze);
      sky=mix(sky,bright,veil*haze);
      sky=mix(sky,cloud,bank*haze);
      // The photosphere still shines through optically thin cloud edges.
      sky=mix(sky,core,above*disc*bank*(1.-smoothstep(.52,.98,bank)));
      #ifdef OCEAN
        // Broaden tiny reflected discs into highlights on unresolved waves.
        float solarGlint=exp2(-.04*solar*solar)*smoothstep(-.01,.014,sunDir.y);
        float lunarGlint=exp2(-.1127*moonDist*moonDist)*phase*moonRise*(1.-day);
        sky+=(1.-bank)*(sunlight*solarGlint*1.9+tint*lunarGlint*.48);
      #endif
    }
    return sky;
  }
`;
export const domeFragment=`
  varying vec3 ray;
  ${skyRadiance}
  void main(){
    gl_FragColor=vec4(skyColor(normalize(ray)),1.);
    #include <colorspace_fragment>
  }
`;

export function createDome(){
  const uniforms={
    cloudLight,
    meteorHead:{value:new T.Vector3()},meteorAxis:{value:new T.Vector3()},meteorPower:{value:0},
    top:{value:new T.Color("#6ea8d8")},bottom:{value:new T.Color("#d7e6f2")},
    horizon:{value:new T.Color("#e7f1f8")},horizonStrength:{value:.28},
    sunDir:{value:new T.Vector3(0,1,0)},moonDir:{value:new T.Vector3(0,-1,0)},
    moonRight:{value:new T.Vector3()},moonUp:{value:new T.Vector3()},moonLight:{value:new T.Vector3()},
    phase:{value:0},cover:{value:0},flash:{value:0},drift:{value:new T.Vector2()},
    lunar:{value:null as T.Texture|null},field:{value:null as T.Texture|null},
    loaded:{value:0},moonLoaded:{value:0}
  };
  const dome=new T.Mesh(new T.SphereGeometry(1,24,12),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,toneMapped:false,uniforms,
    vertexShader:`varying vec3 ray; void main(){ray=position;${atInfinity}}`,
    fragmentShader:domeFragment
  }));
  dome.name="Atmosphere";
  dome.frustumCulled=false;
  dome.renderOrder=999;

  const latitude=T.MathUtils.degToRad(LONDON_ONTARIO.lat);
  const north=new T.Vector3(0,Math.sin(latitude),-Math.cos(latitude));
  const lastSun=new T.Vector3(),lastMoon=new T.Vector3();
  const nextSun=new T.Vector3(),nextMoon=new T.Vector3();
  let lastPhase=0,nextPhase=0;
  // Advance ephemeris samples once per second. Interpolate directions, not
  // azimuths, so a crossing of true north cannot cause a full revolution.
  function aim(frame:CelestialFrame,reset=false){
    lastSun.copy(nextSun);lastMoon.copy(nextMoon);lastPhase=nextPhase;
    nextSun.copy(bodyDirection(frame.sun.altitude,frame.sun.azimuth));
    nextMoon.copy(bodyDirection(frame.moon.altitude,frame.moon.azimuth));
    nextPhase=frame.moon.illumination;
    if(reset){
      lastSun.copy(nextSun);lastMoon.copy(nextMoon);lastPhase=nextPhase;
    }
  }
  function interpolate(t:number){
    const sun=uniforms.sunDir.value.lerpVectors(lastSun,nextSun,t).normalize();
    const moon=uniforms.moonDir.value.lerpVectors(lastMoon,nextMoon,t).normalize();
    const right=uniforms.moonRight.value.crossVectors(moon,north).normalize();
    const up=uniforms.moonUp.value.crossVectors(right,moon).normalize();
    const phase=uniforms.phase.value=T.MathUtils.lerp(lastPhase,nextPhase,t);
    const z=2*phase-1;
    const light=uniforms.moonLight.value.set(right.dot(sun),up.dot(sun),0);
    if(light.lengthSq()<1e-12)light.x=1;
    light.setLength(Math.sqrt(Math.max(0,1-z*z)));
    light.z=z;
  }
  const starMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,vertexColors:true,
    uniforms:{...uniforms,brightness:{value:0}},
    vertexShader:`varying vec3 tint; uniform float brightness; uniform vec3 moonDir;
      ${cloudCoordinates}
      void main(){
        ${atInfinity}
        vec3 d=normalize(position);
        float cloud=opacityAt(texture2D(field,cloudUv(d)).r);
        tint=color*brightness*(1.-cloud)*smoothstep(.025,.22,d.y)*step(${moonRadius}+.002,length(d-moonDir));
        gl_PointSize=1.2+1.8*color.r;
      }`,
    fragmentShader:`varying vec3 tint;void main(){
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(tint,1.-smoothstep(.025,.49,r));
      #include <colorspace_fragment>
    }`,
    blending:T.AdditiveBlending
  });
  // One reusable, angular streak. Count only dark time between sightings.
  let wait=7+Math.random()*10, age=0, duration=0;
  const start=new T.Vector3(),tangent=new T.Vector3();
  function meteor(dt:number){
    uniforms.meteorPower.value=0;
    if(uniforms.sunDir.value.y>-.1){duration=0;return;}
    if((wait-=dt)>0)return;
    if(!duration){
      const azimuth=Math.random()*Math.PI*2;
      start.setFromSphericalCoords(1,.42+Math.random()*.59,azimuth);
      tangent.set(Math.cos(azimuth),-.66,-Math.sin(azimuth));
      tangent.addScaledVector(start,-tangent.dot(start)).normalize();
      duration=.52+Math.random()*.39;
      age=0;
    }
    const t=(age+=dt)/duration;
    if(t>=1){duration=0;wait=14+Math.random()*32;return;}
    const head=uniforms.meteorHead.value.copy(start).addScaledVector(tangent,t*.54).normalize();
    uniforms.meteorAxis.value.copy(tangent).addScaledVector(head,-tangent.dot(head)).normalize();
    uniforms.meteorPower.value=Math.sin(Math.PI*t)*1.35;
  }
  return {dome,uniforms,aim,interpolate,starMaterial,meteor};
}

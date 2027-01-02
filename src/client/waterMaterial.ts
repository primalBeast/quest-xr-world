import { anduinMist } from "./osgiliathMaterials.ts";
import * as THREE from "three";
import { skyRadiance } from "./skyDome.ts";

// Share the sky's live uniforms and evaluate only the reflected direction.
// No second scene render, reflection buffer or per-eye texture copy.
export function makeOceanMaterial(sky: THREE.ShaderMaterial): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...sky.uniforms, anduinMist,
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#0b3d66") },
      uShallow: { value: new THREE.Color("#3ec6c0") },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec2 sea;
      void main() {
        vec3 pos = position;
        sea = vec2(pos.x,-pos.y);
        pos.z += sin(pos.x*.045+uTime*.8)*.12 + cos(pos.y*.038-uTime*.6)*.1;
        vec4 world = modelMatrix * vec4(pos, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep,uShallow;
      uniform float anduinMist;
      varying vec3 vWorld;
      varying vec2 sea;
      #define OCEAN
      ${skyRadiance}
      void main() {
        vec3 eye=normalize(cameraPosition-vWorld);
        float fade=1.-smoothstep(35.,220.,length(cameraPosition-vWorld));
        vec2 swell=sin(sea*.31+sea.yx*.11+uTime*vec2(.81,-1.1));
        vec2 ripple=sin(sea*2.3+sea.yx*1.2+swell*2.1+uTime*vec2(2.4,1.74));
        ripple+=.47*sin(sea.yx*5.6-sea*1.4+swell-uTime*3.2);
        vec2 slope=(.019*swell+.024*ripple*fade)*(.21+.79*fade);
        vec3 normal=normalize(vec3(slope.x,1.,slope.y));
        #ifdef DEEPING_STREAM
          // Inland sea coordinates precede floating-origin translation. A flat
          // normal reflects almost pure sky when looking uphill at this reach.
          // The upstream bend is visible above the cave from the Coomb.
          vec2 gorge=sea-vec2(-1381.,2345.);
          float upstream=smoothstep(75.,210.,gorge.y);
          float stream=(1.-smoothstep(32.,57.,abs(gorge.x+39.*upstream)))*
            smoothstep(-135.,-105.,gorge.y)*(1.-smoothstep(258.,310.,gorge.y));
          vec3 face=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
          if(stream>0.){
            if(face.y<0.)face=-face;
            normal=normalize(normal+stream*(face-vec3(0.,1.,0.)+vec3(.043*ripple.x,0.,.043*ripple.y)));
          }
        #endif
        vec3 ray=reflect(-eye,normal);
        ray.y=abs(ray.y);
        vec3 reflection=skyColor(ray);
        float fresnel=pow(1.-clamp(dot(eye,normal),0.,1.),4.);
        float shallow=1.-smoothstep(70.,130.,length(sea));
        float daylight=smoothstep(-.14,.27,sunDir.y);
        vec3 water=mix(uDeep,uShallow,shallow*.75)*(.033+.76*daylight+.38*flash);
        #ifdef DEEPING_STREAM
          // Cliffs block most of the sky. Retain ripple highlights.
          reflection*=1.-(.87+.11*upstream)*stream;
          water=mix(water,vec3(.021,.044,.053)*(.04+daylight+.38*flash),stream);
        #endif
        vec3 color=mix(water,reflection,.09+.77*fresnel);
        float opacity=.96;
        #ifdef DEEPING_STREAM
          float vale=1.-smoothstep(58.,153.,length(sea-vec2(2920.,3430.)));
          if(max(anduinMist,vale)>0.){
            // Carry the valley haze up the Morgulduin as well as along the
            // Anduin. Fade the reflection with distance on the uphill reach.
            float distanceM=length(cameraPosition-vWorld);
            float eddies=texture2D(field,sea*.055+vec2(0.,-uTime*.06)+ripple*.01).r;
            float light=.04+daylight+.38*flash;
            vec3 channel=vec3(.068,.113,.119)*light*(.68+.62*eddies+.08*swell.x);
            vec2 reach=abs(sea-vec2(2473.,3640.));
            float shade=(1.-smoothstep(6.,13.,reach.y))*smoothstep(21.,30.,reach.x);
            channel*=1.-shade*.49;
            if(vale>0.){
              vec2 flow=sea*vec2(.073,.16)+vec2(uTime*.09,0.);
              float whirl=texture2D(field,flow+.06*swell).g;
              float curl=texture2D(field,flow*3.7+.17*whirl).r;
              channel=mix(channel,vec3(.013,.039,.037)*(.32+daylight)*(.46+whirl+curl*curl)
                +vec3(.032,.123,.076)*pow(eddies,3.),vale);
              // Short, broken runs of foam on the steep descent from the spring.
              float rapids=smoothstep(.61,.97,.59*whirl+.41*curl+.12*ripple.y+.09*swell.x);
              channel+=vale*vec3(.16,.25,.24)*(.12+daylight)*rapids;
              reflection*=1.-.84*vale;
            }
            channel=mix(channel,reflection,.025+(.06+.19*eddies)*fresnel);
            channel=mix(channel,vec3(.205,.255,.31)*light,smoothstep(65.,255.,distanceM)*(.93-.71*vale));
            channel=mix(channel,horizon,smoothstep(200.,880.,distanceM));
            color=mix(color,channel,max(anduinMist,vale));
          }
          // Sheltered Entwash bend. Leave a little moving sky in the troughs.
          float wash=1.-smoothstep(132.,210.,length(sea-vec2(-581.,1304.)));
          if(wash>0.){
            float glint=smoothstep(.6,1.85,ripple.y+.43*swell.x)*fade;
            vec3 silt=vec3(.037,.039,.015)*(.04+daylight+.38*flash)*(.91+.14*swell.y);
            color=mix(color,mix(silt,reflection,.006+.011*fresnel+.038*glint),wash);
          }
          if(stream>0.){
            vec2 p=sea-vec2(-1381.,2345.);
            // Local centreline follows the two Coomb bends in the river bake.
            float axis=p.y< -77.748?16.736+(p.y+77.748)*.3333:
              (p.y< -41.032?2.612-(p.y+41.032)*.38468:-.185-p.y*.06817);
            // Reuse the sky noise field, advected downhill at two scales.
            vec2 flow=p*vec2(.077,.037)+vec2(0.,uTime*.064);
            float eddy=texture2D(field,flow).r-.5;
            float chop=texture2D(field,flow*2.87+swell*.015).g-.5;
            float current=clamp(2.6*eddy+1.65*chop+.17*ripple.x,-1.,1.);
            float bank=(1.-upstream)*smoothstep(2.1,4.9,abs(p.x-axis)+current*.54);
            float froth=(1.-smoothstep(1.,9.,abs(p.y+4.5)+swell.x))*
              smoothstep(.06,.83,current+.22*sin(9.*p.x+uTime*2.));
            vec3 shallows=vec3(.049,.057,.053)*(.05+daylight+.38*flash);
            vec3 river=mix(color*(.86+.43*current),shallows,bank);
            river+=vec3(.46,.55,.58)*(.034+daylight)*(froth+.065*(1.-upstream)*smoothstep(.66,1.1,current));
            color=mix(color,river,stream);
            opacity-=stream*bank*.66;
          }
        #endif
        gl_FragColor=vec4(color,opacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

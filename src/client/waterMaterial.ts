import * as THREE from "three";
import { skyRadiance } from "./skyDome.ts";

// Share the sky's live uniforms and evaluate only the reflected direction.
// No second scene render, reflection buffer or per-eye texture copy.
export function makeOceanMaterial(sky: THREE.ShaderMaterial): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...sky.uniforms,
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
        vec3 ray=reflect(-eye,normal);
        ray.y=abs(ray.y);
        vec3 reflection=skyColor(ray);
        float fresnel=pow(1.-clamp(dot(eye,normal),0.,1.),4.);
        float shallow=1.-smoothstep(70.,130.,length(sea));
        float daylight=smoothstep(-.14,.27,sunDir.y);
        vec3 water=mix(uDeep,uShallow,shallow*.75)*(.033+.76*daylight+.38*flash);
        vec3 color=mix(water,reflection,.09+.77*fresnel);
        gl_FragColor=vec4(color,.96);
        #include <colorspace_fragment>
      }
    `,
  });
}

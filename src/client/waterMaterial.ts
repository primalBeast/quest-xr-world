import * as THREE from "three";

export function makeOceanMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      uTime: { value: 0 },
      uWaterLevel: { value: 1.15 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.2) },
      uDeep: { value: new THREE.Color("#0b3d66") },
      uShallow: { value: new THREE.Color("#3ec6c0") },
      uSky: { value: new THREE.Color("#7eb7d6") },
    },
    vertexShader: `
      precision highp float;
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        vec3 pos = position;
        float wave = sin(pos.x * 0.045 + uTime * 0.8) * 0.12 + cos(pos.y * 0.038 - uTime * 0.6) * 0.1;
        pos.z += wave;
        vec4 world = modelMatrix * vec4(pos, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * vec3(-0.045 * cos(pos.x * 0.045 + uTime * 0.8), 1.0, 0.038 * sin(pos.y * 0.038 - uTime * 0.6)));
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform float uWaterLevel;
      uniform vec3 uSunDir;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        float dist = length(vWorld.xz);
        float shallow = 1.0 - smoothstep(70.0, 130.0, dist);
        vec3 base = mix(uDeep, uShallow, shallow * 0.85);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormalW)), 0.0), 3.0);
        vec3 color = mix(base, uSky, fresnel * 0.28);
        vec3 halfDir = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(normalize(vNormalW), halfDir), 0.0), 80.0);
        color += vec3(1.0, 0.92, 0.75) * spec * 0.85;
        float foam = smoothstep(0.0, 1.0, shallow) * smoothstep(108.0, 92.0, dist) * (0.45 + 0.25 * sin(dist * 0.35 + uTime * 1.6));
        color = mix(color, vec3(0.92, 0.96, 0.98), clamp(foam, 0.0, 0.55));
        gl_FragColor = vec4(color, 0.92);
      }
    `,
  });
}

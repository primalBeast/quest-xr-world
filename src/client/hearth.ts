import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Build one reusable bed of irregular granite, charred wood and clinker.
function hearthBed() {
  const pieces: T.BufferGeometry[] = [];
  let seed = 193;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function bake(g: T.BufferGeometry, base: string, rough: number, heat = 0, wood = false) {
    const geometry = g.index ? g.toNonIndexed() : g;
    const p = geometry.attributes.position;
    const colors: number[] = [],
      glow: number[] = [],
      grain: number[] = [];
    const colour = new T.Color(base);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      // Continuous variation at shared vertices keeps facets sealed.
      const noise = Math.sin(x * 33 + z * 17) * Math.sin(y * 47 - z * 21);
      p.setY(i, y + rough * noise);
      const shade = 0.78 + 0.18 * noise + 0.13 * rand();
      colors.push(colour.r * shade, colour.g * shade, colour.b * shade);
      grain.push(wood ? 1 : 0);
      const hot =
        (wood ? 0.04 : 1) * (heat * (0.14 + Math.pow(rand(), 3)) + 0.58 * Math.max(0, 1 - Math.hypot(x, z) * 1.8));
      glow.push(hot, hot * hot * 0.175, hot * 0.012);
    }
    geometry.computeVertexNormals();
    geometry.deleteAttribute("uv");
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geometry.setAttribute("timber", new T.Float32BufferAttribute(grain, 1));
    geometry.setAttribute("heat", new T.Float32BufferAttribute(glow, 3));
    pieces.push(geometry);
  }
  bake(new T.CylinderGeometry(0.49, 0.52, 0.09, 24).translate(0, 0.035, 0), "#352b29", 0.01);
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    bake(
      new T.IcosahedronGeometry(1, 1)
        .scale(0.13 + rand() * 0.04, 0.118 + rand() * 0.046, 0.13)
        .rotateY(a)
        .translate(0.545 * Math.sin(a), 0.093, 0.545 * Math.cos(a)),
      ["#716559", "#635d5b", "#484547"][i % 3],
      0.029,
    );
  }
  for (let i = 0; i < 65; i++) {
    const a = i * 2.4,
      r = 0.39 * Math.sqrt(rand());
    bake(
      new T.IcosahedronGeometry(0.027 + 0.05 * rand(), 0)
        .scale(1, 0.64, 1)
        .translate(r * Math.sin(a), 0.114, r * Math.cos(a)),
      "#281f20",
      0.006,
      rand() * 2.2,
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = 0.4 + i * 2.4;
    const log = new T.CylinderGeometry(0.057, 0.076, 0.65, 10, 10);
    log
      .rotateZ(1.01)
      .rotateY(a)
      .translate(0.13 * Math.cos(a), 0.273, -0.13 * Math.sin(a));
    bake(log, "#36201a", 0.012, 0.08, true);
  }
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  material.onBeforeCompile = (shader) => {
    const varyings = "varying vec3 vHeat; varying vec3 local; varying float wood;\n";
    shader.vertexShader =
      "attribute vec3 heat; attribute float timber;\n" +
      varyings +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vHeat=heat; local=position; wood=timber;",
      );
    shader.fragmentShader =
      varyings +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      float grain=fract(sin(dot(floor(local*270.),vec3(12.9,38.5,4.2)))*2187.);
      diffuseColor.rgb*=.63+.64*grain;
      totalEmissiveRadiance+=vHeat;
      if(wood>.5){
        float splits=sin(103.*local.y+5.*sin(37.*local.x+42.*local.z)+grain*.78);
        float bark=smoothstep(.95,1.,splits);
        diffuseColor.rgb*=.36+.64*abs(splits);
        totalEmissiveRadiance+=vec3(1.6,.104,.006)*bark*(1.-smoothstep(.09,.4,length(local.xz)));
      }
    `,
      );
  };
  return new T.Mesh(mergeGeometries(pieces), material);
}

// Plumes, embers and smoke have separate trajectories in world space. Each
// eye expands the particles in its own view plane, without a post-process.
export function combustion() {
  const geometry = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(2, 2);
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.instanceCount = 48;
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.7);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { seconds: { value: 0 } },
    vertexShader: `
      uniform float seconds;
      varying vec2 v;
      varying float age,kind,phase;
      void main(){
        float id=float(gl_InstanceID);
        phase=id*2.39996;
        kind=id<12.?0.:id<39.?1.:2.;
        age=fract(.618*id+seconds*(kind==0.?1.65:kind==1.?.78:.36)*(.92+.19*sin(id*47.)));
        vec2 radial=vec2(sin(phase),cos(phase));
        float wind=sin(seconds*4.+phase+age*2.);
        vec3 p;
        vec2 size;
        if(kind==0.){
          p=vec3(radial.x*.187,.42+.07*wind,radial.y*.187);
          size=vec2(.15,.42+.1*sin(phase+seconds*6.)+.055*wind);
        }else if(kind>.5 && kind<1.5){
          p=vec3(radial.x*(.09+age*.24)+age*.23,.27+age*(.8+.7*sin(id*3.7)),radial.y*.21+.055*wind);
          size=vec2(.005,.009+.012*age);
        }else{
          p=vec3(age*.5+.09*wind,.71+age*1.55,.14*radial.y);
          size=vec2(.16+.39*age);
        }
        vec4 centre=modelViewMatrix*vec4(p,1.);
        v=position.xy;
        centre.xy+=v*size*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader: `
      uniform float seconds;
      varying vec2 v;
      varying float age,kind,phase;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 f=fract(p),i=floor(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        if(kind>.5 && kind<1.5){
          gl_FragColor=vec4(1.,.42+.5*(1.-age),.13,(1.-smoothstep(.16,1.,length(v)))*(1.-age*age));
        }else if(kind>1.5){
          float cloud=noise(v*2.8+phase+age);
          gl_FragColor=vec4(.51,.48,.45,cloud*.29*sin(age*3.14159)*(1.-smoothstep(.14,1.,length(v))));
        }else{
          float h=v.y*.5+.5;
          vec2 uv=vec2(v.x*1.8+phase,h*3.7-seconds*3.5);
          float warp=noise(uv)*.56+noise(uv*2.7)*.30+noise(uv*5.6)*.14;
          float x=v.x+.29*sin(phase+seconds*4.-h*6.)*h+.64*(warp-.5)*h;
          float fire=1.-abs(x)*1.38-h*h*1.38+1.25*(warp-.51);
          float edge=(1.-smoothstep(.79,1.,abs(v.x)))*smoothstep(0.,.22,h)*(1.-smoothstep(.81,1.,h));
          float alpha=smoothstep(-.18,.32,fire)*edge;
          vec3 col=mix(vec3(1.,.16,.012),vec3(1.,.71,.075),smoothstep(.01,.58,fire));
          col=mix(col,vec3(1.,.99,.81),smoothstep(.48,1.,fire));
          gl_FragColor=vec4(col,alpha*.83);
        }
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.renderOrder = 4;
  mesh.raycast = () => {};
  return mesh;
}

// In XR the four point lights are off. A small terrain-following patch
// gives the snow a flickering amber reflection without lighting the whole scene.
function reflection() {
  const geometry = new T.PlaneGeometry(3.6, 3.6, 12, 12).rotateX(-Math.PI / 2);
  const colors = [];
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const falloff = Math.max(0, 1 - r / 1.8) ** 3;
    colors.push(falloff, 0.18 * falloff, 0.017 * falloff);
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  );
  mesh.renderOrder = 3;
  mesh.raycast = () => {};
  return mesh;
}
const reflections: ReturnType<typeof reflection>[] = [];
let bed: ReturnType<typeof hearthBed> | undefined;
const fires: ReturnType<typeof combustion>[] = [];
export function firePit(x: number, z: number, y: number, index: number, ground: (dx: number, dz: number) => number, independent = false) {
  const group = new T.Group();
  bed ??= hearthBed();
  const stones = bed.clone();
  stones.rotation.y = index * 1.7;
  const flame = independent ? combustion() : (fires[index] ??= combustion());
  const light = new T.PointLight("#ff8a3a", 0, 5, 2);
  light.position.y = 0.65;
  group.userData.nightLights = [{ x: 0, y: 0.65, z: 0, nx: 0, nz: 0, flame: true }];
  const spill = independent ? reflection() : (reflections[index] ??= reflection());
  const p = spill.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)) - y + 0.034);
  p.needsUpdate = true;
  spill.geometry.computeBoundingSphere();
  group.add(stones, flame, light, spill);
  const bench = new T.Mesh(
    new T.BoxGeometry(1.3, 0.16, 0.32),
    new T.MeshStandardMaterial({ color: "#5a3b28", roughness: 0.86 }),
  );
  bench.position.set(0, 0.28, 1.15);
  const benchSnow = new T.Mesh(
    new T.BoxGeometry(1.32, 0.05, 0.34),
    new T.MeshStandardMaterial({ color: "#f2f6fa", roughness: 0.8 }),
  );
  benchSnow.position.set(0, 0.38, 1.15);
  group.add(bench, benchSnow);
  group.position.set(x, y, z);
  return { group, flame, light, spill };
}

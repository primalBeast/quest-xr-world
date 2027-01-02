import * as T from "three";

export const moorSurface=`
  if(heath>0.){
    float y=terrainPoint.y;
    float drift=meadow(moor*.047);
    float swath=meadow(moor*vec2(.09,.18)+drift)+.48*meadow(moor*1.2);
    float grit=meadow(moor*6.)*closeUp;
    vec3 olive=mix(vec3(.091,.105,.051),vec3(.156,.138,.068),smoothstep(-.4,.3,swath));
    vec3 straw=mix(vec3(.202,.168,.087),vec3(.254,.202,.107),smoothstep(-.2,.45,swath));
    vec3 grass=mix(olive,straw,smoothstep(-.27,.31,drift+swath*.44));
    // Wind-scoured soil, with a ragged charcoal halo beneath the hearth.
    float court=1.-smoothstep(12.,25.,length(moor));
    grass=mix(grass,vec3(.173,.125,.083)*(1.+swath*.58),court*smoothstep(-.43,.22,swath-drift));
    grass*=mix(.16,1.,smoothstep(.84,2.25,length(moor-vec2(2.9,1.3))+.46*swath));
    // Offset intermittent beds across steep joints and oblique faults.
    vec2 face=vec2(moor.x-.46*moor.y,y);
    float split=meadow(moor*.31)+.38*meadow(moor*1.4);
    float joint=abs(meadow(face*vec2(.18,.029)+split*.13));
    float fault=abs(meadow(vec2(face.x*.04,(face.y+.72*face.x)*.24)+split*.18));
    float fissure=1.-smoothstep(.002,.036,min(joint,fault));
    float bed=sin(y*(1.5+.23*drift)+swath*2.+moor.x*.14+split);
    vec3 rock=vec3(.19,.194,.185)*(.96+.064*bed+.39*swath+.3*split-.39*fissure);
    float cover=smoothstep(.46,.9,n.z+.37*swath+.36*drift);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(rock,grass,cover)*(1.+grit*.48),heath);
  }
`;

type Finish="stone"|"crag"|"gravel";
const cache=new Map<Finish,{map:T.Texture,bumpMap:T.Texture,roughnessMap:T.Texture}>();
function weathering(kind:Finish){
  const n=256,base=new Uint8ClampedArray(n*n*4),packed=new Uint8ClampedArray(base.length);
  const {sin,cos,abs,PI}=Math;
  let seed=391;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4,u=2*PI*i/n,v=2*PI*j/n;
    const grain=random()-.5;
    const cloud=sin(u*2+cos(v*3))+cos(v+sin(u*4))+.5*sin(7*u-4*v);
    const detail=sin(19*v+cloud*3)+cos(13*u-17*v)+.5*sin(41*u+26*v);
    const fault=abs(sin(3*u+v+cloud*.56+detail*.075));
    const vein=(fault<.085 || abs(sin(u-2*v+.45*cloud+.08*detail))<.04) && cloud+grain<.83?1:0;
    const strata=kind==="crag"?sin(8*v+.69*cloud)+.36*sin(29*v+cloud):0;
    const lichen=cloud+detail*.29+grain*.8>1.23;
    const moss=cloud+detail*.33+grain*.5< -1.29;
    const gravel=kind==="gravel";
    const tone=201+19*cloud+detail*8+grain*(gravel?110:106)+strata*23-(gravel?0:vein*138);
    base.set(moss&&!gravel?[76+grain*48,98+grain*46,42,255]:lichen&&!gravel?[240,240,187+grain*77,255]:[tone,tone,tone,255],k);
    packed.set([136+grain*84+detail*(gravel?32:11)+strata*35-vein*69,228+grain*37+cloud*8,0,255],k);
  }
  function texture(data:Uint8ClampedArray){
    const t=new T.DataTexture(new Uint8Array(data.buffer),n,n);
    t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;
    t.minFilter=T.LinearMipMapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
    return t;
  }
  const map=texture(base),bumpMap=texture(packed);
  return {map,bumpMap,roughnessMap:bumpMap};
}
export function finish(kind:Finish){
  if(!cache.has(kind))cache.set(kind,weathering(kind));
  const material=new T.MeshStandardMaterial({...cache.get(kind),roughness:1,bumpScale:kind==="crag"?.18:.09});
  // Keep the three texture channels registered, but break the repeated
  // crack pattern across adjacent instances of the same stone.
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 shift=fract(instanceMatrix[3].xz*.371+instanceMatrix[3].y*vec2(.39,.73));
        vMapUv+=shift;
        vBumpMapUv+=shift;
        vRoughnessMapUv+=shift;
      #endif
    `);
  };
  return material;
}

export function ruinSilhouette(){
  // Fill beneath the crown where distant terrain tiles can undersample the summit.
  const n=256,data=new Uint8Array(n*n*4);
  for(let i=0;i<n;i++){
    const x=Math.abs(i-128)*.84;
    const flank=69*Math.max(0,1-Math.max(0,x-26)/99)**1.32;
    const crown=x<5?11-.12*x*x:x<10?7-.7*(x-5):4+2*Math.sin(i*.92)+Math.cos(i*1.4);
    const h=x<23?69+crown:flank+Math.sin(i*.7);
    for(let j=0;j<h*3;j++){
      if(x<3 && j>210 && j<225+3*Math.sqrt(9-x*x))continue;
      const c=69+9*Math.sin(i*.71)+7*Math.cos(j*.39);
      data.set(j<207?[c,c,c*.81,255]:[c,c,c*.94,255],4*(j*n+i));
    }
  }
  const map=new T.DataTexture(data,n,n);map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,alphaTest:.35}));
  sprite.scale.set(n*.84,n/3,1);sprite.position.y=n/6-69;
  return sprite;
}

import { fortressGlow } from "./helmsDeepModels.ts";
import * as T from "three";

// The haze is strongest in the river basin and fades before Minas Tirith.
export function riverMist(x:number,z:number){
  return 1-T.MathUtils.smoothstep(Math.hypot(Math.max(0,Math.abs(x-2473)-113),z-3640),60,157);
}
export const emberTime=new T.Uniform(0);
export const anduinMist=new T.Uniform(0);

// Eight metres per tile. The same chipped mortar field drives the colour,
// roughness and tangent normals. Wrap the derivatives across tile seams.
function ashlar(){
  const n=512,heights=new Float32Array(n*n);
  const albedo=new Uint8ClampedArray(n*n*4),normal=albedo.slice(),rough=albedo.slice();
  const {floor,sin,min,max,PI,abs}=Math;
  const fract=(v:number)=>v-floor(v);
  const hash=(x:number,y:number)=>fract(sin(x*123+y*317)*43758.54);
  // Periodic value noise keeps broken joints and mineral deposits seamless.
  const field=(x:number,y:number,f:number)=>{
    const a=floor(x*f),b=floor(y*f),u=fract(x*f),v=fract(y*f);
    const h=(i:number,j:number)=>hash((a+i)%f,(b+j)%f);
    return (1-v)*((1-u)*h(0,0)+u*h(1,0))+v*((1-u)*h(0,1)+u*h(1,1))-.5;
  };
  for(let i=0;i<n*n;i++){
    const x=i%n,y=floor(i/n),u=x/n,v=y/n;
    const grit=hash(x,y)-.5;
    const fine=field(u,v,128)+.65*grit,wear=field(u,v,32)+.55*fine;
    const cloud=field(u,v,5)+.57*field(u,v,13)+.36*wear;
    const t=16*v+.47*sin(6*PI*v)+.12*sin(14*PI*v)+.14*wear+.105*cloud+.057*sin(6*PI*u+4*sin(2*PI*v));
    const row=(floor(t)+16)%16;
    const count=5+floor(9*hash(2,row));
    const p=u*count+hash(1,row)+.22*sin(4*PI*u+row)+.084*wear+.037*fine;
    const block=hash((floor(p)+count)%count,row);
    const edge=min((.5-abs(fract(p)-.5))*16/count,.5-abs(fract(t)-.5));
    const joint=max(0,1-edge/(.049+.22*max(0,wear)))*min(1,max(.09,.64+1.52*cloud+.44*fine));
    const pit=max(0,fine+.56*wear-.37);
    const crack=max(0,1-abs(field(u,v,7)+.18*wear+.04*fine)*28)*min(1,max(0,cloud*6));
    heights[i]=.13*block+.34*fine+.26*wear-.64*joint-.31*pit-.35*crack;
    const c=214+32*(block-.5)+52*fine+67*cloud-76*joint-93*pit-153*crack;
    albedo.set([c+9+11*block,c+5,c-3-8*block,255],4*i);
    rough.set([128+219*cloud,219+31*joint+26*grit,0,255],4*i);
  }
  for(let i=0;i<n*n;i++){
    const h=(dx:number,dy:number)=>heights[((i+dx)&(n-1))+((floor(i/n)+dy)&(n-1))*n];
    const a=h(-1,0)-h(1,0),b=h(0,1)-h(0,-1),k=127/Math.hypot(a,b,1);
    normal.set([128+a*k,128+b*k,128+k,255],4*i);
  }
  function texture(bytes:Uint8ClampedArray){
    let t:T.Texture;
    if(typeof document!=="undefined"){
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=n;
      canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(bytes),n,n),0,0);
      t=new T.CanvasTexture(canvas);
    }else t=new T.DataTexture(new Uint8Array(bytes),n,n);
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.anisotropy=4;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
    t.needsUpdate=true;
    return t;
  }
  return {map:texture(albedo),roughnessMap:texture(rough),normalMap:texture(normal)};
}
let maps:ReturnType<typeof ashlar>|undefined;
export function limestone(level:number,vertexColors:boolean,coals=false){
  const m=new T.MeshStandardMaterial({...(level<2?(maps??=ashlar()):{}),roughness:1,vertexColors,side:T.DoubleSide});
  m.forceSinglePass=true;
  m.customProgramCacheKey=()=>coals?"osg-fire":"osg-stone";
  m.onBeforeCompile=shader=>{
    shader.uniforms.fortressGlow=fortressGlow;
    shader.vertexShader="varying vec3 masonry;\n"+shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        masonry=(instanceMatrix*vec4(position,1.)).xyz;
      #else
        masonry=position;
      #endif
      #if defined(USE_INSTANCING) && defined(USE_MAP)
        vec3 q=masonry;
        mat3 basis=mat3(instanceMatrix);
        vec3 n=abs(normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])))));
        vec2 stoneUV=vec2(n.x>n.z?q.z:q.x,n.y>.78?(n.x>n.z?q.x:q.z):q.y)*.125;
        vMapUv=stoneUV;
        vNormalMapUv=stoneUV;
        vRoughnessMapUv=stoneUV;
      #endif
    `);
    shader.fragmentShader="uniform float fortressGlow; varying vec3 masonry;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      #ifdef USE_MAP
        // Accumulate rain stains in long, narrow patches across adjacent
        // blocks, independent of the repeating mortar and individual UVs.
        vec2 wet=masonry.xz+vec2(.13,1.)*masonry.y;
        bool wall=abs(normalize(cross(dFdx(masonry),dFdy(masonry))).y)<.65;
        if(wall)
          wet=vec2(masonry.x+masonry.z,masonry.y+.23*masonry.z);
        float runoff=texture2D(roughnessMap,wet*vec2(.116,.027)).r;
        float soot=texture2D(roughnessMap,wet*.093).r;
        float shade=smoothstep(.27,.65,runoff*.55+soot*.45);
        if(!wall)shade=.24+.59*shade;
        float moss=(1.-smoothstep(.18,.45,soot))*(1.-smoothstep(-2.,6.,masonry.y));
        outgoingLight*=mix(vec3(.52,.51,.49),vec3(1.32),shade)*mix(vec3(1.),vec3(.86,.85,.72),moss);
      #endif
      outgoingLight+=fortressGlow*diffuseColor.rgb*vec3(.018,.035,.062);
      float veil=.26*smoothstep(25.,260.,length(vViewPosition));
      outgoingLight=mix(outgoingLight*vec3(1.08,1.13,1.18),vec3(.38,.46,.51)*min(1.,dot(outgoingLight,vec3(2.))),veil);
      #include <opaque_fragment>
    `);
    if(coals){
      shader.uniforms.emberTime=emberTime;
      shader.vertexShader="uniform float fortressGlow, emberTime; attribute float heat; varying float fire;\n"+shader.vertexShader.replace(
        "#include <begin_vertex>",`
        #include <begin_vertex>
        fire=heat;
        if(heat>1.){
          float phase=emberTime*7.+position.x*15.+position.z*12.;
          float lift=(heat-1.)*fortressGlow;
          transformed.y+=lift*(.89+.11*sin(phase));
          transformed.xz+=lift*vec2(.14*sin(phase*.58),.12*cos(phase*.83));
          fire=.087;
        }`);
      shader.fragmentShader="varying float fire;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
        vec3 ember=max(0.,fire)*vec3(5.,1.72*max(0.,fire),.15);
        vec3 bounce=max(0.,-fire)*diffuseColor.rgb*vec3(.85,.32,.064);
        outgoingLight+=fortressGlow*(ember+bounce);
        #include <opaque_fragment>
      `);
    }
  };
  return m;
}

export const osgiliathSurface=`
  vec2 ruins=abs(terrainPoint.xz-vec2(2473.,3640.));
  float ward=smoothstep(60.,66.,ruins.x)*(1.-smoothstep(33.,45.,ruins.y))*
    (1.-smoothstep(0.,12.,max(2360.-terrainPoint.x,terrainPoint.x-2605.)));
  if(ward>0.){
    vec2 p=terrainPoint.xz;
    float grit=meadow(p*5.)+.53*grain(p*27.);
    float growth=meadow(p*.46)+.61*grit+.45*meadow(p*1.55);
    vec2 tile=p*vec2(1.43,2.1)+.21*grit+.46*meadow(p*.76);
    tile.x+=.5*mod(floor(tile.y),2.);
    vec2 bevel=.5-abs(fract(tile)-.5);
    float seam=(1.-smoothstep(.01,.11,min(bevel.x,bevel.y)))*midDetail;
    vec3 road=vec3(.29,.284,.26)*(.9+.33*grain(floor(tile))-.53*seam);
    vec3 soil=mix(vec3(.17,.14,.106),vec3(.096,.105,.064),smoothstep(.09,.39,growth));
    vec3 stone=mix(road,soil,smoothstep(-.28,.23,growth+.3*smoothstep(1.,4.,ruins.y)));
    float flanks=smoothstep(2.,5.,ruins.y+growth);
    stone*=1.-.32*flanks-.19*smoothstep(.1,.37,growth);
    float incline=1.-abs(transformNormalByInverseViewMatrix(vNormal,viewMatrix).y);
    stone=mix(stone,soil*.58,smoothstep(.18,.52,incline));
    stone=mix(vec3(.069,.076,.071),stone,smoothstep(6.,9.,terrainPoint.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,stone*(1.+.84*grit),ward);
    groundSlope+=ward*closeUp*sign(fract(tile)-.5)*seam*.21;
  }
`;

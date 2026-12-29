import * as T from "three";

// Width in metres of one photographic tile.
const metres={grass:2.6,dirt:3.4,stone:2.8,brick:1.8,wood:2.1,painted_wood:2,thatch:3,slate:2.4,bark:2,plaster:3,moss:1.4};
export type Surface=keyof typeof metres;
const textures=new Map<Surface,ReturnType<typeof load>>();
function load(key:Surface){
  const loader=new T.TextureLoader();
  function channel(name:string){
    const map=loader.load('/textures/shire/'+key+'_'+name+'.webp');
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=4;
    map.colorSpace=name==="albedo"?T.SRGBColorSpace:T.NoColorSpace;
    return map;
  }
  return {map:channel("albedo"),normalMap:channel("normal"),roughnessMap:channel("rough")};
}
export function maps(key:Surface){
  if(typeof window==="undefined" || typeof Image==="undefined")return;
  if(!textures.has(key))textures.set(key,load(key));
  return textures.get(key)!;
}

const cache=new Map<string,T.MeshStandardMaterial>();
export function buildingMaterial(key:Surface|"glass"|"lantern"|"metal"){
  let mat=cache.get(key);
  if(mat)return mat;
  if(key==="glass" || key==="lantern"){
    // Composite the warm interior behind the reflective pane in the same
    // opaque pass. Keep emissiveIntensity available for the lighting cycle.
    mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.17,metalness:.18,
      emissive:0xffa454,emissiveIntensity:key==="glass"?.14:.48});
    if(key==="glass")mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",`
        #include <emissivemap_fragment>
        totalEmissiveRadiance*=pow(max(dot(normal,normalize(vViewPosition)),0.),2.)*(1.18-vColor.b);
      `);
    };
  }else if(key==="metal"){
    mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.68,roughness:.35});
  }else{
    const strength=key==="plaster"?.38:key==="wood"?.55:.78;
    mat=new T.MeshStandardMaterial({vertexColors:true,...maps(key),normalScale:new T.Vector2(strength,strength)});
    if(key==="plaster"){
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
          #ifdef USE_MAP
            vec3 lime=texture2D(map,vMapUv).rgb;
            diffuseColor.rgb*=mix(vec3(.2,.185,.156),lime,.42);
          #endif
        `);
      };
    }
    if(key==="painted_wood"){
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
          #ifdef USE_MAP
            vec3 paint=texture2D(map,vMapUv).rgb;
            diffuseColor.rgb*=clamp(dot(paint,vec3(.21,.72,.07))*5.,.15,2.);
          #endif
        `);
      };
    }
  }
  mat.name="shire-"+key;
  cache.set(key,mat);
  return mat;
}

// Project each hard face along its dominant axis before rotating the piece.
// Smooth roofs use continuous surface coordinates supplied by their builders.
export function project(g:T.BufferGeometry,key:Surface,dx=0,dy=0,dz=0){
  const {position:p,normal:n,uv}=g.attributes;
  const m=metres[key];
  g.computeBoundingBox();
  const size=g.boundingBox!.getSize(new T.Vector3());
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)+dx,y=p.getY(i)+dy,z=p.getZ(i)+dz;
    const a=Math.abs(n.getX(i)),b=Math.abs(n.getY(i)),c=Math.abs(n.getZ(i));
    const side=a>c && a>b,top=b>c && b>=a;
    let u=side?z:x,v=top?z:y;
    if(key==="wood" && (side?size.z:size.x)<(top?size.z:size.y))[u,v]=[v,-u];
    if(key==="thatch" || key==="slate")[u,v]=[v,u];
    uv.setXY(i,u/m+.5,v/m+.5);
  }
}

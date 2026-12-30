import * as T from "three";
import type { Hydrology } from "../shared/heightmap.ts";

// Use the actual water triangles for buoyancy, including concave shores and holes.
export function buildHydrology(data:Hydrology){
  const vertices:number[]=[], indices:number[]=[];
  for(const line of data.rivers){
    for(let i=0;i<line.length;i++){
      const a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)],p=line[i];
      const dx=b.x-a.x,dz=b.z-a.z,s=p.width*.5/(Math.hypot(dx,dz)||1);
      const j=vertices.length/3;
      vertices.push(p.x-dz*s,p.y,p.z+dx*s,p.x+dz*s,p.y,p.z-dx*s);
      if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
    }
  }
  for(const lake of data.lakes){
    const rings=lake.rings.map(r=>r.map(p=>new T.Vector2(p.x,p.z)));
    const start=vertices.length/3;
    const faces=T.ShapeUtils.triangulateShape(rings[0],rings.slice(1));
    for(const ring of rings)for(const p of ring)vertices.push(p.x,lake.y,p.y);
    for(const [a,b,c] of faces)indices.push(start+a,start+c,start+b);
  }
  const geometry=new T.BufferGeometry();
  const v=new Float32Array(vertices);
  geometry.setAttribute("position",new T.BufferAttribute(v,3));
  geometry.setIndex(indices);
  const cells=new Map<number,number[]>();
  const cell=(x:number)=>Math.floor(x/32);
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
    const right=cell(Math.max(v[a],v[b],v[c])),south=cell(Math.max(v[a+2],v[b+2],v[c+2]));
    for(let z=cell(Math.min(v[a+2],v[b+2],v[c+2]));z<=south;z++)
      for(let x=cell(Math.min(v[a],v[b],v[c]));x<=right;x++){
        const key=z*65536+x;
        let list=cells.get(key);
        if(!list)cells.set(key,list=[]);
        list.push(i);
      }
  }
  function level(x:number,z:number,sea:number){
    const list=cells.get(cell(z)*65536+cell(x));
    if(!list)return sea;
    for(const i of list){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
      const ax=v[a]-v[c],az=v[a+2]-v[c+2],bx=v[b]-v[c],bz=v[b+2]-v[c+2];
      const dx=x-v[c],dz=z-v[c+2],det=ax*bz-az*bx;
      if(!det)continue;
      const u=(dx*bz-dz*bx)/det,w=(dz*ax-dx*az)/det;
      if(u>=0 && w>=0 && u+w<=1)sea=Math.max(sea,u*v[a+1]+w*v[b+1]+(1-u-w)*v[c+1]);
    }
    return sea;
  }
  return {geometry,level};
}

export function inlandMaterial(ocean:T.ShaderMaterial,deepingStream=false){
  const material=ocean.clone();
  material.uniforms=ocean.uniforms;
  if(deepingStream)material.defines.DEEPING_STREAM=1;
  material.side=T.DoubleSide;
  material.forceSinglePass=true;
  material.depthWrite=true;
  material.depthFunc=T.LessDepth;
  material.polygonOffset=true;
  material.polygonOffsetFactor=-1;
  material.polygonOffsetUnits=-2;
  material.vertexShader=`
    varying vec3 vWorld;
    varying vec2 sea;
    void main(){
      sea=position.xz;
      vec4 world=modelMatrix*vec4(position,1.);
      vWorld=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`;
  return material;
}

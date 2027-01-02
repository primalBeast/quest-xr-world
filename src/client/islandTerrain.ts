import { valeSurface, valeRock } from "./minasMorgulMaterials.ts";
import { anduinMist, osgiliathSurface } from "./osgiliathMaterials.ts";
import { portalCuts } from "./cirithUngolMaterials.ts";
import { forestCover, trailDistance, woodland } from "../shared/fangorn.ts";
import { forestMist, forestSurface } from "./fangornMaterials.ts";
import { summit } from "../shared/weathertop.ts";
import { moorSurface } from "./weathertopMaterials.ts";
import { MINAS_TIRITH_X, MINAS_TIRITH_Z } from "../shared/minasTirith.ts";
import { rivendellLandscape } from "./rivendellModels.ts";
import { RIVENDELL_X, RIVENDELL_Z, rivendellRanges } from "../shared/rivendell.ts";
import { BLACK_GATE_FRONT, BLACK_GATE_X, BLACK_GATE_Z } from "../shared/blackGate.ts";
import { beamWidth, searchOrigin, searchAxis, searchStrength } from "./baradDurLighting.ts";
import { BARAD_DUR_X, BARAD_DUR_Z } from "../shared/baradDur.ts";
import { night, forgeHeat, pitHeat, hearths, mouths } from "./isengardLighting.ts";
import { ISENGARD_X, ISENGARD_Z, isengardPits, isengardRoad, isengardRing } from "../shared/isengard.ts";
import { mordorCoverage } from "../shared/mordor.ts";
import { maps } from "./shireMaterials.ts";
import { laneMask, laneSurface } from "./shireRoads.ts";
import { SHIRE_X, SHIRE_Z } from "../shared/shire.ts";
import * as T from "three";
import { islandFolder, installIsland, loadIsland, type HeightGrid } from "../shared/heightmap.ts";
import { sampleDeltaHeight,samplePaint } from "../shared/terrain.ts";
import { CHUNK_SIZE,type TerrainChunkDelta } from "../shared/schema.ts";
import { buildHydrology } from "./hydrology.ts";

export function islandFogDensity(fogDensity:number,worldSizeMeters=6144){
  const baseDensity=Math.min(.00045,.00013+fogDensity*.012);
  return worldSizeMeters>6144 ? baseDensity*(6144/worldSizeMeters) : baseDensity;
}

const segments=24;
const paintColors=[[0,0,0,0],[.18,.38,.09,1],[.22,.21,.2,1],[.9,.93,.96,1],[.67,.58,.32,1],[.08,.08,.09,1]];
function overlaps(t:Tile,deltas:Map<string,TerrainChunkDelta>){
  for(const chunk of deltas.values()){
    const x=chunk.chunkX*CHUNK_SIZE,z=chunk.chunkZ*CHUNK_SIZE;
    if(x<=t.x+t.size+1 && x+CHUNK_SIZE>=t.x-1 && z<=t.z+t.size+1 && z+CHUNK_SIZE>=t.z-1)return true;
  }
  return false;
}
export type Tile={x:number;z:number;size:number;mask:number};
// A split radius >= one tile width guarantees adjacent leaves differ by at most 2:1.
// Test the neighbouring parent directly, independent of tile creation order.
export function tiles(size:number,px:number,pz:number){
  const leaves:Tile[]=[];
  const half=size/2;
  function split(x:number,z:number,s:number){
    return s>12 && Math.max(Math.abs(px-x-s/2),Math.abs(pz-z-s/2))<1.65*s;
  }
  function visit(x:number,z:number,s:number){
    const h=s/2;
    if(split(x,z,s)){
      visit(x,z,h);visit(x+h,z,h);visit(x,z+h,h);visit(x+h,z+h,h);
      return;
    }
    const parent=(v:number)=>Math.floor((v+half)/(2*s))*2*s-half;
    const coarse=(a:number,b:number)=>s<size/8 && a>=-half && b>=-half && a<half && b<half &&
      !split(parent(a),parent(b),2*s);
    const mask=(coarse(x-s,z)?1:0)|(coarse(x+s,z)?2:0)|(coarse(x,z-s)?4:0)|(coarse(x,z+s)?8:0);
    leaves.push({x,z,size:s,mask});
  }
  for(let j=0;j<8;j++)for(let i=0;i<8;i++)visit(i*size/8-half,j*size/8-half,size/8);
  return leaves;
}

// Collapse alternate boundary indices onto shared samples. No skirts or T-junctions.
export function tileIndices(mask:number){
  const n=segments,out=new Uint16Array(n*n*6);
  function index(x:number,z:number){
    if((x===0 && mask&1)||(x===n && mask&2))z-=z%2;
    if((z===0 && mask&4)||(z===n && mask&8))x-=x%2;
    return z*(n+1)+x;
  }
  let k=0;
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const a=index(x,z),b=index(x+1,z),c=index(x,z+1),d=index(x+1,z+1);
    out[k++]=a;out[k++]=c;out[k++]=b;out[k++]=b;out[k++]=c;out[k++]=d;
  }
  return out;
}
const patterns=Array.from({length:16},(_,i)=>tileIndices(i));

export class IslandTerrain {
  readonly group=new T.Group();
  private valley?:ReturnType<typeof rivendellLandscape>;
  private live=new Map<string,T.Mesh>();
  private pool:T.Mesh[]=[];
  private normal=new T.Vector3();
  constructor(private grid:HeightGrid,private material:T.Material){}
  private acquire(){
    const pooled=this.pool.pop();
    if(pooled)return pooled;
    const geo=new T.BufferGeometry();
    for(const attr of ["position","normal","uv"]){
      const count=attr==="uv"?2:3;
      geo.setAttribute(attr,new T.BufferAttribute(new Float32Array((segments+1)**2*count),count).setUsage(T.DynamicDrawUsage));
    }
    geo.setAttribute("wood",new T.BufferAttribute(new Float32Array((segments+1)**2*3),3));
    geo.setAttribute("ash",new T.BufferAttribute(new Uint8Array((segments+1)**2),1,true));
    geo.setAttribute("paint",new T.BufferAttribute(new Uint8Array((segments+1)**2*4),4,true));
    geo.setIndex(new T.BufferAttribute(new Uint16Array(patterns[0].length),1));
    const mesh=new T.Mesh(geo,this.material);
    mesh.matrixAutoUpdate=false;
    mesh.receiveShadow=true;
    return mesh;
  }
  update(px:number,pz:number,deltas:Map<string,TerrainChunkDelta>,dirty=false){
    forestMist.value=this.grid.shire?forestCover(px,pz):0;
    if(this.grid.shire && (this.valley || Math.hypot(px-RIVENDELL_X,pz-RIVENDELL_Z)<rivendellRanges[2])){
      if(!this.valley){
        this.valley=rivendellLandscape(this.grid);
        this.group.add(this.valley.root);
      }
      this.valley.tick(0,0,px,pz);
    }
    const wanted=new Map(tiles(this.grid.size,px,pz).map(t=>[t.x+","+t.z+","+t.size,t]));
    for(const [key,m] of this.live)if(!wanted.has(key)){
      this.pool.push(m);this.live.delete(key);this.group.remove(m);
    }
    for(const [key,t] of wanted){
      let mesh=this.live.get(key);
      const fresh=!mesh;
      if(!mesh){
        mesh=this.acquire();this.live.set(key,mesh);this.group.add(mesh);
      }
      if(mesh.userData.mask!==t.mask){
        mesh.geometry.index!.array.set(patterns[t.mask]);
        mesh.geometry.index!.needsUpdate=true;
        mesh.userData.mask=t.mask;
      }
      mesh.userData.tile=t;
      if(fresh || (dirty && (mesh.userData.edited || overlaps(t,deltas)))){
        mesh.userData.edited=this.fill(mesh.geometry,t,deltas);
      }
    }
  }
  patch(x:number,z:number,radius:number,deltas:Map<string,TerrainChunkDelta>){
    for(const mesh of this.live.values()){
      const tile:Tile=mesh.userData.tile;
      const r=radius+2;
      if(x+r<tile.x || x-r>tile.x+tile.size || z+r<tile.z || z-r>tile.z+tile.size)continue;
      mesh.userData.edited=this.fill(mesh.geometry,tile,deltas);
    }
  }
  private fill(g:T.BufferGeometry,t:Tile,deltas:Map<string,TerrainChunkDelta>){
    const {position,normal,uv,paint,ash}=g.attributes,grid=this.grid;
    const edited=deltas.size>0 && overlaps(t,deltas);
    if(!edited)paint.array.fill(0);
    const dx=(grid.width-1)/grid.width,dz=(grid.height-1)/grid.height;
    let i=0;
    for(let j=0;j<=segments;j++)for(let k=0;k<=segments;k++,i++){
      const x=t.x+k*t.size/segments,z=t.z+j*t.size/segments;
      const y=grid.elevation(x,z);
      const n=this.normal;
      grid.normal(x,z,n);
      if(edited){
        const color=paintColors[samplePaint(x,z,deltas)]??paintColors[0];
        paint.setXYZW(i,color[0],color[1],color[2],color[3]);
        n.divideScalar(n.y);
        n.x+=sampleDeltaHeight(deltas,x-.5,z)-sampleDeltaHeight(deltas,x+.5,z);
        n.z+=sampleDeltaHeight(deltas,x,z-.5)-sampleDeltaHeight(deltas,x,z+.5);
        n.normalize();
      }
      const cover=grid.shire?forestCover(x,z):0;
      g.attributes.wood.setXYZ(i,cover,cover?Math.min(6,trailDistance(x,z)):6,cover && t.size<=96?woodland().shade(x,z):0);
      ash.setX(i,mordorCoverage("middle-earth",x,z));
      position.setXYZ(i,x,y+(edited?sampleDeltaHeight(deltas,x,z):0),z);
      normal.setXYZ(i,n.x,n.y,n.z);
      uv.setXY(i,.5+x/grid.size*dx,.5+z/grid.size*dz);
    }
    g.attributes.wood.needsUpdate=ash.needsUpdate=paint.needsUpdate=position.needsUpdate=normal.needsUpdate=uv.needsUpdate=true;
    g.computeBoundingBox();g.computeBoundingSphere();
    return edited;
  }
}

// Grade and colour use the same pit centres. Leave painted edits on top.
// Source centres match the fire recesses in the merged meshes. Limit work
// to the yard and fade with the detailed tier of each intact assembly.
function spill(points:{x:number,z:number}[]){
  return points.map(({x,z})=>`{
    vec2 delta=yard-vec2(${x.toFixed(3)},${z.toFixed(3)});
    nearest=min(nearest,dot(delta,delta));
  }`).join("");
}
const ironworksSurface=`
  vec3 yardLight=vec3(0.);
  vec2 yard=terrainPoint.xz-vec2(${ISENGARD_X}.0,${ISENGARD_Z}.0);
  float radiusYard=length(yard);
  if(radiusYard<165.){
    float drift=meadow(yard*.083);
    float grit=meadow(yard*.87)+.7*meadow(yard*.22);
    float road=abs(yard.x+drift*1.4)-${isengardRoad.width/2}.0+grit*1.8;
    float lane=(1.-smoothstep(-1.8,2.,road))*smoothstep(6.,13.,yard.y)
      *(1.-smoothstep(${isengardRoad.endZ-12}.0,160.,yard.y+grit*5.));
    float plain=1.-smoothstep(${isengardRing.radius}.0,104.,radiusYard+grit*3.+drift*5.);
    float excavation=0.;
    ${isengardPits.map(({x,z,radius})=>`
      excavation=max(excavation,1.-smoothstep(.44,1.1,(length(yard-vec2(${x}.0,${z}.0))+grit)/${radius}.0));`).join("")}
    vec2 soilUv=yard*vec2(1.,-1.)/3.4;
    vec3 dirt=texture2D(dirtColor,soilUv).rgb;
    float wear=1.-smoothstep(.08,.68,abs(abs(yard.x+drift*1.5)-1.52+grit*.53));
    vec3 soil=mix(vec3(.195,.186,.178),vec3(.28,.241,.211),.41+drift);
    // Wind-streaked ash breaks up the yard without changing walking support.
    float cinders=meadow(yard*vec2(.36,.88)+drift*2.)+.46*grit-.38*drift;
    soil=mix(soil,vec3(.345,.343,.334),.56*smoothstep(.18,.54,cinders));
    soil*=1.-.32*smoothstep(.29,.55,-cinders);
    soil=mix(soil,vec3(.345,.273,.202)*(1.-.21*wear*(.55+grit)),lane);
    soil*=1.-.51*(1.-smoothstep(3.,6.,abs(radiusYard-92.)));
    soil*=clamp(.68+dirt*2.4+grit*.49+drift*.4,.33,1.85)*(1.-.81*excavation);
    float coverage=max(plain,lane);
    diffuseColor.rgb=mix(diffuseColor.rgb,soil,coverage);
    groundSlope=(texture2D(dirtNormal,soilUv).rg*2.-1.)*.72*coverage*(1.-painted.a);
    groundRough=mix(groundRough,texture2D(dirtRough,soilUv).g,coverage);
    pasture=max(pasture,coverage);
    yardLight=soil*plain*night*vec3(.057,.085,.145);
    if(radiusYard<88. && forgeHeat+pitHeat>0.){
      float nearest=999.;
      ${spill(hearths)}
      float heat=forgeHeat*exp(-nearest*.022);
      nearest=999.;
      ${spill(mouths)}
      heat+=pitHeat*exp(-nearest*.047);
      yardLight+=vec3(1.,.235,.035)*heat*(.11+.89*night)*(.15+soil*2.);
    }
  }
`;

function surface(map:T.Texture,baked:T.Texture,ao:T.Texture,size:number,cliff:T.Texture,shire:boolean,groundFlash:T.Uniform<T.Vector3>){
  const lanes=shire?laneMask():null;
  map.colorSpace=T.SRGBColorSpace;
  for(const tex of [map,baked,ao,cliff]){
    tex.flipY=false;
    tex.anisotropy=8;
    tex.minFilter=T.LinearMipmapLinearFilter;
    tex.magFilter=T.LinearFilter;
    tex.generateMipmaps=true;
    tex.needsUpdate=true;
  }
  const mat=new T.MeshStandardMaterial({map,roughness:.89});
  mat.customProgramCacheKey=()=>shire?"shire-ground":"island-ground";
  const grass=shire?maps("grass"):null,dirt=shire?maps("dirt"):null;
  mat.onBeforeCompile=shader=>{
    if(grass && dirt)Object.assign(shader.uniforms,{
      night,forgeHeat,pitHeat,grassColor:{value:grass.map},grassNormal:{value:grass.normalMap},grassRough:{value:grass.roughnessMap},
      dirtColor:{value:dirt.map},dirtNormal:{value:dirt.normalMap},dirtRough:{value:dirt.roughnessMap}
    });
    if(!mat.map)return; // wireframe
    shader.uniforms.groundFlash=groundFlash;
    if(shire)Object.assign(shader.uniforms,{anduinMist,forestMist,searchOrigin,searchAxis,searchStrength});
    shader.vertexShader=`
      attribute vec3 wood;
      attribute float ash;
      attribute vec4 paint;
      varying vec3 woodland;
      varying vec4 painted;
      varying vec3 terrainPoint;
      varying float strikeLight, ashCoverage;
      uniform vec3 groundFlash;
      ${shire?"uniform vec3 searchOrigin,searchAxis; uniform float searchStrength; varying float searchHeat;":""}
    `+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      terrainPoint=position;
      woodland=wood;
      painted=paint;
      vec2 delta=(position.xz-groundFlash.xy)/1580.;
      ashCoverage=ash;
      ${shire?`
        vec3 toGround=position-searchOrigin;
        float along=dot(toGround,searchAxis);
        vec3 offset=toGround-along*searchAxis;
        float width=max(1.,${beamWidth});
        searchHeat=searchStrength*(1.-smoothstep(.0,1.,dot(offset,offset)/(width*width)))
          *smoothstep(0.,100.,along)*(1.-smoothstep(850.,1300.,along));
      `:""}
      strikeLight=ash*groundFlash.z*max(0.,1.-dot(delta,delta)*.4);
    `);
    Object.assign(shader.uniforms,{lanes:{value:lanes},cliff:{value:cliff},baked:{value:baked},occlusion:{value:ao},metres:{value:size}});
    shader.fragmentShader=`
      varying vec3 terrainPoint;
      varying vec3 woodland;
      varying vec4 painted;
      varying float strikeLight, ashCoverage;
      uniform sampler2D lanes,baked,occlusion,cliff;
      uniform float metres;
      ${shire?"varying float searchHeat; uniform float anduinMist,forestMist,night,forgeHeat,pitHeat; uniform sampler2D grassColor,grassNormal,grassRough,dirtColor,dirtNormal,dirtRough;":""}
      float meadow(vec2 p){
        vec2 f=fract(p);f=f*f*(3.-2.*f);
        vec2 cell=floor(p);
        vec4 h=cell.x+cell.y*137.+vec4(0.,1.,137.,138.);
        h=fract(h*.1031);h*=h+33.33;h=fract(h*(h+h));
        return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5;
      }
      float grain(vec2 p){
        vec2 f=fract(p);f=f*f*(3.-2.*f);
        vec3 q=fract(floor(p).xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        vec4 h=fract((q.x+q.y)*q.z+vec4(0.,.31,.63,.89));
        return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5;
      }
    `+shader.fragmentShader.replace("#include <map_fragment>",`
      #include <map_fragment>
      // Let dark ash reflect diffuse light before applying rock detail and occlusion.
      diffuseColor.rgb+=ashCoverage*vec3(.026,.028,.031);
      vec2 ground=(vMapUv-.5)*metres;
      float viewDistance=length(vViewPosition);
      float closeUp=1.-smoothstep(3.,42.,viewDistance);
      float midDetail=1.-smoothstep(28.,210.,viewDistance);
      vec3 n=normalize(texture2D(baked,vMapUv).rgb*2.-1.);
      ${shire?`
        // Reproject the gneiss using the new escarpment, not the baked slope.
        vec2 dell=terrainPoint.xz-vec2(${RIVENDELL_X},${RIVENDELL_Z});
        float valley=1.-smoothstep(140.,200.,length(dell));
        vec2 city=terrainPoint.xz-vec2(${MINAS_TIRITH_X}.0,${MINAS_TIRITH_Z}.0);
        valley=max(valley,1.-smoothstep(116.,135.,length(city)));
        vec2 moor=terrainPoint.xz-vec2(${summit.x}.0,${summit.z}.0);
        float heath=1.-smoothstep(167.,235.,length(moor));
        if(max(valley,heath)>0.){
          vec3 slope=transformNormalByInverseViewMatrix(vNormal,viewMatrix);
          n=normalize(mix(n,vec3(slope.x,-slope.z,slope.y),max(valley,1.-smoothstep(96.,130.,length(moor)))));
        }
      `:""}
      ${shire?moorSurface:""}
      float detail=0.;
      float distanceM=length(vViewPosition);
      float stoneFade=1.-smoothstep(850.,2450.,distanceM);
      if(stoneFade>0.){
        vec3 w=pow(abs(n.xzy),vec3(4.));
        w/=dot(w,vec3(1.));
        vec3 p=terrainPoint/83.;
        p.y+=.18*p.x-.12*p.z;
        vec3 stone=texture2D(cliff,p.zy).rgb*w.x+texture2D(cliff,p.xz).rgb*w.y+texture2D(cliff,p.xy).rgb*w.z;
        float crags=1.-smoothstep(.35,.86,n.z);
        float snow=smoothstep(525.,790.,terrainPoint.y+105.*(stone.g-.22))*smoothstep(.13,.54,n.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.84,.93)*(.62+.38*dot(diffuseColor.rgb,vec3(.3,.5,.2))),snow*.48);
        diffuseColor.rgb*=mix(vec3(1.),clamp(stone*4.1+.14,.32,1.95),stoneFade*(.25+.72*crags));
        if(distanceM<120.){
          p*=7.5;
          vec3 grit=texture2D(cliff,p.zy).rgb*w.x+texture2D(cliff,p.xz).rgb*w.y+texture2D(cliff,p.xy).rgb*w.z;
          diffuseColor.rgb*=mix(vec3(1.),clamp(grit*3.7+.23,.45,1.85),.63*(1.-smoothstep(15.,120.,distanceM)));
        }
      }
      // Baked cliff shading predates the excavated shelf and trench.
      vec2 ravine=abs(terrainPoint.xz-vec2(-1381.,2315.));
      float gorge=${shire?"1.":"0."}*(1.-smoothstep(42.,80.,ravine.x))*(1.-smoothstep(94.,128.,ravine.y));
      diffuseColor.rgb+=gorge*(vec3(.065,.058,.049)+diffuseColor.rgb*.38);
      vec2 village=terrainPoint.xz-vec2(${SHIRE_X}.0,${SHIRE_Z}.0);
      float pasture=${shire?"1.":"0."}*(1.-smoothstep(96.,127.,max(abs(village.x),abs(village.y)*1.2)));
      vec2 groundSlope=vec2(0.); float groundRough=.89;
      if(pasture>0.){
        float fleck=meadow(village*3.)+.6*meadow(village*17.);
        ${shire?laneSurface:""}
      }
      float ashPlain=0.;
      ${shire?ironworksSurface:""}
      ${shire?`
        if(valley>0.){
          float leaf=meadow(dell*.09)+.26*meadow(dell*2.);
          vec3 moss=mix(vec3(.085,.12,.043),vec3(.34,.145,.035),smoothstep(-.12,.47,leaf));
          diffuseColor.rgb=mix(diffuseColor.rgb,moss,(1.-smoothstep(75.,200.,length(dell)))*.56*smoothstep(.35,.95,n.z));
          diffuseColor.rgb+=vec3(.047,.04,.03)*valley*(1.-smoothstep(.1,.66,n.z));
        }
        vec2 passDelta=terrainPoint.xz-vec2(${BLACK_GATE_X}.0,${BLACK_GATE_Z}.0);
        vec2 front=vec2(${BLACK_GATE_FRONT.x},${BLACK_GATE_FRONT.z});
        vec2 passPoint=vec2(dot(passDelta,vec2(front.y,-front.x)),dot(passDelta,front));
        // Keep the rear falloff tight. Let the dry apron fan out across
        // the foreground, feathering back into the ungraded marsh flats.
        if(abs(passPoint.x)<420. && passPoint.y> -164. && passPoint.y<570.){
          float fringe=meadow(passPoint*.016)*38.;
          float width=338.+62.*smoothstep(0.,210.,passPoint.y);
          // Only a narrower tongue of dust crosses the distant flats.
          float endZ=400.+150.*(1.-smoothstep(35.,190.,abs(passPoint.x)));
          float fadeStart=202.+.54*(endZ-400.);
          ashPlain=(1.-smoothstep(width-142.,width,abs(passPoint.x)+fringe))
            *smoothstep(-164.,-86.,passPoint.y)
            *(1.-smoothstep(fadeStart,endZ,passPoint.y+fringe));
        }
        if(ashPlain>0.){
          vec2 wind=passPoint+vec2(meadow(passPoint*.12),meadow(passPoint*.087))*2.7;
          float drift=meadow(wind*vec2(.075,.19))+.46*meadow(wind*.36);
          float ash=.5+.43*drift+.31*meadow(wind*.028);
          vec2 gravelUV=terrainPoint.xz*vec2(1.,-1.)/3.4;
          float grit=texture2D(dirtColor,gravelUV).g;
          float rock=dot(diffuseColor.rgb,vec3(.3,.5,.2));
          vec3 dust=mix(vec3(1.,.89,.78),vec3(.97,.98,1.),ash)*(.096+.078*ash+.17*rock);
          // Desaturate first so the thin outer dust fades to grey-brown.
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.94,.87)*rock,smoothstep(0.,.32,ashPlain));
          // Broken contour lines in warped noise. Fade hairline cracks and
          // pebble relief before they become subpixel in the headset.
          if(distanceM<80.){
            float seam=abs(meadow(wind*.34)+.12*meadow(wind*2.7));
            float cracks=(1.-smoothstep(.003,.021,seam))*smoothstep(-.23,.17,drift);
            float chips=smoothstep(.24,.44,meadow(passPoint*3.6)+.25*drift);
            dust*=1.-(1.-smoothstep(12.,80.,distanceM))*(.48*cracks+.39*chips);
            groundSlope+=ashPlain*closeUp*.55*(texture2D(dirtNormal,gravelUV).rg*2.-1.);
          }
          diffuseColor.rgb=mix(diffuseColor.rgb,dust*(.73+2.1*grit),ashPlain);
        }
        if(ashCoverage>0.){
          float grit=.5+.5*grain(terrainPoint.xz*.07)+.35*grain(terrainPoint.xz*.9);
          float crack=1.-smoothstep(.01,.05,abs(grain(terrainPoint.xz*.21)));
          vec3 basalt=mix(vec3(.038,.036,.034),vec3(.12,.10,.085),grit);
          basalt*=1.-.28*crack;
          diffuseColor.rgb=mix(diffuseColor.rgb,basalt,ashCoverage);
        }
        vec2 spur=terrainPoint.xz-vec2(${BARAD_DUR_X}.0,${BARAD_DUR_Z}.0);
        float cinders=1.-smoothstep(140.,360.,length(spur));
        if(cinders>0.){
          float dust=.023+.018*grain(spur*.12)+.014*grain(spur*1.6);
          vec3 ashSoil=vec3(1.,.92,.88)*(dust+.44*dot(diffuseColor.rgb,vec3(.3,.5,.2)));
          diffuseColor.rgb=mix(diffuseColor.rgb,ashSoil,cinders);
        }
      `:""}
      ${shire?portalCuts:""}
      ${shire?osgiliathSurface:""}
      ${shire?valeSurface:""}
      ${shire?forestSurface:""}
      diffuseColor.rgb=diffuseColor.rgb*(1.-painted.a)+painted.rgb;
      if(closeUp>0. || midDetail>0.) detail=(1.-ashPlain)*(closeUp*(pasture>.5 ? meadow(village*6.)+.55*meadow(village*23.) : grain(ground*2.)+.45*grain(ground*13.))+midDetail*(.7*grain(terrainPoint.xz*.55)+.35*grain(terrainPoint.xz*2.4)));
      diffuseColor.rgb*=mix(.38+.36*gorge,1.,texture2D(occlusion,vMapUv).r)*(1.+.24*detail);
    `).replace("#include <opaque_fragment>",`
      // The rebuilt cave roof lies in the lee of the west cliff, beyond
      // the near shadow map when seen across the Coomb.
      float roofShade=gorge*(1.-smoothstep(14.,31.,length(terrainPoint.xz-vec2(-1413.,2411.))));
      // Keep sunlit facets of the grotto backing in the same deep shade as the arch.
      vec3 shade=reflectedLight.indirectDiffuse;
      outgoingLight=mix(outgoingLight,shade/(1.+15.*shade),roofShade);
      ${shire?"outgoingLight+=yardLight+searchHeat*vec3(.22,.054,.006);":""}
      ${shire?"outgoingLight+=diffuseColor.rgb*woodland.x*.19*(1.-night); outgoingLight=mix(outgoingLight,vec3(.097,.116,.092)*(1.-.86*night),forestMist*woodland.x*.83*smoothstep(12.,83.,distanceM));":""}
      ${shire?`
        // Lift the steep valley walls into the skylight beyond the quays.
        float vapour=anduinMist*(1.-.94*vale)*smoothstep(15.,155.,distanceM);
        float ridges=clamp(dot(diffuseColor.rgb,vec3(.9,1.6,.8)),.02,.65);
        outgoingLight=mix(outgoingLight,vec3(.29,.36,.42)*(.64+ridges)*(1.-.95*night),.59*vapour);
        if(shadow>0.){
          vec3 face=transformNormalByInverseViewMatrix(normal,viewMatrix);
          float moon=max(0.,dot(face,vec3(-.62,.54,-.57)));
          float ember=smoothstep(3720.,3860.,terrainPoint.x)*max(0.,face.x+.35*face.y);
          vec3 twilight=diffuseColor.rgb*(vec3(.44,.54,.63)+.57*moon+vec3(.82,.21,.05)*ember);
          outgoingLight=mix(outgoingLight,twilight+.14*outgoingLight,shadow);
        }
      `:""}
      ${shire?"outgoingLight+=vale*night*vec3(.011,.024,.026)*(.5+diffuseColor.g*5.);":""}
      outgoingLight+=strikeLight*${shire?"(1.-.92*shadow)*":""}vec3(1.,.69,.43)*(.13+3.4*diffuseColor.rgb);
      #include <opaque_fragment>
    `).replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      roughnessFactor=groundRough;
    `).replace("#include <normal_fragment_maps>",`
      vec3 relief=mat3(viewMatrix)*vec3(n.x+detail*.09,n.z,-n.y);
      normal=normalize(mix(normal,relief,(.82-.45*closeUp)*(1.-pasture)*(1.-.85*gorge)));
      normal=normalize(normal+mat3(viewMatrix)*vec3(groundSlope.x,0.,-groundSlope.y));
    `);
  };
  return mat;
}

export async function prepareIsland(cliff:T.Texture,groundFlash:T.Uniform<T.Vector3>){
  const textures=new T.TextureLoader();
  const [data,map,normal,ao]=await Promise.all([
    loadIsland(async name=>{
      const primary=await fetch(islandFolder+name);
      const response=primary.ok ? primary : await fetch("/__cursor/assets/worlds/middle-earth/"+name);
      if(!response.ok)throw Error(name);
      return new Uint8Array(await response.arrayBuffer());
    }),
    ...[["albedo_map.webp","albedo_map.png"],["normal_map.webp","normal_map.png"],["ao_map.png"]].map(async names=>{
      let last: unknown;
      for (const name of names) {
        for (const folder of [islandFolder, "/__cursor/assets/worlds/middle-earth/"]) {
          try { return await textures.loadAsync(folder+name); }
          catch (error) { last = error; }
        }
      }
      throw last;
    })
  ] as const);
  const water=buildHydrology(data.water);
  if(data.grid.shire)valeRock.value=cliff;
  const terrain=new IslandTerrain(data.grid,surface(map,normal,ao,data.grid.size,cliff,data.grid.shire,groundFlash));
  installIsland(data);
  return {terrain,water};
}

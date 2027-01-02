import * as T from "three";
import { REAL_LIGHT_BUDGET, stepNightLight, type NightLight } from "../shared/nightLights.ts";

export function nightGlow(sunAltitudeDeg:number){
  return 1-T.MathUtils.smoothstep(sunAltitudeDeg,-4,6);
}

export { REAL_LIGHT_BUDGET };

type Pane={x:number,y:number,z:number,nx:number,nz:number};
type Source={key:string,position:T.Vector3,normal:T.Vector3,flame:boolean,green:boolean,phase:number,score:number};
type Height=(x:number,z:number)=>number;
const capacity=384;

function glowBatch(halo:boolean){
  const geometry=halo?new T.PlaneGeometry():new T.PlaneGeometry(1,1,2,2);
  if(!halo)for(let i=0;i<3;i++)
    geometry.setAttribute("row"+i,new T.InstancedBufferAttribute(new Float32Array(capacity*2*3),3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    polygonOffset:!halo,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    uniforms:{glow:{value:0},time:{value:0}},
    vertexShader:`
      varying vec2 delta;
      varying float power,green;
      uniform float time;
      ${halo?"":"attribute vec3 row0,row1,row2;"}
      void main(){
        delta=uv*2.-1.;
        power=instanceColor.r;
        float phase=instanceColor.g;
        green=step(instanceColor.b,-.5);
        float flicker=1.+abs(instanceColor.b)*(.045*sin(time*5.1+phase)+.025*sin(time*8.7+phase*2.3));
        power*=flicker;
        ${halo?`
          vec4 p=modelViewMatrix*instanceMatrix[3];
          p.xy+=position.xy*instanceMatrix[0].x*flicker;
          p.z+=.12;
        `:`
          vec4 world=instanceMatrix*vec4(position,1.);
          // Each indexed quad grid follows nine terrain heights. Wall patches use zero offsets.
          world.y+=mat3(row0,row1,row2)[gl_VertexID/3][gl_VertexID%3];
          vec4 p=modelViewMatrix*world;
        `}
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 delta;
      varying float power,green;
      uniform float glow;
      void main(){
        float falloff=max(0.,1.-length(delta));
        gl_FragColor=vec4(mix(vec3(1.,.54,.21),vec3(.32,1.,.55),green),glow*power*falloff*falloff*falloff);
      }`
  });
  const mesh=new T.InstancedMesh(geometry,material,halo?capacity:capacity*2);
  // Three declares instanceColor at compile time. Elevated lights can leave
  // the pool batch empty on its first frame, before any setColorAt call.
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(mesh.count*3),3);
  mesh.frustumCulled=false;
  mesh.raycast=()=>{};
  mesh.count=0;
  return mesh;
}

export class ShireLighting {
  readonly group=new T.Group();
  readonly lights=Array.from({length:REAL_LIGHT_BUDGET},()=>new T.PointLight(0xffb46b,0,23,2));
  private slots=this.lights.map(()=>({key:"",intensity:0}));
  private lastTime=0;
  readonly pools=glowBatch(false);
  readonly halos=glowBatch(true);
  private sources:Source[]=[];
  private selected:Source[]=[];
  private visibleSources:Source[]=[];
  private lastEye=new T.Vector3();
  private nextSelection=0;
  private origin=new T.Vector2();
  private dirty=true;

  constructor(){
    this.group.add(...this.lights,this.pools,this.halos);
    this.group.visible=false;
  }

  update(roots:T.Object3D[],eye:T.Vector3,forward:T.Vector3,time:number,glow:number,
    origin:{x:number,z:number},height:Height,terrainDirty=false){
    let count=0;
    this.dirty ||= terrainDirty || origin.x!==this.origin.x || origin.z!==this.origin.y;
    this.origin.set(origin.x,origin.z);
    const add=(matrix:T.Matrix4,local:{x:number;y:number;z:number;nx:number;nz:number;green?:boolean},flame:boolean)=>{
      const source=this.sources[count]??={key:"",position:new T.Vector3(),normal:new T.Vector3(),phase:0,score:0,green:false,flame};
      const {position:p,normal:n}=source;
      const {x,y,z}=p;
      p.set(local.x,local.y,local.z).applyMatrix4(matrix);
      n.set(local.nx,0,local.nz).transformDirection(matrix);
      if(x!==p.x || y!==p.y || z!==p.z || source.flame!==flame || source.green!==!!local.green)this.dirty=true;
      source.flame=flame;
      source.green=!!local.green;
      source.phase=((p.x+origin.x)*2.21+(p.z+origin.z)*3.71+p.y)%6.283;
      source.key=`${Math.round(p.x*4)}:${Math.round(p.y*4)}:${Math.round(p.z*4)}`;
      count++;
    };
    for(const root of roots){
      if(!root.visible)continue;
      root.updateMatrixWorld(true);
      const panes:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]|undefined=root.userData.shirePanes;
      if(panes?.length){
        if(root.matrixAutoUpdate)root.updateMatrix();
        for(const pane of panes){
          const flame=pane.userData.shireEmissive==="lantern";
          if(pane.userData.torch)pane.visible=glow>0;
          pane.material.emissive.set(flame?0xffa95c:0xffb46b);
          pane.material.emissiveIntensity=.05+glow*(flame?3.6:2.35);
          if(!glow)continue;
          for(const local of pane.userData.sources as Pane[])add(root.matrix,local,flame);
        }
      }
      if(!glow)continue;
      root.traverse(object=>{
        const lights=object.userData.nightLights as NightLight[]|undefined;
        if(!lights?.length)return;
        for(const local of lights)add(object.matrixWorld,local,local.flame);
      });
    }
    this.dirty ||= count!==this.sources.length;
    this.sources.length=count;
    this.group.visible=count>0 || this.slots.some(slot=>slot.intensity>0.02);
    if(!count)this.selected=[];
    if(this.dirty || time>=this.nextSelection || eye.distanceToSquared(this.lastEye)>1){
      this.nextSelection=time+.2;
      this.lastEye.copy(eye);
      const v=new T.Vector3();
      for(const source of this.sources){
        v.subVectors(source.position,eye);
        source.score=v.lengthSq()*(v.dot(forward)<0?1.35:1);
      }
      // The last seeded district may be the closest. Cap halo instances
      // after ranking, so distant sources cannot crowd out local fires.
      const ranked=this.sources.slice().sort((a,b)=>a.score-b.score);
      this.selected=ranked.slice(0,this.lights.length);
      if(count>capacity){
        const visible=ranked.slice(0,capacity);
        this.dirty ||= visible.some((source,i)=>this.visibleSources[i]!==source);
        this.visibleSources=visible;
      }else this.visibleSources=this.sources;
    }
    const dt=this.lastTime?Math.min(.05,Math.max(0,time-this.lastTime)):0;
    this.lastTime=time;
    const wanted=new Map(this.selected.map(source=>[source.key,source]));
    for(const slot of this.slots){
      if(slot.key && !wanted.has(slot.key) && slot.intensity<=0.02)slot.key="";
    }
    for(const source of this.selected){
      if(this.slots.some(slot=>slot.key===source.key))continue;
      // A newly reserved slot still has zero intensity until the fade below.
      const free=this.slots.find(slot=>!slot.key);
      if(!free)continue;
      free.key=source.key;
      free.intensity=0;
    }
    const byKey=new Map(this.sources.map(source=>[source.key,source]));
    for(const [i,light] of this.lights.entries()){
      const slot=this.slots[i];
      const s=slot.key?byKey.get(slot.key):undefined;
      const held=Boolean(s && wanted.has(slot.key));
      const f=s?1+.045*Math.sin(time*5.1+s.phase)+.025*Math.sin(time*8.7+s.phase*2.3):1;
      const target=held && s?glow*(s.green?21*f:s.flame?32*f:10):0;
      slot.intensity=stepNightLight(slot.intensity,target,dt||1/60);
      if(!s || slot.intensity<=0.02 && !held){
        light.intensity=0;
        if(!held)slot.key="";
        continue;
      }
      light.color.setHex(s.green?0x78eea4:0xffb46b);
      light.position.copy(s.position).addScaledVector(s.normal,.52);
      light.intensity=slot.intensity;
    }
    for(const batch of [this.halos,this.pools]){
      batch.material.uniforms.glow.value=glow;
      batch.material.uniforms.time.value=time;
    }
    if(this.dirty)this.rebuild(height);
    this.dirty=false;
  }

  private rebuild(height:Height){
    const {pools,halos,origin}=this;
    const matrix=new T.Matrix4(),centre=new T.Vector3(),params=new T.Color();
    pools.count=halos.count=0;
    const rows=[0,1,2].map(i=>pools.geometry.getAttribute("row"+i) as T.InstancedBufferAttribute);
    for(const {position:p,normal:n,flame,green,phase} of this.visibleSources){
      // Pack brightness, phase and signed flame flag (negative for green) into the instance colour attribute.
      params.setRGB(flame?.67:.38,phase,green?-1:+flame);
      centre.copy(p).addScaledVector(n,.14);
      const size=flame?2.8:3.1;
      halos.setMatrixAt(halos.count,matrix.makeScale(size,size,size).setPosition(centre));
      halos.setColorAt(halos.count++,params);

      centre.copy(p).addScaledVector(n,1.18);
      const width=flame?8:5;
      const ground=height(centre.x+origin.x,centre.z+origin.y);
      // A raised or carried lantern should not leave a pool far below it.
      if(p.y-ground>5 || p.y<ground)continue;
      centre.y=ground+.055;
      matrix.makeScale(width,width,1).premultiply(new T.Matrix4().makeRotationX(-Math.PI/2)).setPosition(centre);
      pools.setMatrixAt(pools.count,matrix);
      for(let j=0;j<3;j++)for(let i=0;i<3;i++){
        const y=height(centre.x+origin.x+(i-1)*width/2,centre.z+origin.y+(j-1)*width/2);
        rows[j].setComponent(pools.count,i,y-ground);
      }
      params.r=flame?.34:.21;
      pools.setColorAt(pools.count++,params);
      if(!flame){
        matrix.makeScale(4,3.5,1).premultiply(new T.Matrix4().makeRotationY(Math.atan2(n.x,n.z)));
        pools.setMatrixAt(pools.count,matrix.setPosition(centre.copy(p).addScaledVector(n,.035)));
        for(const row of rows)row.setXYZ(pools.count,0,0,0);
        params.r=.19;
        pools.setColorAt(pools.count++,params);
      }
    }
    for(const row of rows)row.needsUpdate=true;
    for(const batch of [halos,pools]){
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    }
  }
}

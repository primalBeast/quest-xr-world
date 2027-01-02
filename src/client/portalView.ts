import * as T from "three";
import type { Vec3, WorldState } from "../shared/schema.ts";
import { chunkKey, worldToChunk } from "../shared/terrain.ts";
import { portalId } from "../shared/portal.ts";
import { buildChunkGeometry } from "./terrainMesh.ts";
import { syncArcade } from "./mall.ts";
import { animateFigure } from "./festiveFigures.ts";
import { animateComposite } from "./composite.ts";
import { modelTicks } from "./catalogModels.ts";
import type { buildDoor } from "./portal.ts";

type Door=ReturnType<typeof buildDoor>;

// The opening is the camera's near plane. Moving sideways reveals the far
// side of the aisle while points on the threshold remain fixed to the arch.
export function framePortal(camera:T.PerspectiveCamera,spawn:Vec3,eye:T.Vector3) {
  const dx=T.MathUtils.clamp(eye.z>0 ? -eye.x : eye.x,-2,2);
  const height=T.MathUtils.clamp(eye.y,.5,3.3);
  const depth=T.MathUtils.clamp(Math.abs(eye.z),1.15,2.65);
  camera.position.set(spawn.x+dx,spawn.y+height,spawn.z-depth);
  camera.rotation.y=Math.PI;
  camera.near=depth;
  camera.projectionMatrix.makePerspective(dx-1.13,dx+1.13,3.63-height,-.25-height,depth,camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

export function renderWindow(renderer:T.WebGLRenderer,target:T.WebGLRenderTarget,scene:T.Scene,camera:T.Camera) {
  const previous=renderer.getRenderTarget(), enabled=renderer.xr.enabled;
  try {
    renderer.xr.enabled=false;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
  } finally {
    renderer.setRenderTarget(previous);
    renderer.xr.enabled=enabled;
  }
}

interface Assets {
  sky:T.Mesh;
  keyLight:T.DirectionalLight;
  fillLight:T.DirectionalLight;
  hemi:T.HemisphereLight;
  terrain:T.Material;
  water:T.Material;
  model:(world:WorldState,object:WorldState["objects"][number])=>T.Object3D|null;
  trees:(world:WorldState,group:T.Group,center:Vec3,origin:Vec3,
    deltas:Map<string,WorldState["terrainChunks"][number]>,gate?:Vec3)=>void;
}

export class PortalView {
  private scene=new T.Scene();
  private camera=new T.PerspectiveCamera(60,1,.1,1000);
  private buffer=new T.WebGLRenderTarget(320,544);
  private spawn:Vec3;
  private props=new T.Group();
  private grove=new T.Group();
  private ground=new T.Group();
  private mall=new T.Group();
  private sky:T.Mesh;
  private light=new T.DirectionalLight();
  private fill=new T.DirectionalLight();
  private ambient=new T.HemisphereLight();
  private last=-Infinity;

  constructor(private door:Door,state:WorldState,private assets:Assets) {
    this.spawn=state.landmarks.find(m=>m.id==="spawn")!.position;
    this.sky=assets.sky.clone();
    this.scene.add(this.sky,this.light,this.fill,this.ambient,this.ground,this.mall,this.props,this.grove);
    const {x,z}=this.spawn;
    if (door.target==="object-mall") {
      syncArcade(state,this.mall,36);
      this.mall.position.y=5;
    } else {
      const deltas=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
      const {chunkX,chunkZ}=worldToChunk(x,z);
      for (let i=-2;i<=2;i++) for (let j=0;j<=3;j++) {
        const geometry=buildChunkGeometry(chunkX+i,chunkZ+j,state.biomeRules,deltas,12,0,0);
        this.ground.add(new T.Mesh(geometry,assets.terrain));
      }
      const ocean=new T.Mesh(new T.PlaneGeometry(600,600,48,48),assets.water);
      ocean.rotation.x=-Math.PI/2;
      ocean.position.set(x,state.biomeRules.waterLevel,z);
      this.ground.add(ocean);
      assets.trees(state,this.grove,this.spawn,{x:0,y:0,z:0},deltas,state.landmarks.find(m=>m.id===portalId)?.position);
    }
    for (const object of state.objects) {
      const p=object.position;
      if (object.props?.destroyed || p.z<z-2 || p.z>z+(door.target==="object-mall"?24:38) || Math.abs(p.x-x)>23) continue;
      const mesh=assets.model(state,object);
      if (mesh) this.props.add(mesh);
    }
  }

  draw(renderer:T.WebGLRenderer,eye:T.Vector3,time:number,world:T.Scene) {
    const mallPreview=this.door.target==="object-mall";
    if (time>=this.last && time-this.last<(renderer.xr.isPresenting ? 1/18 : 1/30)) return;
    const dt=T.MathUtils.clamp(time-this.last,0,.1);
    this.last=time;
    framePortal(this.camera,this.spawn,eye);
    this.sky.position.copy(this.camera.position);
    this.scene.fog=world.fog;
    this.scene.environment=world.environment;
    this.scene.environmentIntensity=world.environmentIntensity;
    const {keyLight,fillLight,hemi}=this.assets;
    this.ambient.copy(hemi,false);
    this.light.position.subVectors(keyLight.position,keyLight.target.position);
    this.light.color.copy(keyLight.color);
    this.light.intensity=keyLight.intensity;
    this.fill.position.subVectors(fillLight.position,fillLight.target.position);
    this.fill.color.copy(fillLight.color);
    this.fill.intensity=fillLight.intensity;
    if (!mallPreview || !renderer.xr.isPresenting) {
      for (const child of this.props.children) {
        modelTicks.get(child)?.(dt,time,this.camera.position.x,this.camera.position.z);
        if (child.userData.composite) animateComposite(child,time);
        if (child.userData.festive) animateFigure(child,time,this.camera.position.distanceTo(child.position));
        if (child.name==="rowboat") child.position.y=.15+Math.sin(time*2)*.06;
      }
    }
    renderWindow(renderer,this.buffer,this.scene,this.camera);
    this.door.view.value=this.buffer.texture;
    this.door.ready.value=1;
  }

  dispose() {
    this.door.ready.value=0;
    this.door.view.value=null;
    this.buffer.dispose();
    this.ground.traverse(o=>{if (o instanceof T.Mesh) o.geometry.dispose();});
    this.grove.traverse(o=>{if (o instanceof T.InstancedMesh) o.dispose();});
    this.mall.traverse(o=>{
      if (!(o instanceof T.Mesh)) return;
      if (o instanceof T.InstancedMesh) o.dispose();
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    });
    // Shared surface maps and cached tree prototypes belong to the main scene.
    this.props.traverse(o=>{
      if (!(o instanceof T.Mesh)) return;
      if (o instanceof T.InstancedMesh) o.dispose();
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    });
  }
}

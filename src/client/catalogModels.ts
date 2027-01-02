import { morgulSite } from "../shared/minasMorgul.ts";
import { morgulModel } from "./minasMorgulModels.ts";
import { osgiliathModel } from "./osgiliathModels.ts";
import { osgiliathSite } from "../shared/osgiliath.ts";
import { cirithUngolModel } from "./cirithUngolModels.ts";
import { cirithUngolSite } from "../shared/cirithUngol.ts";
import { fangornSite } from "../shared/fangorn.ts";
import { fangornModel } from "./fangornModels.ts";
import { weathertopSite } from "../shared/weathertop.ts";
import { weathertopModel } from "./weathertopModels.ts";
import { breeSite } from "../shared/bree.ts";
import { breeModel } from "./breeModels.ts";
import { ereborSite } from "../shared/erebor.ts";
import { ereborModel } from "./ereborModels.ts";
import { smaugModel } from "./smaugModel.ts";
import { minasTirithSite } from "../shared/minasTirith.ts";
import { minasTirithModel } from "./minasTirithModels.ts";
import { rivendellSite } from "../shared/rivendell.ts";
import { rivendellModel } from "./rivendellModels.ts";
import { blackGateSite } from "../shared/blackGate.ts";
import { blackGateModel } from "./blackGateModels.ts";
import { baradDurSite } from "../shared/baradDur.ts";
import { baradDurModel } from "./baradDurModels.ts";
import { isengardSite } from "../shared/isengard.ts";
import { isengardModel } from "./isengardModels.ts";
import { helmsSite } from "../shared/helmsDeep.ts";
import { helmsDeepModel } from "./helmsDeepModels.ts";
import { shireModel } from "./shireModels.ts";
import { isShireBuilding } from "../shared/shire.ts";
import { santaFigure } from "./santa.ts";
import { laneModel } from "./hollyLane.ts";
import * as T from "three";
import { devices } from "../shared/catalog.ts";
import { chalet } from "./chalets.ts";
import { villageLamp } from "./christmas.ts";
import { festiveFir } from "./christmasTree.ts";
import { firePit } from "./hearth.ts";
import { marketStall } from "./market.ts";
import { animateShopkeeper, staffMarket } from "./shopkeepers.ts";
import { TorchModel } from "./torch.ts";
import { WeaponModel } from "./weaponModels.ts";

type Tick = (dt:number, seconds:number, x:number, z:number)=>void;
export const modelTicks = new WeakMap<T.Object3D,Tick>();

// The last catalog slot is shared. Placement supplies the object ID after
// construction, and can restore broken posts before the first LOD tick.
function fixedLandmark(id:string){
  const root=new T.Group();
  let tick:Tick|undefined,mask=0;
  root.userData.syncPosts=(value:number)=>{mask=value;};
  return {root,tick:(...args:Parameters<Tick>)=>{
    if(!tick){
      const site=osgiliathSite(id,root.userData.objectId);
      const morgul=morgulSite(id,root.userData.objectId);
      tick=morgul ? morgulModel(morgul,root) : site ? osgiliathModel(site,root) : cirithUngolModel(id,root).tick;
      root.userData.syncPosts(mask);
    }
    tick(...args);
  }};
}

export function catalogModel(id:string) {
  const fortress=cirithUngolSite(id) || osgiliathSite(id) || morgulSite(id) ? fixedLandmark : fangornSite(id) ? fangornModel : weathertopSite(id) ? weathertopModel : breeSite(id) ? breeModel : id==="erebor-smaug" ? smaugModel : ereborSite(id) ? ereborModel : minasTirithSite(id) ? minasTirithModel : rivendellSite(id) ? rivendellModel : blackGateSite(id) ? blackGateModel : baradDurSite(id) ? baradDurModel : isengardSite(id) ? isengardModel : helmsSite(id) ? helmsDeepModel : undefined;
  if(fortress){
    const {root,tick}=fortress(id);
    modelTicks.set(root,tick);
    return root;
  }
  if(isShireBuilding(id)){
    const {root,tick}=shireModel(id);
    modelTicks.set(root,tick);
    return root;
  }
  if (id==="santa_claus") return santaFigure();
  if (id.startsWith("cafe-")) return laneModel(id);
  if (id==="festival-fir") return festiveFir();
  if (id==="village-lamp") return villageLamp();
  if (id==="campfire") {
    const pit = firePit(0,0,0,0,()=>0,true);
    pit.light.visible = false;
    pit.group.userData.hearth = true;
    modelTicks.set(pit.group,(_,t)=>{
      pit.flame.material.uniforms.seconds.value=t;
      pit.spill.material.opacity=.38+.05*Math.sin(t*11);
    });
    return pit.group;
  }
  if (/^lodge-[0-4]$/.test(id)) return chalet(Number(id.at(-1)));
  if (/^(booth|worker)-[0-3]$/.test(id)) {
    const i=Number(id.at(-1));
    const root=id.startsWith("worker") ? new T.Group() : marketStall(i);
    if (id.startsWith("worker")) {
      staffMarket(root,i);
      root.children[0].position.y=-.32;
      const bench=new T.Mesh(new T.BoxGeometry(.78,.61,.34),
        new T.MeshStandardMaterial({color:0x875031,roughness:.75}));
      bench.position.set(0,.305,.64);
      root.add(bench);
    }
    modelTicks.set(root,(_,t,x,z)=>animateShopkeeper(root,t,x,z));
    return root;
  }
  if (/^display-[0-4]$/.test(id)) {
    const name=devices[Number(id.at(-1))];
    const root=new T.Group();
    const model=name==="Torch" ? new TorchModel() : new WeaponModel(name);
    if (model instanceof TorchModel) model.light.visible=false;
    model.rotation.y=Math.PI/2;
    model.position.y=1.12;
    const stand=new T.Mesh(new T.CylinderGeometry(.36,.45,.8,24),
      new T.MeshStandardMaterial({color:0x243543,metalness:.55,roughness:.32}));
    stand.position.y=.4;
    const rim=new T.Mesh(new T.TorusGeometry(.36,.012,6,40),new T.MeshBasicMaterial({color:0xffce84}));
    rim.rotation.x=Math.PI/2;
    rim.position.y=.8;
    root.add(stand,rim,model);
    modelTicks.set(root,(dt,t)=>model.animate(dt,t*1000,false));
    return root;
  }
  return null;
}

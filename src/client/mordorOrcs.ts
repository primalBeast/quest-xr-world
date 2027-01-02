import * as T from "three";
import { isFieldOrcWalkable, orcProfile } from "../shared/fieldOrcs.ts";
import { isOrcWalkable, MORDOR_ORCS, ORC_TEMPLATE_ID, type OrcProfile } from "../shared/mordorOrcs.ts";
import { applyPhysicalForce, type ForceInput } from "../shared/physics.ts";
import type { Vec3, WorldObject } from "../shared/schema.ts";
import { BLAST_RADIUS } from "../shared/structure.ts";
import { MORDOR_ORC_BUDGET } from "../shared/xrPerf.ts";
import { OrcAnimator, type OrcClip } from "./mordorOrcAnim.ts";
import { createOrcRig, type OrcVisual } from "./mordorOrcModels.ts";

type Point={x:number,z:number};
type Height=(x:number,z:number)=>number;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=(x:number,z:number)=>({x,z});
const turns=[0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6];
const straight=[0];
const lean=(grade:number)=>Number.isFinite(grade)?T.MathUtils.clamp(.2*grade,-.12,.12):0;
// Out-and-back trails surveyed on the height grid. The two southern patrols
// approach opposite sides of a steep saddle. Never shortcut across the ridge.
const trails=[
  [point(4596,4094),point(4541,4094)],
  [point(5370,3474),point(5534,3638),point(5566,3674),point(5586,3690)],
  [point(5670,3822),point(5568,3734)]
];
const dayPosts=[point(4596,4094),point(5160,3294),point(5780,3980)];

function stands(profile:OrcProfile,x:number,z:number,height:Height){
  return profile.stationed?isFieldOrcWalkable(profile,x,z,height):isOrcWalkable(x,z,height);
}

function clear(profile:OrcProfile,a:Point,b:Point,height:Height){
  const steps=Math.max(1,Math.ceil(distance(a,b)/.15));
  for(let i=1;i<=steps;i++){
    if(!stands(profile,a.x+(b.x-a.x)*i/steps,a.z+(b.z-a.z)*i/steps,height))return false;
  }
  return true;
}

class Orc {
  readonly root=new T.Group();
  readonly groundNormal=new T.Vector3();
  rig?:OrcVisual;
  animator?:OrcAnimator;
  pos:Point;
  yaw=0;
  active=false;
  held=false;
  clip:OrcClip="idle";
  speed=0;
  range=Infinity;
  stumble=0;
  kick=point(0,0);
  private side=0;
  private patrol:Point[]=[];
  private wait:number;
  private wasNight=false;
  private haulOut=true;
  partner?:Orc;
  quarrel=0;
  cooldown:number;

  constructor(public object:WorldObject,readonly profile:OrcProfile){
    this.root.userData.objectId=object.id;
    this.root.visible=false;
    this.root.raycast=()=>this.root.visible;
    this.pos=point(object.position.x,object.position.z);
    this.wait=profile.role==="patrol"?0:3*(profile.seed%4)+4;
    this.cooldown=profile.role==="brawler"?3:18+profile.seed;
  }
  dispose(){
    this.endPair();
    this.animator?.dispose();
    this.rig?.dispose();
    this.root.removeFromParent();
  }
  endPair(){
    if(this.partner){
      this.partner.partner=undefined;
      this.partner.cooldown=this.cooldown=38+this.profile.seed;
      this.partner=undefined;
    }
  }
  impulse(v:Vec3){
    this.endPair();
    const length=Math.hypot(v.x,v.z);
    const speed=Math.min(2.7,.7+length);
    this.kick=length?point(v.x*speed/length,v.z*speed/length):point(-Math.sin(this.yaw),-Math.cos(this.yaw));
    this.stumble=3;
  }
  face(dx:number,dz:number,dt:number){
    const angle=Math.atan2(dx,dz)-this.yaw;
    this.yaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-7*dt));
  }

  // Keep one passing side while skirting an obstruction to avoid oscillating
  // between equally attractive detours. Check the actual segment on every step.
  move(dx:number,dz:number,speed:number,dt:number,height:Height,others:Orc[],steer=true){
    const heading=Math.atan2(dx,dz);
    const step=Math.min(speed*dt,Math.hypot(dx,dz));
    if(!step)return;
    const side=this.side || (this.profile.seed%2?1:-1);
    for(const turn of steer?turns:straight){
      if(this.side && turn<0)continue;
      const angle=heading+side*turn*Math.PI/8;
      const vx=Math.sin(angle),vz=Math.cos(angle);
      const next=point(this.pos.x+vx*step,this.pos.z+vz*step);
      if(others.some(o=>o!==this && o.active && distance(next,o.pos)<.95 &&
        distance(next,o.pos)<=distance(this.pos,o.pos)))continue;
      if(!clear(this.profile,this.pos,next,height))continue;
      if(steer){
        // Stay on the contour until a forward step has room to continue.
        if(this.side && turn===0 && !stands(this.profile,next.x+vx*.6,next.z+vz*.6,height))continue;
        this.side=turn?Math.sign(turn)*side:0;
        this.face(vx,vz,dt);
      }
      this.pos=next;
      this.speed=step/dt;
      return;
    }
    this.side=0;
  }

  duty(night:boolean,dt:number,height:Height):Point|undefined{
    const {kind,role,band,camp,seed}=this.profile;
    const home=this.object.position;
    if(this.profile.stationed){
      if(distance(this.pos,home)>.35){
        this.clip="walk";
        return home;
      }
      this.clip=role==="guard"?"guard":role==="smith"?"forge":"idle";
      return;
    }
    if(night && !this.wasNight)this.wait=Math.min(this.wait,3*(seed%4)+4);
    this.wasNight=night;
    if(this.patrol.length){
      if(distance(this.pos,this.patrol[0])<1.25){
        this.patrol.shift();
        this.side=0;
        if(!this.patrol.length)this.wait=night?12+seed:45+seed*3;
      }
      if(this.patrol.length){
        this.clip=night?"march":"walk";
        return this.patrol[0];
      }
    }
    this.wait-=dt;
    if(this.wait<=0 && (night || role==="patrol" || kind==="uruk")){
      const route=night?[...trails[band]]:[dayPosts[band]];
      // The saddle may be graded by the player. Link the camps only when
      // the crossing is safe, otherwise turn back at the last outpost.
      if(night && band>0){
        const other=3-band,reverse=[...trails[other]].reverse();
        if(clear(this.profile,route[route.length-1],reverse[0],height))
          route.push(...reverse,MORDOR_ORCS[other*4].camp);
      }
      this.patrol=[camp,...route,...route.slice(0,-1).reverse(),camp,home];
      this.clip=night?"march":"walk";
      return camp;
    }
    if(role==="hauler"){
      this.clip="haul";
      const target=this.haulOut?point(camp.x-3,camp.z+3):home;
      if(distance(this.pos,target)<.6)this.haulOut=!this.haulOut;
      return target;
    }
    if(distance(this.pos,home)>.35){
      this.clip="walk";
      return home;
    }
    this.clip=role==="smith"?"forge":role==="sharpener"?"sharpen":role==="guard"?"guard":"idle";
  }

  tick(dt:number,night:boolean,eye:Point,height:Height,others:Orc[]){
    this.speed=0;
    this.cooldown-=dt;
    const dx=eye.x-this.pos.x,dz=eye.z-this.pos.z;
    if(this.stumble>0){
      this.stumble=Math.max(0,this.stumble-dt);
      this.clip="stumble";
      const speed=Math.hypot(this.kick.x,this.kick.z)*Math.exp(-4*(3-this.stumble));
      if(speed>.01)this.move(this.kick.x,this.kick.z,speed,dt,height,others,false);
      return;
    }
    const close=others.find(o=>o!==this && o.active && distance(this.pos,o.pos)<.9);
    if(close){
      const x=this.pos.x-close.pos.x,z=this.pos.z-close.pos.z;
      this.move(x || (z?0:this.profile.seed<close.profile.seed?-1:1),z,1.1,dt,height,others);
      this.clip="walk";
      return;
    }
    if(this.range<12){
      this.endPair();
      this.clip=this.range<7?"snarl":"look";
      if(this.range<4)this.move(-dx,-dz,1.35,dt,height,others,false);
      this.face(dx,dz,dt);
      return;
    }
    if(!this.partner && this.cooldown<=0){
      const mate=others.find(o=>o!==this && o.active && !o.held && !o.stumble && !o.partner &&
        o.range>=12 && o.cooldown<=0 && o.profile.band===this.profile.band && distance(o.pos,this.pos)<5 &&
        clear(this.profile,this.pos,o.pos,height));
      if(mate){
        this.partner=mate;mate.partner=this;
        this.quarrel=mate.quarrel=0;
      }
    }
    if(this.partner){
      const mate=this.partner;
      const x=mate.pos.x-this.pos.x,z=mate.pos.z-this.pos.z;
      this.face(x,z,dt);
      if(distance(this.pos,mate.pos)>1.15){
        this.clip="walk";
        this.move(x,z,1,dt,height,others,false);
        if(!this.speed)this.endPair();
      }else{
        if(this.profile.seed<mate.profile.seed)mate.quarrel=this.quarrel+=dt;
        this.clip=this.quarrel<2?"squabble":"shove";
        if(this.quarrel>=3.5)this.endPair();
      }
      return;
    }
    const target=this.duty(night,dt,height);
    if(target){
      // Let stragglers catch up on the same out-and-back route. Ignore
      // residents on other duties, held by the player or outside simulation.
      if(night && this.clip==="march" && others.some(o=>
        o!==this && o.profile.band===this.profile.band && o.active && !o.held &&
        o.patrol[0]===target && o.patrol.length===this.patrol.length &&
        distance(o.pos,this.pos)>22 && distance(o.pos,target)>distance(this.pos,target))){
        this.clip="idle";
        return;
      }
      this.move(target.x-this.pos.x,target.z-this.pos.z,this.clip==="haul"?.85:night?1.65:1.2,dt,height,others);
      if(!this.speed)this.clip="idle";
    }
  }

  render(dt:number,head:T.Vector3,tier:0|1|2,height:Height){
    if(!this.rig){
      this.rig=createOrcRig(this.profile);
      this.root.add(this.rig.root);
      this.animator=new OrcAnimator(this.rig,this.profile);
      for(const mesh of [this.rig.lod0,this.rig.lod1,this.rig.lod2]){
        const raycast=mesh.raycast.bind(mesh);
        mesh.raycast=(ray,hits)=>{if(mesh.visible)raycast(ray,hits);};
      }
    }
    this.rig.setLod(tier);
    this.rig.updateNameplate(this.range);
    this.animator!.update(dt,{clip:this.clip,speed:this.speed,lodTier:tier,groundNormal:this.groundNormal,
      groundOffset:tier===0 && !this.held ? p=>{
        p.applyQuaternion(this.root.quaternion);
        const delta=height(this.pos.x+p.x,this.pos.z+p.z)-this.root.position.y-p.y;
        return Number.isFinite(delta)?delta:0;
      }:undefined,
      lookAt:this.range<12 && !this.stumble?head:undefined,
      stumbleProgress:1-this.stumble/3,shoveProgress:(this.quarrel-2)/1.5,
      shoveRole:this.partner && this.profile.seed<this.partner.profile.seed?"push":"recoil"});
  }
}

export class MordorOrcs {
  readonly group=new T.Group();
  private roster=new Map<string,Orc>();
  private list:Orc[]=[];
  private world?:string;
  private frusta=[new T.Frustum(),new T.Frustum()];
  private matrix=new T.Matrix4();
  private inverse=new T.Quaternion();
  private bounds=new T.Sphere(new T.Vector3(),2.7);

  sync(objects:WorldObject[],world?:string){
    const live=new Set<string>();
    for(const o of objects){
      if(o.templateId!==ORC_TEMPLATE_ID || o.props.destroyed)continue;
      const profile=orcProfile(Number(o.props.orcIndex));
      if(!profile)continue;
      live.add(o.id);
      const old=this.roster.get(o.id);
      if(old && world===this.world && profile===old.profile && !distance(old.object.position,o.position)){
        old.object=o;
        continue;
      }
      old?.dispose();
      const orc=new Orc(o,profile);
      this.roster.set(o.id,orc);
      this.group.add(orc.root);
    }
    for(const [id,o] of this.roster)if(!live.has(id)){
      o.dispose();
      this.roster.delete(id);
    }
    this.list=[...this.roster.values()];
    this.world=world;
  }

  root(id:string){return this.roster.get(id)?.root;}
  applyImpulse(id:string,v:Vec3){this.roster.get(id)?.impulse(v);}
  hit(id:string,input:ForceInput){
    const o=this.roster.get(id);
    if(!o)return;
    const result=applyPhysicalForce({...o.object,props:{...o.object.props}},input);
    if(input.force>0)o.impulse(result.impulse);
    return result;
  }
  explode(point:Vec3,direct:string|null,origin:Point){
    for(const o of this.list){
      if(!o.active)continue;
      const p=o.root.position;
      const direction={x:p.x+origin.x-point.x,y:p.y+.8-point.y,z:p.z+origin.z-point.z};
      const d=o.object.id===direct?0:Math.hypot(direction.x,direction.y,direction.z);
      if(d<BLAST_RADIUS)this.hit(o.object.id,{kind:"blast",force:82*(1-d/BLAST_RADIUS),direction});
    }
  }

  update(dt:number,sunAltitude:number,head:T.Vector3,height:Height,camera:T.Camera,
    origin:Point,held:(id:string)=>boolean=()=>false,xrRig?:T.Object3D){
    if(!this.list.length)return;
    dt=T.MathUtils.clamp(dt,.0001,.1);
    const eye=point(head.x+origin.x,head.z+origin.z);
    let nearby=false;
    for(const o of this.list){
      const d=distance(o.pos,eye);
      const dy=d<=160?head.y-height(o.pos.x,o.pos.z):Infinity;
      o.root.visible=false;
      o.active=o.held || Math.hypot(d,dy)<=160;
      if(!o.active){o.endPair();continue;}
      o.range=Math.hypot(d,dy-o.profile.appearance.height*.85);
      nearby=true;
    }
    if(!nearby)return;
    let views=0;
    if(camera instanceof T.ArrayCamera && xrRig){
      xrRig.updateWorldMatrix(true,false);
      for(const c of camera.cameras.slice(0,2)){
        this.matrix.multiplyMatrices(xrRig.matrixWorld,c.matrix).invert().premultiply(c.projectionMatrix);
        this.frusta[views++].setFromProjectionMatrix(this.matrix);
      }
    }else{
      camera.updateWorldMatrix(true,false);
      this.frusta[views++].setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    const visible:Orc[]=[];
    for(const o of this.list){
      if(!o.active)continue;
      const root=o.root,grabbed=held(o.object.id);
      if(grabbed || o.held){
        const grip=point(root.position.x+origin.x,root.position.z+origin.z);
        if(distance(o.pos,grip)<8 && clear(o.profile,o.pos,grip,height) &&
          !this.list.some(other=>other!==o && distance(other.pos,grip)<.95))o.pos=grip;
        if(grabbed!==o.held)o.impulse({x:o.pos.x-eye.x,y:.2,z:o.pos.z-eye.z});
        o.held=grabbed;
      }
      if(!stands(o.profile,o.pos.x,o.pos.z,height)){o.endPair();continue;}
      if(grabbed){
        o.clip="stumble";
        o.stumble=Math.max(1.6,o.stumble-dt);
      }else{
        if(!o.stumble && o.range<1.8 && distance(eye,o.pos)<.5)
          this.hit(o.object.id,{kind:"impact",force:34,direction:{x:o.pos.x-eye.x,y:.2,z:o.pos.z-eye.z}});
        o.tick(dt,sunAltitude<0,eye,height,this.list);
      }
      const {x,z}=o.pos,y=height(x,z);
      root.position.set(x-origin.x,grabbed?Math.max(root.position.y,y):y,z-origin.z);
      this.bounds.center.copy(root.position).y+=.85;
      o.range=this.bounds.center.distanceTo(head);
      if(o.range>=140 || (views && !this.frusta[0].intersectsSphere(this.bounds) &&
        (views<2 || !this.frusta[1].intersectsSphere(this.bounds))))continue;
      if(!grabbed){
        const slopeX=height(x+.5,z)-height(x-.5,z);
        const slopeZ=height(x,z+.5)-height(x,z-.5);
        root.rotation.set(-lean(slopeZ),o.yaw,lean(slopeX),"ZXY");
        // Express the remaining incline in rig space after the gentle body lean.
        o.groundNormal.set(0,1,0);
        if(Number.isFinite(slopeX) && Number.isFinite(slopeZ))
          o.groundNormal.set(-slopeX,1,-slopeZ).normalize().applyQuaternion(this.inverse.copy(root.quaternion).invert());
      }
      root.visible=true;
      visible.push(o);
    }
    // Draw the nearest bodies only. Posted orcs elsewhere stay out of this eye.
    const drawn=visible.sort((a,b)=>a.range-b.range).slice(0,12);
    for(const o of visible)if(!drawn.includes(o))o.root.visible=false;
    // Reserve medium skins for everyone, plus the five work props and labels.
    // Spend the remainder nearest first, even if all three bands converge.
    let spare=MORDOR_ORC_BUDGET.triangles-drawn.length*1200-5*300-2*drawn.length;
    for(const o of drawn){
      const tier=o.range<18 && spare>=3800?0:o.range<50?1:2;
      if(!tier)spare-=3800;
      o.render(dt,head,tier,height);
    }
  }
}

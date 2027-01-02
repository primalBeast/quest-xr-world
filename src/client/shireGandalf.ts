import { CHARACTER_LOD } from "../shared/lod.ts";
import * as T from "three";
import { bag, bridge, deckHeight, inn, scenerySites, SHIRE_X, SHIRE_Z, STREAM_Z } from "../shared/shire.ts";
import { GANDALF_TEMPLATE_ID, gandalfPlaces as places, gandalfWalkableSegment, isGandalfWalkable } from "../shared/shireGandalf.ts";
import { onDeck, type Height, type Point } from "../shared/shireFooting.ts";
import { applyPhysicalForce, type ForceInput } from "../shared/physics.ts";
import { BLAST_RADIUS } from "../shared/structure.ts";
import type { Vec3, WorldObject } from "../shared/schema.ts";
import { Lanes, shirePhase, type ShireHobbits } from "./shireHobbits.ts";
import { clearWalk } from "../shared/shireAvoid.ts";
import type { Obstacle } from "../shared/alienAvoidance.ts";
const NO_OBSTACLES:Obstacle[]=[];
import { createGandalfRig, type GandalfVisual } from "./shireGandalfModels.ts";
import { GandalfAnimator, type GandalfClip } from "./shireGandalfAnim.ts";

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const bench=scenerySites.find(s=>s.kind==="bench" && distance(s,places.greenDragon)<5)!;
// Leave the middle of the bench to the regular pipe smoker.
const seat={x:bench.x+.64*Math.cos(bench.yaw),z:bench.z-.64*Math.sin(bench.yaw)};
const door={x:bag.x,z:bag.z-1.6};
const tour=[places.millpondBank,places.bridge,places.greenDragon,places.partyTree,places.bagEnd];
const rests:GandalfClip[]=["sparkle","smoke","look"];
type Phase=ReturnType<typeof shirePhase>;

class Wizard {
  readonly root=new T.Group();
  rig?:GandalfVisual;
  animator?:GandalfAnimator;
  pos:Point;
  feet:Point;
  offset=new T.Vector2();
  velocity=new T.Vector2();
  path:Point[]=[];
  phase?:Phase;
  trip=0;
  pause=0;
  yaw=Math.PI;
  seated=false;
  think=0;
  held=false;
  stumble=0;
  cooldown=0;
  greeting=0;
  nextGreeting=0;
  close=false;
  chat=0;
  nextChat=0;
  partner?:T.Group;
  side=0;
  clip:GandalfClip="idle";
  gaze=new T.Vector3();

  constructor(public object:WorldObject){
    this.pos=this.feet={x:object.position.x-SHIRE_X,z:object.position.z-SHIRE_Z};
    this.root.userData.objectId=object.id;
    this.root.visible=false;
    this.root.raycast=()=>this.root.visible;
  }
  dispose(){
    this.animator?.dispose();
    this.rig?.dispose();
    this.root.removeFromParent();
  }
  impulse(v:Vec3){
    this.stumble=1.8;
    this.cooldown=5;
    this.greeting=this.chat=0;
    this.seated=false;
    this.velocity.set(v.x,v.z).multiplyScalar(1.6).clampLength(0,2);
  }
  plan(phase:Phase,lanes:Lanes,benchPresent:boolean){
    this.phase=phase;
    this.pause=this.chat=0;
    this.seated=false;
    const destination=phase==="night"?door:phase==="dusk"?(benchPresent?seat:places.greenDragon):
      tour[this.trip%tour.length];
    // The graph ends at lane knots. Check the final approach to the bank,
    // bench or door independently, just like the edges in the graph.
    this.path=lanes.route(this.pos,destination);
    const last=this.path[0];
    if(last && gandalfWalkableSegment(last,destination,lanes.height,lanes.span))
      this.path.unshift(destination);
  }
  turn(yaw:number,dt:number){
    this.yaw+=Math.atan2(Math.sin(yaw-this.yaw),Math.cos(yaw-this.yaw))*(1-Math.exp(-6*dt));
  }
  tick(dt:number,phase:Phase,eye:Point,head:T.Vector3,lanes:Lanes,benchPresent:boolean,hobbits?:ShireHobbits){
    if(phase!==this.phase)this.plan(phase,lanes,benchPresent);
    this.cooldown-=dt;
    this.nextChat-=dt;
    const dx=eye.x-this.pos.x,dz=eye.z-this.pos.z,d=Math.hypot(dx,dz);
    const near=d<5 && Math.abs(head.y-this.root.position.y)<3;
    this.nextGreeting-=dt;
    if(near && !this.close && !this.stumble && this.nextGreeting<=0){
      this.greeting=2.3;
      this.nextGreeting=45;
    }
    this.close=near;
    if(this.held || this.stumble>0){
      this.clip="stumble";
      if(!this.held){
        this.stumble=Math.max(0,this.stumble-dt);
        this.offset.addScaledVector(this.velocity,dt).clampLength(0,1);
        this.velocity.multiplyScalar(Math.exp(-4*dt));
      }
      return 0;
    }
    while(this.path.length && distance(this.pos,this.path.at(-1)!)<1e-6)this.path.pop();
    const next=this.path.at(-1);
    const heading=next?Math.atan2(next.x-this.pos.x,next.z-this.pos.z):this.yaw;
    const sin=Math.sin(heading),cos=Math.cos(heading);
    if(next && d<2.2){
      this.side ||= dx*cos-dz*sin>0?-1:1;
    }else this.side=0;
    const avoid=this.side*(1-T.MathUtils.smoothstep(d,.65,2.2));
    this.offset.set(T.MathUtils.damp(this.offset.x,avoid*cos,6,dt),
      T.MathUtils.damp(this.offset.y,-avoid*sin,6,dt));
    if(this.greeting>0){
      this.greeting-=dt;
      if(!this.seated)this.turn(Math.atan2(dx,dz),dt);
      this.clip=this.seated?"acknowledge":"tipHat";
      return 0;
    }
    if(phase==="day" && this.nextChat<=0 && !onDeck(this.pos.x,this.pos.z)){
      this.partner=hobbits?.greetVisitor(this.feet);
      if(this.partner){this.chat=5.6;this.nextChat=32;}
    }
    if(this.chat>0 && this.partner?.parent){
      this.chat-=dt;
      this.gaze.copy(this.partner.position);
      this.gaze.y+=1;
      this.turn(Math.atan2(this.gaze.x-this.root.position.x,this.gaze.z-this.root.position.z),dt);
      this.clip=this.chat>2.6?"greetHobbit":"chuckle";
      return 0;
    }
    if(next){
      const speed=Math.min(1.38,distance(this.pos,next)/dt);
      const step={x:this.pos.x+sin*speed*dt,z:this.pos.z+cos*speed*dt};
      if(!gandalfWalkableSegment(this.pos,step,lanes.height,lanes.span) || !clearWalk(this.pos.x,this.pos.z,step.x,step.z,lanes.obstacles)){
        this.phase=undefined;
        this.clip="idle";
        return 0;
      }
      this.pos=step;
      this.turn(heading,dt);
      this.clip="walk";
      return speed;
    }
    this.pause+=dt;
    if(phase==="day"){
      this.clip=rests[this.trip%rests.length];
      if(this.pause>(this.clip==="smoke"?7:3)){
        this.trip++;
        this.plan(phase,lanes,benchPresent);
      }
    }else{
      this.seated=phase==="dusk" && benchPresent && distance(this.pos,seat)<.01;
      this.turn(this.seated?bench.yaw:phase==="night"?Math.PI:0,dt);
      this.clip=phase==="dusk" || this.pause%20<7?"smoke":"idle";
    }
    return 0;
  }
  render(dt:number,head:T.Vector3,speed:number,floor:Height){
    const d=head.distanceTo(this.root.position);
    this.root.visible=d<CHARACTER_LOD.hide;
    if(!this.root.visible)return;
    if(!this.rig){
      this.rig=createGandalfRig();
      this.root.add(this.rig.root);
      for(const mesh of [this.rig.lod0,this.rig.lod1,this.rig.lod2]){
        const cast=mesh.raycast.bind(mesh);
        mesh.raycast=(ray,hits)=>{if(mesh.visible)cast(ray,hits);};
      }
      this.animator=new GandalfAnimator(this.rig);
    }
    const tier=this.rig.updateLod(d);
    this.rig.updateNameplate(d);
    const sin=Math.sin(this.yaw),cos=Math.cos(this.yaw);
    this.animator!.update(dt,{clip:this.clip,speed,seated:this.seated,lodTier:tier,
      stumbleProgress:this.held?.28:1-this.stumble/1.8,
      lookAt:this.chat>0?this.gaze:this.close?head:undefined,
      groundOffset:p=>floor(this.feet.x+p.x*cos+p.z*sin,this.feet.z-p.x*sin+p.z*cos)-this.root.position.y});
  }
}

export class ShireGandalf {
  readonly group=new T.Group();
  private wizard?:Wizard;
  private lanes?:Lanes;
  private obstacles:Obstacle[]=[];
  private world?:string;
  private span=false;
  private porch=false;
  private benchPresent=false;

  constructor(private hobbits?:ShireHobbits){}
  sync(objects:WorldObject[],world?:string){
    const live=(id:string)=>objects.find(o=>o.id===id && !o.props.destroyed);
    const object=objects.find(o=>o.templateId===GANDALF_TEMPLATE_ID && !o.props.destroyed);
    const old=this.wizard;
    if(!object || world!==this.world || old?.object.id!==object.id || distance(old.object.position,object.position)){
      old?.dispose();
      this.wizard=object?new Wizard(object):undefined;
      if(this.wizard)this.group.add(this.wizard.root);
      this.lanes=undefined;
    }else old.object=object;
    this.world=world;
    const b=live(bench.id);
    const present=!!b && Math.hypot(b.position.x-SHIRE_X-bench.x,b.position.z-SHIRE_Z-bench.z)<.15;
    if(this.span!==!!live(bridge.id))this.lanes=undefined;
    if(this.wizard && present!==this.benchPresent)this.wizard.phase=undefined;
    this.span=!!live(bridge.id);
    this.porch=!!live(inn.id);
    this.benchPresent=present;
  }
  root(id:string){return this.wizard?.object.id===id?this.wizard.root:undefined;}
  hit(id:string,input:ForceInput){
    const r=this.wizard;
    if(!r || r.object.id!==id)return;
    const result=applyPhysicalForce({...r.object,props:{...r.object.props}},input);
    if(input.force>0)r.impulse(result.impulse);
    return result;
  }
  explode(point:Vec3,direct:string|null,origin:Point){
    const r=this.wizard;
    if(!r?.root.visible)return;
    const p=r.root.position;
    const direction={x:p.x+origin.x-point.x,y:p.y+1-point.y,z:p.z+origin.z-point.z};
    const d=direct===r.object.id?0:Math.hypot(direction.x,direction.y,direction.z);
    if(d<BLAST_RADIUS)this.hit(r.object.id,{kind:"blast",force:82*(1-d/BLAST_RADIUS),direction});
  }
  update(dt:number,sun:number,head:T.Vector3,height:Height,_camera:T.Camera,origin:Point,
    held:(id:string)=>boolean=()=>false,_xrRig?:T.Object3D,terrainChanged=false,obstacles:Obstacle[]=NO_OBSTACLES){
    if(terrainChanged || obstacles!==this.obstacles)this.lanes=undefined;
    this.obstacles=obstacles;
    const r=this.wizard;
    if(!r)return;
    const eye={x:head.x+origin.x-SHIRE_X,z:head.z+origin.z-SHIRE_Z};
    const grabbed=held(r.object.id);
    if(!grabbed && !r.held && Math.hypot(eye.x,eye.z)>260){r.root.visible=false;return;}
    const far=Math.hypot(eye.x-r.pos.x,eye.z-r.pos.z)>60;
    r.think=(r.think??0)+dt;
    if(far){r.think=0;}
    // Keep the schedule on elapsed time at low frame rates. Bound catch-up
    // after tab suspension and keep each swept footing check at most 100 ms.
    dt=T.MathUtils.clamp(dt,.0001,5);
    const steps=Math.ceil(dt/.1);
    dt/=steps;
    if(!this.lanes){
      this.lanes=new Lanes(height,this.span,obstacles);
      r.phase=undefined;
    }
    const lanes=this.lanes;
    const safe=(a:Point,b:Point)=>gandalfWalkableSegment(a,b,height,this.span);
    const floor=(x:number,z:number)=>{
      if(this.span && onDeck(x,z))return bridge.y+deckHeight(z-STREAM_Z);
      const ground=height(x+SHIRE_X,z+SHIRE_Z);
      return this.porch && Math.abs(x-inn.x)<11 && z>inn.z+3.5 && z<inn.z+7.25?
        Math.max(ground,inn.y+.24):ground;
    };
    if(!lanes.nodes.size){r.root.visible=false;return;}
    if(!safe(r.pos,r.feet)){
      const n=lanes.nearest(r.feet,p=>!onDeck(p.x,p.z) && isGandalfWalkable(p.x,p.z,height,this.span));
      if(!n){r.root.visible=false;return;}
      r.pos=r.feet={x:n.x,z:n.z};
      r.offset.set(0,0);
      r.phase=undefined;
    }
    const root=r.root;
    if(grabbed || r.held){
      const grip={x:root.position.x+origin.x-SHIRE_X,z:root.position.z+origin.z-SHIRE_Z};
      if(safe(r.feet,grip))r.feet=grip;
      r.pos=r.feet;
      r.offset.set(0,0);
      if(grabbed!==r.held){
        r.impulse({x:r.pos.x-eye.x,y:0,z:r.pos.z-eye.z});
        r.phase=undefined;
      }
      r.held=grabbed;
    }
    for(let i=0;i<steps;i++){
      root.position.set(r.feet.x+SHIRE_X-origin.x,floor(r.feet.x,r.feet.z),r.feet.z+SHIRE_Z-origin.z);
      if(!grabbed && r.cooldown<=0 && distance(eye,r.feet)<.48 && Math.abs(head.y-root.position.y)<2.5)
        this.hit(r.object.id,{kind:"impact",force:34,direction:{x:r.feet.x-eye.x,y:.2,z:r.feet.z-eye.z}});
      const before=r.pos;
      const speed=r.tick(dt,shirePhase(sun),eye,head,lanes,this.benchPresent,this.hobbits);
      // Check both the lateral displacement and the swept motion between poses.
      const candidate={x:r.pos.x+r.offset.x,z:r.pos.z+r.offset.y};
      if(safe(r.pos,candidate) && safe(r.feet,candidate))r.feet=candidate;
      else{
        if(!safe(r.feet,r.pos))r.pos=before;
        r.feet=r.pos;
        r.offset.set(0,0);
      }
      const {x,z}=r.feet;
      const sit=r.seated?.14:0;
      const lift=r.seated?.32:0;
      root.position.set(x+SHIRE_X-origin.x+Math.sin(r.yaw)*sit,floor(x,z)+lift,z+SHIRE_Z-origin.z+Math.cos(r.yaw)*sit);
      root.rotation.set(0,r.yaw,0);
      r.render(dt,head,speed,floor);
    }
  }
}

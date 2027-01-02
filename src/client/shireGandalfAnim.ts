import * as T from "three";
import type { GandalfVisual } from "./shireGandalfModels.ts";

export type GandalfClip="idle"|"walk"|"smoke"|"chuckle"|"tipHat"|"look"|"greetHobbit"|"acknowledge"|"sparkle"|"stumble";
export interface GandalfAnimInput {
  clip:GandalfClip;
  /** Caller advances the root along +Z by speed * dt metres. */
  speed?:number;
  seated?:boolean;
  lodTier?:0|1|2;
  lookAt?:T.Vector3;
  lookAtSpace?:"world"|"local";
  stumbleProgress?:number;
  /** Ground height relative to the root at a rig-local contact. */
  groundOffset?:(point:T.Vector3)=>number;
}

const {sin,cos,PI}=Math;
const {clamp,smoothstep}=T.MathUtils;
const identity=new T.Quaternion();
const pulse=(t:number,a:number,b:number,c:number,d:number)=>smoothstep(t,a,b)-smoothstep(t,c,d);

// Shared masks, fixed slots, world-space trajectories even if the actor moves.
function mask(ring:boolean){
  const pixels=new Uint8Array(32*32*4).fill(255);
  for(let i=0;i<1024;i++){
    const r=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5);
    pixels[4*i+3]=255*(1-smoothstep(ring?Math.abs(r-11):r,0,ring?4:15));
  }
  const map=new T.DataTexture(pixels,32,32);
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

class Effects {
  private rings=mask(true);
  private stars=mask(false);
  private slots=Array.from({length:11},(_,i)=>{
    const ring=i<3;
    const sprite=new T.Sprite(new T.SpriteMaterial({
      map:ring?this.rings:this.stars,transparent:true,depthWrite:false,
      color:ring?0xedeae5:[0xffbf49,0x80ccff,0xff8875,0xafffd6][i%4],
      blending:ring?T.NormalBlending:T.AdditiveBlending
    }));
    sprite.name=ring?"smoke-ring":"staff-spark";
    sprite.visible=false;
    sprite.raycast=()=>{};
    return {sprite,ring,origin:new T.Vector3(),velocity:new T.Vector3(),start:-10};
  });
  constructor(private rig:GandalfVisual){
    for(const {sprite} of this.slots)rig.root.add(sprite);
  }
  emit(ring:boolean,start:number){
    const source=ring?this.rig.bones.mouth:this.rig.bones.staff;
    source.updateWorldMatrix(true,false);
    for(const [i,p] of this.slots.entries()){
      if(p.ring!==ring || p.sprite.visible)continue;
      p.start=start;
      p.sprite.visible=true;
      p.origin.set(0,ring?0:.71,ring?.03:0).applyMatrix4(source.matrixWorld);
      if(ring){
        p.velocity.set(0,.12,.34).transformDirection(source.matrixWorld).multiplyScalar(.36);
        return;
      }
      p.velocity.set(.25*sin(i*2.4),.22+.07*(i%4),.25*cos(i*2.4));
    }
  }
  update(time:number,near:boolean){
    for(const p of this.slots){
      const {sprite,ring}=p;
      if(!near)p.start=-10;
      const age=time-p.start,u=age/(ring?2.7:.78);
      sprite.visible=u<1;
      if(!sprite.visible)continue;
      sprite.position.copy(p.origin).addScaledVector(p.velocity,age);
      sprite.position.y+=(ring?.36:-.35)*u*u;
      if(ring)sprite.position.x+=.044*sin(5*u);
      this.rig.root.worldToLocal(sprite.position);
      sprite.scale.setScalar(ring?.046+.26*u:.028*(1-.65*u));
      sprite.material.opacity=(ring?.44:1)*smoothstep(u,0,.08)*(1-u);
    }
  }
  dispose(){
    for(const {sprite} of this.slots){
      sprite.removeFromParent();
      sprite.material.dispose();
    }
    this.rings.dispose();this.stars.dispose();
  }
}

function controls(){
  return {walk:0,stride:0,sit:0,laugh:0,shake:0,tip:0,bow:0,nod:0,brace:0,raise:0,draw:0,blow:0,
    yaw:0,pitch:0,curious:0,smile:0,magic:0};
}
const channels=Object.keys(controls()) as (keyof ReturnType<typeof controls>)[];

export class GandalfAnimator {
  readonly strideLength=1.04;
  get walkPhase(){return this.phase;}
  private phase=0;
  private time=0;
  private elapsed=0;
  private budget=0;
  private lastSample=0;
  private tier?:number;
  private clip?:GandalfClip;
  private seated=false;
  private blending=false;
  private pose=controls();
  private from=controls();
  private effects?:Effects;
  private gaze=new T.Vector3();
  private yaw=0;
  private pitch=0;
  private origin=new T.Vector3();
  private frame=new T.Quaternion();
  private axis=new T.Vector3();
  private elbow=new T.Vector3();
  private temp=new T.Vector3();
  private inverse=new T.Quaternion();
  private target=new T.Vector3();
  private orientation=new T.Quaternion();
  private angles=new T.Euler();
  private pipe=new T.Vector3();
  private bowl=new T.Vector3();
  private pipeRotation=new T.Quaternion();
  private staffGrip=new T.Vector3();

  constructor(private rig:GandalfVisual,private blendSeconds=.4){}

  /** Sample every frame. The caller owns root placement and mesh LOD. */
  update(dt:number,input:GandalfAnimInput){
    const {clip,seated=false,lodTier=0,speed=0}=input;
    const changed=clip!==this.clip || seated!==this.seated;
    if(changed){
      // Starting from two feet together puts the support foot at mid-stance.
      if(clip==="walk" && this.clip && !this.pose.walk)this.phase=.25;
      Object.assign(this.from,this.pose);
      this.blending=this.clip!==undefined;
      this.clip=clip;this.seated=seated;this.elapsed=0;
    }
    const before=this.elapsed;
    this.elapsed+=dt;this.time+=dt;
    if(clip==="walk")this.phase=(this.phase+Math.max(0,speed)*dt/this.strideLength)%1;
    this.budget+=dt;
    const interval=[0,1/18,1/8][lodTier];
    if(!changed && this.tier===lodTier && this.budget+1e-9<interval)return false;
    this.tier=lodTier;
    const step=this.time-this.lastSample;
    this.lastSample=this.time;
    this.budget=changed || !interval?0:Math.max(0,this.budget-interval*Math.floor((this.budget+1e-9)/interval));
    this.sample(input,step);
    this.body(input);
    this.staff(input);
    this.leftHand();
    if(!lodTier){
      const emit=(at:number,ring:boolean)=>{
        if(before<at && this.elapsed>=at){
          (this.effects??=new Effects(this.rig)).emit(ring,this.time-this.elapsed+at);
        }
      };
      if(clip==="smoke"){
        const cycle=6*Math.floor(this.elapsed/6);
        for(let i=0;i<3;i++)emit(cycle+3.54+i*.4,true);
      }
      if(clip==="sparkle")emit(.88,false);
    }
    this.effects?.update(this.time,lodTier===0);
    return true;
  }

  // Blend gesture parameters before solving contacts, including on interruption.
  private sample(input:GandalfAnimInput,dt:number){
    const {clip,lookAt}=input,p=this.pose,t=this.elapsed,u=t%6;
    const age=clamp(input.stumbleProgress??t/1.8,0,1);
    p.walk=p.stride=Number(clip==="walk");
    p.sit=Number(this.seated);
    p.laugh=clip==="chuckle"?pulse(t,0,.32,2,2.6):0;
    p.shake=p.laugh*sin(18*t);
    p.tip=clip==="tipHat"?pulse(t,0,.84,1.46,2.28):0;
    p.bow=clip==="greetHobbit"?pulse(t,0,.95,2.1,3):0;
    p.nod=clip==="acknowledge"||clip==="greetHobbit"?pulse(t,.55,1,1.12,1.62):0;
    p.smile=Math.max(p.laugh,p.bow,p.tip*.5,p.nod*.6);
    p.brace=clip==="stumble"?pulse(age,0,.23,.34,1):0;
    p.raise=clip==="smoke"?pulse(u,.25,1.52,2.84,3.85):0;
    p.draw=clip==="smoke"?pulse(u,1.52,1.9,2.55,2.84):0;
    p.blow=clip==="smoke"?pulse(u,3.18,3.54,4.48,5.1):0;
    p.magic=clip==="sparkle"?pulse(t,.1,.83,1.1,1.85):0;
    p.curious=clip==="look"?1:0;
    let yaw=p.curious?.7*sin(1.35*t):.29*pulse(this.time%9,4,5,6,7);
    let pitch=p.curious?.12*cos(1.8*t):0;
    if(lookAt){
      const v=this.gaze.copy(lookAt);
      if(input.lookAtSpace!=="local")this.rig.root.worldToLocal(v);
      yaw=clamp(Math.atan2(v.x,v.z),-1,1);
      pitch=clamp(Math.atan2(1.71-.3*p.sit-v.y,Math.hypot(v.x,v.z)),-.46,.48);
    }
    const follow=1-Math.exp(-7*dt);
    this.yaw+=(yaw-this.yaw)*follow;
    this.pitch+=(pitch-this.pitch)*follow;
    p.yaw=this.yaw*(1-.88*p.raise);
    p.pitch=this.pitch*(1-p.raise);
    if(this.blending){
      const k=this.blendSeconds>0?smoothstep(t,0,this.blendSeconds):1;
      for(const key of channels)p[key]=this.from[key]+(p[key]-this.from[key])*k;
      if(clip==="walk" && !this.from.walk)p.stride=1;
      this.blending=k<1;
    }
  }


  // Accumulate the chain only up to the model root. No scene graph traversal.
  private locate(joint:T.Bone){
    this.origin.setScalar(0);
    this.frame.identity();
    for(let j:T.Object3D|null=joint;j && j!==this.rig.root;j=j.parent){
      this.origin.applyQuaternion(j.quaternion).add(j.position);
      if(j!==joint)this.frame.premultiply(j.quaternion);
    }
  }

  // Intersect the two segment-length spheres and choose the knee/elbow
  // on the side specified by the pole. Preserve the actual angled bind offsets.
  private solve(upper:T.Bone, lower:T.Bone, end:T.Bone, px:number,py:number,pz:number, rotation=identity){
    this.locate(upper);
    const a=lower.position.length(), b=end.position.length();
    const axis=this.axis.subVectors(this.target,this.origin);
    const d=clamp(axis.length(),Math.abs(a-b)+1e-6,a+b-1e-6);
    axis.normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    const bend=this.elbow.set(px,py,pz);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along);
    const aim=(joint:T.Bone, rest:T.Vector3, direction:T.Vector3)=>{
      direction.applyQuaternion(this.inverse.copy(this.frame).invert()).normalize();
      joint.quaternion.setFromUnitVectors(this.temp.copy(rest).normalize(),direction);
      this.frame.multiply(joint.quaternion);
    };
    axis.multiplyScalar(d).sub(bend);
    aim(upper,lower.position,bend);
    aim(lower,end.position,axis);
    end.quaternion.copy(this.frame).invert().multiply(rotation);
  }

  // During stance the contact travels backwards exactly as fast as the root.
  // The return stroke matches that velocity at both ends.
  private travel(phase:number){
    return this.strideLength*(.25-phase+smoothstep(phase,.5,1));
  }
  private contact(phase:number){
    // Keep the support foot locked even during the first crossfade.
    return this.travel(phase)*this.pose.stride;
  }
  private lift(phase:number){
    return phase<.5?0:sin(2*PI*phase)**2;
  }

  private body(input:GandalfAnimInput){
    const b=this.rig.bones,p=this.pose,t=this.time;
    const wave=2*PI*this.phase,sway=p.walk*sin(wave),swing=p.walk*cos(wave);
    const breath=.006*sin(1.57*t)+.009*p.draw;
    b.pelvis.position.set(-.018-.028*sway-.068*p.brace,
      .937-.026*swing*swing-.281*p.sit-.071*p.brace-.045*p.bow,
      -.025*p.bow-.032*p.brace);
    b.pelvis.rotation.y=.065*swing;
    b.spine.rotation.set(.065+.24*p.bow+.18*p.brace+breath+.022*p.shake,
      -.08*swing+.16*p.yaw,.055+.08*p.brace);
    b.chest.rotation.set(.047+.15*p.bow+.075*p.brace-.024*p.shake-breath*2,
      -.047*swing+.1*p.yaw,.026*sway);
    b.neck.rotation.x=-.072-.18*p.bow;
    b.head.rotation.set(p.pitch+.19*p.nod+.055*p.shake-.09*p.blow-.07*p.magic,
      .74*p.yaw,-.035+.034*p.curious*sin(t));
    b.hat.rotation.x=-.19*smoothstep(p.tip,.85,1);
    b.shoulderL.rotation.z=.09*p.tip+.041*p.shake;
    b.shoulderR.rotation.z=-.041*p.shake;
    b.cloak.scale.y=1-.085*p.sit;
    b.cloak.rotation.set(-.028*p.walk-.012*sin(t)+.28*p.sit,.058*sway,.023*swing);
    if(input.lodTier!==2){
      b.beard.rotation.set(-.032*sway-.018*sin(2*t)-.18*p.bow,0,.043*swing+.013*cos(t));
      b.hair.rotation.z=.025*swing+.014*sin(1.8*t);
      this.rig.setJawOpen(.06+.36*p.laugh+.21*p.shake+.18*p.blow);
      if(!input.lodTier){
        this.rig.setBlink(Math.max(.46*p.laugh+.24*p.draw,pulse(t%4.73,3,3.065,3.09,3.2)));
        this.rig.setSmile(p.smile);
        for(const side of ["L","R"] as const){
          b[`eye${side}`].rotation.set(.19*p.pitch,.16*p.yaw+.074*p.curious*sin(t*4),0);
          b[`brow${side}`].position.y=.104+.005*p.curious+.002*p.smile+.001*p.curious*sin(3*t);
        }
      }
    }
    for(const side of ["L","R"] as const){
      const s=side==="L"?1:-1,phase=(this.phase+(s<0?.5:0))%1;
      this.target.set(s*.109,0,this.contact(phase)+.52*p.sit);
      this.target.y=.093+.079*p.walk*this.lift(phase)+(input.groundOffset?.(this.target)??0);
      // Seated knees stay above the bench seat; shins drop in front of the plank.
      if(p.sit)this.target.y=Math.max(this.target.y,.093);
      this.solve(b[`thigh${side}`],b[`shin${side}`],b[`foot${side}`],s*.08,0,1);
    }
  }

  private staff(input:GandalfAnimInput){
    const b=this.rig.bones,p=this.pose;
    const z=this.contact(this.phase);
    const lift=this.lift(this.phase)*p.walk;
    const tap=p.walk*pulse(this.phase,0,.035,.045,.12);
    const base=this.staffGrip.set(-.439,0,.394+z);
    base.y=(input.groundOffset?.(base)??0)+.083*lift;
    // Lean about the planted ferrule. Slide the grip down the shaft to sit.
    const q=this.orientation.setFromEuler(this.angles.set(-.56*z-.013*tap-.08*p.brace-.12*p.bow,
      0,-.045*p.magic));
    const slide=.281*p.sit+.059*p.brace;
    b.staff.position.set(-.015,.015+slide,.044);
    b.staff.quaternion.identity();
    this.target.set(.036,1.305,-.029).sub(b.staff.position).applyQuaternion(q).add(base);
    this.solve(b.upperArmR,b.forearmR,b.handR,-1,-1,-.6,q);
  }

  private leftHand(){
    const p=this.pose,b=this.rig.bones;
    // Hold the bowl at the waist. At full draw the stem coincides exactly
    // with the lip socket. For a brim tip, leave the stem between the lips.
    const high=Math.max(p.raise,smoothstep(p.tip,0,.35));
    this.locate(b.mouth);
    this.frame.multiply(b.mouth.quaternion);
    this.pipe.set(.015,0,0).applyQuaternion(this.frame).add(this.origin);
    this.pipe.lerp(this.temp.set(.266,1.31-.29*p.sit-.09*p.brace,
      .078+.084*p.walk*cos(2*PI*this.phase)+.115*p.sit),1-high);
    this.pipeRotation.copy(identity).slerp(this.frame,high);
    b.pipe.position.subVectors(this.pipe,this.origin).applyQuaternion(this.inverse.copy(this.frame).invert());
    b.pipe.quaternion.copy(this.inverse).multiply(this.pipeRotation);
    this.bowl.copy(b.bowl.position).applyQuaternion(this.pipeRotation).add(this.pipe);
    const q=this.orientation.setFromEuler(this.angles.set(-1.34-.72*p.raise-1.16*p.tip,0,.12));
    this.target.set(-.017,-.071,.008).applyQuaternion(q);
    this.target.subVectors(this.bowl,this.target).add(this.temp.set(.018,-.026,0));
    if(p.tip){
      this.locate(b.hat);
      this.frame.multiply(b.hat.quaternion);
      this.temp.set(.196,.002,.181).applyQuaternion(this.frame).add(this.origin);
      this.temp.sub(this.axis.set(-.018,-.132,.012).applyQuaternion(q));
      this.target.lerp(this.temp,smoothstep(p.tip,.36,.94));
    }
    this.solve(b.upperArmL,b.forearmL,b.handL,1,-1,-.7,q);
  }

  dispose(){
    this.effects?.dispose();
    this.effects=undefined;
  }
}

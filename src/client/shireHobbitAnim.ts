import * as T from "three";
import type { HobbitVisual } from "./shireHobbitModels.ts";
import type { HobbitProfile } from "../shared/shireHobbits.ts";

export type HobbitClip = "idle" | "walk" | "dig" | "weed" | "water" | "wheelbarrow" |
  "smoke" | "chat" | "wave" | "stumble";

export interface HobbitAnimInput {
  clip: HobbitClip;
  /** Forward ground speed in metres per second. The caller moves the root. */
  speed?: number;
  seated?: boolean;
  lodTier?: 0 | 1 | 2;
  lookAt?: T.Vector3;
  lookAtSpace?: "world" | "local";
  /** 0 through 1, defaults to a three-second recovery. */
  stumbleProgress?: number;
}

const tau = Math.PI * 2;
const { sin, cos } = Math;
const { clamp, smoothstep } = T.MathUtils;
const sides = ["L", "R"] as const;
type Side = typeof sides[number];
const identity = new T.Quaternion();


// A small, soft alpha mask also works without a browser canvas.
function smokeMaterial() {
  const pixels = new Uint8Array(32*32*4).fill(255);
  for(let i=0;i<1024;i++){
    const r = Math.hypot(i%32-15.5, Math.floor(i/32)-15.5);
    pixels[i*4+3] = 255*(1-smoothstep(r,0,16));
  }
  const map = new T.DataTexture(pixels,32,32);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return new T.SpriteMaterial({map, transparent:true, depthWrite:false, color:0xdeddda});
}

export class HobbitAnimator {
  private readonly rig: HobbitVisual;
  private readonly profile: HobbitProfile;
  private readonly height: number;
  private readonly blendSeconds: number;
  private readonly joints: T.Object3D[];
  private readonly from: T.Quaternion[];
  private readonly fromPosition = new T.Vector3();
  private readonly rest: T.Vector3;
  private clip?: HobbitClip;
  private elapsed = 0;
  private blending = false;
  private time = 0;
  private phase = 0;
  private pending = 0;
  private budget = 0;
  private yaw = 0;
  private pitch = 0;
  private randomState: number;
  private nextBlink: number;
  private double = false;
  private lastPuff = -1;
  private readonly puffs: {sprite:T.Sprite, start:number, origin:T.Vector3}[] = [];

  // Scratch space for two-link IK in rig space, independent of scene transforms.
  private readonly origin = new T.Vector3();
  private readonly frame = new T.Quaternion();
  private readonly axis = new T.Vector3();
  private readonly elbow = new T.Vector3();
  private readonly temp = new T.Vector3();
  private readonly inverse = new T.Quaternion();
  private readonly target = new T.Vector3();
  private readonly orientation = new T.Quaternion();
  private readonly flailing = new T.Quaternion();
  private readonly bent = new T.Quaternion();
  private readonly angles = new T.Euler();

  constructor(rig:HobbitVisual, profile:HobbitProfile, blendSeconds = .3) {
    this.rig = rig;
    this.profile = profile;
    this.height = profile.appearance.height;
    this.blendSeconds = blendSeconds;
    this.rest = rig.bones.pelvis.position.clone();
    this.joints = [...rig.skeleton.bones,rig.propR,rig.propL];
    this.from = this.joints.map(j=>j.quaternion.clone());
    this.randomState = profile.seed + 1;
    this.random();
    this.nextBlink = 3+3*this.random();
  }

  get walkPhase(){ return this.phase; }
  get strideLength(){ return .5*this.height; }

  private random(){
    this.randomState = (Math.imul(1664525,this.randomState)+1013904223)>>>0;
    return this.randomState/4294967296;
  }

  private blink(){
    while(this.time >= this.nextBlink+.18){
      this.double = !this.double && this.random()<.16;
      this.nextBlink += this.double ? .29 : 3+3*this.random();
    }
    const age = this.time-this.nextBlink;
    this.rig.setBlink(smoothstep(age,0,.065)*(1-smoothstep(age,.07,.18)));
  }

  /** Returns true when a pose was sampled. Call every frame, even at far tiers. */
  update(dt:number, input:HobbitAnimInput):boolean {
    const {clip,lodTier=0,speed=0} = input;
    if(clip!==this.clip){
      this.joints.forEach((j,i)=>this.from[i].copy(j.quaternion));
      this.fromPosition.copy(this.rig.bones.pelvis.position);
      this.blending = this.clip!==undefined && this.blendSeconds>0;
      this.elapsed = 0;
      this.lastPuff = -1;
      this.clip = clip;
    }
    this.elapsed += dt;
    this.time += dt;
    if(clip==="walk" || clip==="wheelbarrow")
      this.phase = (this.phase + Math.max(0,speed)*dt/this.strideLength)%1;
    this.pending += dt;
    this.budget += dt;
    const interval = [0,1/18,1/8][lodTier];
    if(this.budget+1e-9 < interval)return false;
    this.budget = interval ? Math.max(0,this.budget-interval*Math.floor((this.budget+1e-9)/interval)) : 0;
    this.joints.forEach(j=>j.quaternion.identity());
    this.rig.bones.pelvis.position.copy(this.rest);
    this.pose(input);
    this.pending = 0;
    const blend = this.blending ? smoothstep(this.elapsed,0,this.blendSeconds) : 1;
    this.blending = blend<1;
    if(this.blending){
      this.joints.forEach((j,i)=>j.quaternion.slerp(this.from[i],1-blend));
      this.rig.bones.pelvis.position.lerp(this.fromPosition,1-blend);
    }
    this.blink();
    this.smoke(lodTier===0);
    return true;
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

  // Grip coordinates are expressed in standing heights at the socket, not wrist.
  private grip(side:Side,x:number,y:number,z:number,tilt=0,sweep=0,raise=0){
    const b=this.rig.bones, socket=side==="R"?this.rig.propR:this.rig.propL;
    // Curl the pipe hand up toward the face while keeping the bowl upright.
    this.orientation.setFromEuler(this.angles.set(-2.05*raise,.78*raise,0,"YXZ"));
    this.target.set(x,y,z).multiplyScalar(this.height)
      .sub(this.temp.copy(socket.position).applyQuaternion(this.orientation));
    this.solve(b[`upperArm${side}`],b[`forearm${side}`],b[`hand${side}`],side==="R"?-.55:.55,-1,-.7,this.orientation);
    socket.quaternion.setFromEuler(this.angles.set(tilt,sweep,0,"YXZ"))
      .premultiply(this.orientation.invert());
  }

  private legs(walking:boolean){
    const b=this.rig.bones, h=this.height;
    if(walking){
      b.pelvis.position.x=.016*h*sin(tau*this.phase);
      b.pelvis.position.y-=h*(.024+.007*cos(2*tau*this.phase));
    }
    for(const side of sides){
      const s=side==="L"?1:-1;
      const u=(this.phase+(s===1?0:.5))%1;
      // First half is planted. The cubic return matches ground velocity at both ends.
      const swing=Math.max(0,2*u-1);
      const z=walking ? this.strideLength*(.25-u+smoothstep(swing,0,1)) : 0;
      const lift=walking ? sin(Math.PI*swing)**2 : 0;
      this.target.set(s*.076*h,(.059+.065*lift)*h,z);
      this.orientation.setFromEuler(this.angles.set(.32*lift*cos(Math.PI*swing),0,0));
      this.solve(b[`thigh${side}`],b[`shin${side}`],b[`foot${side}`],0,0,1,this.orientation);
    }
  }

  private gaze(input:HobbitAnimInput){
    const b=this.rig.bones;
    const t=this.time+this.profile.seed*2.39;
    let yaw=input.clip==="idle" ? .32*sin(.68*t)*smoothstep(cos(.91*t),-.6,.5) : 0;
    let pitch=0;
    if(input.lookAt){
      const v=this.target.copy(input.lookAt);
      if(input.lookAtSpace!=="local")this.rig.root.worldToLocal(v);
      this.locate(b.neck);
      v.sub(this.origin).applyQuaternion(this.frame.invert());
      yaw=Math.atan2(v.x,v.z);
      pitch=-Math.atan2(v.y,Math.hypot(v.x,v.z));
    }
    const weight=1-Math.exp(-8*this.pending);
    const limit=(v:number,degrees:number)=>clamp(v,-degrees*Math.PI/180,degrees*Math.PI/180);
    this.yaw+=weight*(limit(yaw,55)-this.yaw);
    this.pitch+=weight*(limit(pitch,25)-this.pitch);
    const turn=limit(b.head.rotation.y+this.yaw,55);
    const nod=limit(b.head.rotation.x+this.pitch,25);
    b.neck.rotation.set(nod*.38,turn*.38,0,"YXZ");
    b.head.rotation.set(nod*.62,turn*.62,b.head.rotation.z,"YXZ");
  }

  private pose(input:HobbitAnimInput){
    const b=this.rig.bones,h=this.height;
    const t=this.time+this.profile.seed*2.39, breath=sin(1.74*t), sway=sin(1.12*t);
    const p=b.pelvis.position, cycle=tau*this.phase;
    b.spine.rotation.x=.014*breath;
    b.chest.rotation.x=.019*sin(1.74*t-.5);
    b.head.rotation.x=.024*sin(2*t);
    b.head.rotation.z=.022*sway;
    for(const side of sides){
      const s=side==="L"?1:-1;
      b[`upperArm${side}`].rotation.set(.09+.03*sway,0,-.075*s);
      b[`forearm${side}`].rotation.x=-.14+.03*breath;
    }
    switch(input.clip){
      case "idle":
        p.x=h*.011*sway;
        p.y-=h*.004;
        b.spine.rotation.z=.035*sway;
        this.legs(false);
        break;
      case "walk":
      case "wheelbarrow":
        this.legs(true);
        if(input.clip==="walk"){
          b.chest.rotation.y=.11*sin(cycle);
          for(const side of sides){
            const swing=(side==="L"?1:-1)*cos(cycle);
            b[`upperArm${side}`].rotation.x+=.42*swing;
            b[`forearm${side}`].rotation.x-=.13*(1-swing);
          }
        }else{
          b.spine.rotation.x+=.19;
          const width=this.profile.appearance.shoulderWidth/2+.051;
          for(const side of sides)this.grip(side,side==="L"?width:-width,.413,.165,.02);
        }
        break;
      case "dig":{
        const chop=(1-cos(3*t))*.5, small=this.profile.appearance.prop==="trowel";
        p.y-=h*(.04+chop*(small?.15:.056));
        p.z=-.055*h;
        b.spine.rotation.x+=.42+.51*chop;
        b.chest.rotation.x+=.22*chop;
        b.head.rotation.x=-.22*chop;
        this.legs(false);
        const tilt=-.6+.64*chop, y=(small?.476:.54)-(small?.266:.17)*chop;
        const z=.28+.036*sin(3*t)-(small?.073*(1-chop):0);
        this.grip("R",-.018,y,z,tilt);
        const gap=small?.047:.108;
        this.grip("L",.016,y+gap*(cos(tilt)+.275*sin(tilt)),z+gap*(sin(tilt)-.275*cos(tilt)));
        break;
      }
      case "weed":
        p.y=h*(.179+.009*breath);
        p.z=-.093*h;
        b.spine.rotation.x+=1.26;
        b.chest.rotation.x+=.23;
        b.head.rotation.x=-.21;
        this.legs(false);
        for(const side of sides){
          const s=side==="L"?1:-1;
          this.grip(side,s*.124,.086+.066*s*sin(t*4),.27+.036*s*cos(t*4));
        }
        break;
      case "water":
        b.spine.rotation.x+=.21;
        this.grip("R",-.129+.06*sway,.488,.24,.78+.24*breath,.45*sway);
        b.head.rotation.x=.31;
        b.head.rotation.y=.22*sway;
        break;
      case "smoke":
        b.spine.rotation.x-=.085;
        b.forearmL.rotation.x=-.81;
        break;
      case "chat":
        b.spine.rotation.x+=.074+.04*sway;
        b.head.rotation.x+=.11*sin(5*t)*smoothstep(breath,-.5,.8);
        for(const side of sides){
          const s=side==="L"?1:-1, beat=.5+.5*s*sin(2.6*t);
          b[`upperArm${side}`].rotation.set(-.42*beat,0,s*.23*beat);
          b[`forearm${side}`].rotation.x=-.29-beat*(.94+.21*sin(6*t));
          b[`hand${side}`].rotation.y=s*.54*beat;
        }
        break;
      case "wave":
        b.shoulderR.rotation.z=-.21;
        b.upperArmR.rotation.set(-.55,0,-1.45);
        b.forearmR.rotation.set(-.34,0,-1.37+.44*sin(8*t));
        b.handR.rotation.z=.16*sin(8*t+.5);
        b.head.rotation.x+=.095*sin(4*t);
        break;
      case "stumble":{
        const u=clamp(input.stumbleProgress??this.elapsed/3,0,1);
        const fall=smoothstep(u,.12,.46), seated=fall-smoothstep(u,.61,1);
        const flail=sin(Math.PI*smoothstep(u,0,.48));
        const push=sin(Math.PI*smoothstep(u,.51,1));
        p.y-=.374*h*seated;
        p.z-=.15*h*seated;
        b.spine.rotation.x+=-.42*seated+.87*push+.29*flail;
        b.spine.rotation.z=.25*flail;
        for(const side of sides){
          const s=side==="L"?1:-1;
          b[`upperArm${side}`].rotation.set(.09+flail*sin(15*u)*s+.48*seated,0,s*(flail*(1.32+.6*cos(15*u))+.24*seated));
          b[`forearm${side}`].rotation.x=-.2-.45*flail;
          // Slide the heels out on landing, then tuck them under the hips.
          this.target.set(s*.076,.059+.014*seated,.205*seated*seated).multiplyScalar(h);
          this.orientation.setFromEuler(this.angles.set(-.83*seated,0,0));
          this.solve(b[`thigh${side}`],b[`shin${side}`],b[`foot${side}`],0,0,1,this.orientation);
          const brace=smoothstep(u,.34,.48)-smoothstep(u,.62,.8);
          if(brace>0){
            const arm=b[`upperArm${side}`], forearm=b[`forearm${side}`];
            this.flailing.copy(arm.quaternion);
            this.bent.copy(forearm.quaternion);
            this.grip(side,s*.19,.036,-.202);
            arm.quaternion.slerp(this.flailing,1-brace);
            forearm.quaternion.slerp(this.bent,1-brace);
            b[`hand${side}`].quaternion.slerp(identity,1-brace);
          }
        }
        break;
      }
    }
    if(input.clip==="smoke" || (input.clip==="wave" && input.seated)){
      p.y=.266*h;
      for(const side of sides){
        b[`thigh${side}`].rotation.x=-1.50;
        b[`shin${side}`].rotation.x=1.5;
      }
    }
    this.gaze(input);
    if(input.clip==="smoke"){
      const u=this.elapsed%6, raise=smoothstep(u,.5,1.85)-smoothstep(u,2.65,4);
      this.locate(b.head);
      this.temp.set(-.014,.006,.099).multiplyScalar(h)
        .applyQuaternion(this.frame.multiply(b.head.quaternion)).add(this.origin).divideScalar(h);
      const v=this.temp;
      this.grip("R",-.177+raise*(v.x+.177),.315+raise*(v.y-.315),.145+raise*(v.z-.145),.12*(1-raise),0,raise);
    }
  }

  private smoke(near:boolean){
    const u=this.elapsed%6, index=Math.floor(this.elapsed/6)*2+Number(u>=2.32);
    if(near && this.clip==="smoke" && u>=2 && u<2.62 && index!==this.lastPuff){
      this.lastPuff=index;
      const origin=this.rig.smokePuff();
      if(origin){
        let puff=this.puffs.find(p=>!p.sprite.visible);
        if(!puff){
          const sprite=new T.Sprite(smokeMaterial());
          sprite.raycast=()=>{};
          this.rig.root.add(sprite);
          puff={sprite,start:this.time,origin};
          this.puffs.push(puff);
        }
        puff.origin.copy(origin);
        puff.start=this.time;
        puff.sprite.visible=true;
      }
    }
    for(const {sprite,start,origin} of this.puffs){
      const age=(this.time-start)/1.8;
      sprite.visible=near && age<1;
      if(!sprite.visible)continue;
      sprite.position.copy(origin);
      sprite.position.y+=age*.29;
      sprite.position.x+=age*.065+.014*sin(age*7);
      this.rig.root.worldToLocal(sprite.position);
      sprite.scale.setScalar(.032+.135*age);
      sprite.material.opacity=.22*sin(Math.PI*age);
    }
  }

  dispose(){
    for(const {sprite} of this.puffs){
      sprite.removeFromParent();
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.puffs.length=0;
  }
}

import * as T from "three";
import { ResidentSurface } from "./residentSurface.ts";
import { tile, type Finish } from "./mordorOrcMaterials.ts";
import type { OrcVisual } from "./mordorOrcModels.ts";
import type { OrcProfile } from "../shared/mordorOrcs.ts";

export type OrcClip = "idle" | "walk" | "march" | "sharpen" | "haul" | "forge" |
  "guard" | "squabble" | "shove" | "look" | "snarl" | "stumble";

export interface OrcAnimInput {
  clip: OrcClip;
  /** Forward ground speed in metres per second. The caller moves the root. */
  speed?: number;
  /** Unit terrain normal in rig space. */
  groundNormal?: T.Vector3;
  /** Vertical correction at a point on the nominal contact plane, in metres. */
  groundOffset?: (point:T.Vector3)=>number;
  /** Face the pair with their roots. Sample both partners at the same progress. */
  shoveRole?: "push" | "recoil";
  shoveProgress?: number;
  lodTier?: 0 | 1 | 2;
  lookAt?: T.Vector3;
  lookAtSpace?: "world" | "local";
  /** 0 through 1, defaults to a three-second recovery. */
  stumbleProgress?: number;
}

const up=new T.Vector3(0,1,0);
const tau = Math.PI * 2;
const { sin, cos } = Math;
const { clamp, smoothstep } = T.MathUtils;
const sides = ["L", "R"] as const;
type Side = typeof sides[number];
const identity = new T.Quaternion();

export class OrcAnimator {
  private readonly rig: OrcVisual;
  private readonly profile: OrcProfile;
  private readonly height: number;
  private readonly blendSeconds: number;
  private readonly joints: T.Object3D[];
  private readonly from: T.Quaternion[];
  private readonly fromPosition = new T.Vector3();
  private readonly rest: T.Vector3;
  private clip?: OrcClip;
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
  private readonly props = new Map<OrcClip,T.Mesh>();
  private readonly weaponBind = new T.Quaternion();

  // Scratch space for two-link IK in rig space, independent of scene transforms.
  private readonly origin = new T.Vector3();
  private readonly frame = new T.Quaternion();
  private readonly axis = new T.Vector3();
  private readonly elbow = new T.Vector3();
  private readonly temp = new T.Vector3();
  private readonly inverse = new T.Quaternion();
  private readonly target = new T.Vector3();
  private readonly feet={L:new T.Vector3(),R:new T.Vector3()};
  private readonly fromFeet={L:new T.Vector3(),R:new T.Vector3()};
  private readonly ground=new T.Quaternion();
  private readonly orientation = new T.Quaternion();
  private readonly flailing = new T.Quaternion();
  private readonly bent = new T.Quaternion();
  private readonly angles = new T.Euler();

  constructor(rig:OrcVisual, profile:OrcProfile, blendSeconds = .3) {
    this.rig = rig;
    this.profile = profile;
    this.height = profile.appearance.height;
    this.blendSeconds = blendSeconds;
    this.rest = rig.bones.pelvis.position.clone();
    this.joints = rig.skeleton.bones;
    // Invert the baked shaft slope and lateral cant about the grip.
    this.weaponBind.setFromEuler(this.angles.set(-Math.atan(.36),0,
      profile.appearance.weapon==="spear"?-.15:-.61,"XYZ"));
    this.from = this.joints.map(j=>j.quaternion.clone());
    this.randomState = profile.seed + 1;
    this.random();
    this.nextBlink = 3+3*this.random();
  }

  get walkPhase(){ return this.phase; }
  get strideLength(){ return this.height*(this.clip==="haul"?.36:this.clip==="march"?.60:.52); }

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
  update(dt:number, input:OrcAnimInput):boolean {
    const {clip,lodTier=0,speed=0} = input;
    if(clip!==this.clip){
      this.joints.forEach((j,i)=>this.from[i].copy(j.quaternion));
      for(const side of sides)this.fromFeet[side].copy(this.feet[side]);
      this.fromPosition.copy(this.rig.bones.pelvis.position);
      this.blending = this.clip!==undefined && this.blendSeconds>0;
      this.elapsed = 0;
      this.clip = clip;
    }
    this.elapsed += dt;
    this.time += dt;
    if(clip==="walk" || clip==="march" || clip==="haul")
      this.phase = (this.phase + Math.max(0,speed)*dt/this.strideLength)%1;
    this.pending += dt;
    this.budget += dt;
    const interval = [0,1/18,1/8][lodTier];
    if(this.budget+1e-9 < interval)return false;
    this.budget = interval ? Math.max(0,this.budget-interval*Math.floor((this.budget+1e-9)/interval)) : 0;
    this.joints.forEach(j=>j.quaternion.identity());
    this.rig.bones.pelvis.position.copy(this.rest);
    const normal=input.groundNormal??up;
    this.ground.setFromUnitVectors(up,normal);
    // Leave enough leg reach for the downhill boot, including a long march step.
    this.rig.bones.pelvis.position.y-=this.height*.18*Math.hypot(normal.x,normal.z);
    this.pose(input);
    this.pending = 0;
    const blend = this.blending ? smoothstep(this.elapsed,0,this.blendSeconds) : 1;
    this.blending = blend<1;
    if(this.blending){
      this.joints.forEach((j,i)=>j.quaternion.slerp(this.from[i],1-blend));
      this.rig.bones.pelvis.position.lerp(this.fromPosition,1-blend);
      // Blend foot targets before IK so turns do not retain the previous slope.
      for(const side of sides)this.feet[side].lerp(this.fromFeet[side],1-blend);
      // When changing gait mid-stride, keep at least one supporting foot.
      if(clip!=="stumble"){
        const lift=Math.min(this.feet.L.y,this.feet.R.y);
        for(const side of sides)this.feet[side].y-=lift;
      }
    }
    for(const side of sides){
      const foot=this.feet[side];
      this.plant(side,foot.x,foot.y,foot.z,input.groundOffset);
    }
    this.blink();
    this.workProp(clip);
    if(clip==="forge")this.props.get(clip)!.quaternion.copy(this.ground);

    return true;
  }

  // One rigid draw for the active job. Use the rig's atlas and keep these
  // attachments local to the animation, independent of world persistence.
  private workProp(clip:OrcClip){
    for(const [job,mesh] of this.props)mesh.visible=job===clip;
    const drum=clip==="march" && this.profile.role==="drummer";
    if(this.props.has(clip) || (!drum && clip!=="haul" && clip!=="forge" && clip!=="sharpen"))return;
    const g=new ResidentSurface<string,Finish>(this.height/1000,["root"],tile);
    let parent:T.Object3D=this.rig.root;
    if(drum){
      parent=this.rig.bones.pelvis;
      g.rings("root",0x6a4431,"hide",12,[
        [-118,0,0,299],[-116,107,107,299],[-25,132,132,299],[52,132,132,299]]);
      g.rings("root",0xc4a16e,"hide",12,[[43,136,136,299],[58,136,136,299],[60,0,0,299]]);
      for(let i=0;i<8;i++){
        const a=i*tau/8;
        g.rod("root",0x39291c,"wrap",[113*sin(a),-112,299+113*cos(a)],
          [137*sin(a+.39),48,299+137*cos(a+.39)],5,5,4);
      }
      for(const s of [-1,1])g.rod("root",0x412f21,"hide",[s*114,34,237],[s*99,223,65],12,12,4);
    }else if(clip==="sharpen"){
      parent=this.rig.bones.handL;
      g.oval("root",0x756e62,"solid",[0,-18,26],[39,16,66],8,3);
    }else if(clip==="haul"){
      parent=this.rig.bones.chest;
      g.rings("root",0x806349,"wrap",10,[
        [-161,0,0,-151],[-134,135,91,-149],[-43,166,123,-158],
        [81,137,97,-142],[142,39,33,-143],[186,63,46,-138],[191,0,0,-138]
      ],(p,c,u)=>{p.y+=7*sin(3*u);c.multiplyScalar(.85+.13*cos(5*u));});
      g.rod("root",0x452f23,"hide",[0,134,-143],[0,153,-143],51,49,9);
      for(const s of [-1,1]){
        g.rod("root",0x4b3121,"hide",[s*98,53,-162],[s*114,124,15],18);
        g.rod("root",0x4b3121,"hide",[s*114,124,15],[s*129,-73,113],18);
      }
    }else{
      // Stump, waisted iron block and tapered horn. The billet sits under
      // the low point of the hammer arc, clear of the smith's left hand.
      g.rings("root",0x55392a,"hide",10,[
        [0,158,144,414],[34,144,133,414],[281,129,119,414],[283,0,0,414]]);
      g.rings("root",0x494749,"iron",8,[
        [275,145,95,414],[296,141,94,414],[327,78,55,414],[370,86,58,414],
        [407,179,73,414],[441,179,73,414],[444,0,0,414]
      ],(p)=>{p.x*=1.23-.23*Math.abs(p.x)/179;});
      g.rod("root",0x67625c,"iron",[-130,408,414],[-286,432,414],39,5,8);
      g.rod("root",0x965337,"iron",[-78,453,463],[118,453,346],11,9,6);
    }
    const mesh=new T.Mesh(g.build(),this.rig.lod0.material);
    mesh.name=clip+"-prop";
    parent.add(mesh);
    this.props.set(clip,mesh);
  }

  dispose(){
    for(const mesh of this.props.values()){
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.props.clear();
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

  private gaze(input:OrcAnimInput){
    const b=this.rig.bones;
    const t=this.time+this.profile.seed*2.39;
    let yaw=b.head.rotation.y, pitch=b.head.rotation.x;
    if(input.clip==="idle")yaw+=.32*sin(.68*t)*smoothstep(cos(.91*t),-.6,.5);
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
    const turn=this.yaw;
    const nod=this.pitch;
    b.neck.rotation.set(nod*.38,turn*.38,0,"YXZ");
    b.head.rotation.set(nod*.62,turn*.62,b.head.rotation.z,"YXZ");
  }

  // Targets in standing heights. The palm is below and ahead of the wrist.
  // Tilt from vertical toward +Z, then sweep around Y.
  private grip(side:Side,x:number,y:number,z:number,tilt=0,sweep=0){
    const b=this.rig.bones;
    this.orientation.setFromEuler(this.angles.set(tilt,sweep,0,"YXZ"));
    if(side==="R")this.orientation.multiply(this.weaponBind);
    this.target.set(x,y,z).sub(this.temp.set(0,-.042,.018).applyQuaternion(this.orientation))
      .multiplyScalar(this.height);
    this.solve(b[`upperArm${side}`],b[`forearm${side}`],b[`hand${side}`],
      side==="R"?-.75:.75,-1,-.65,this.orientation);
  }

  private foot(side:Side,z=0,lift=0,tilt=0){
    this.feet[side].set(z,lift,tilt);
  }

  private plant(side:Side,z:number,lift:number,tilt:number,offset:OrcAnimInput["groundOffset"]){
    const s=side==="L"?1:-1,b=this.rig.bones;
    this.target.set(s*.102,.062+lift,z).multiplyScalar(this.height).applyQuaternion(this.ground);
    if(offset){
      // A boot can straddle a change of slope. Support the heel, centre and
      // toe on the highest contact without cancelling the swing lift.
      const contact=(d:number)=>offset(this.temp.set(s*(.102+d*sin(.14)),0,z+d*cos(.14))
        .multiplyScalar(this.height).applyQuaternion(this.ground));
      this.target.y+=Math.max(contact(-.051),contact(.042),contact(.135));
    }
    this.orientation.setFromEuler(this.angles.set(tilt,s*.14,0,"YXZ")).premultiply(this.ground);
    this.solve(b[`thigh${side}`],b[`shin${side}`],b[`foot${side}`],s*.38,0,1,this.orientation);
  }

  private gait(clip:"march"|"walk"|"haul"){
    const b=this.rig.bones,h=this.height,c=tau*this.phase;
    const march=clip==="march",haul=clip==="haul";
    const roll=sin(c), step=cos(c), bounce=cos(2*c);
    b.pelvis.position.x=h*(haul?.031:.019)*roll;
    b.pelvis.position.y-=h*((march?.045:.054)+(march?.012:.009)*bounce);
    b.pelvis.rotation.y=-.08*step;
    b.spine.rotation.x+=(march?-.09:haul?.48:.12)+.034*bounce;
    b.chest.rotation.y=(haul?.13:.24)*step;
    b.chest.rotation.z=(march?.036:.081)*roll;
    b.head.rotation.x+=haul?-.31:-.052*bounce;
    for(const side of sides){
      const s=side==="L"?1:-1,u=(this.phase+(s===1?0:.5))%1;
      // Linear stance cancels root travel. Cubic swing matches velocity at both contacts.
      const swing=Math.max(0,2*u-1),lift=sin(Math.PI*swing)**2;
      this.foot(side,this.strideLength/h*(.25-u+smoothstep(swing,0,1)),
        (march?.089:haul?.033:.061)*lift,.36*lift*cos(Math.PI*swing));
      b[`shoulder${side}`].rotation.x=.12*s*step;
      b[`upperArm${side}`].rotation.x+=(march?.48:.37)*s*step;
      if(haul){
        // Hook both hands over the pack straps.
        this.grip(side,s*.145,.605+.014*s*roll,.24+.018*s*step,-.34,s*.2);
      }
    }
    if(march && this.profile.role==="drummer"){
      // One hammer beat per footfall. The drumhead rides on the pelvis.
      const lift=.5-.5*bounce;
      this.grip("L",.139,.512,.284);
      this.grip("R",-.162,.568+.17*lift,.045,1.57-.94*lift,.53);
    }else if(march)this.grip("R",-.206,.63-.016*bounce,.166,
      this.profile.appearance.weapon==="spear"?0:-.94,.12);
  }

  private shove(input:OrcAnimInput){
    const u=clamp(input.shoveProgress??this.elapsed/1.5,0,1);
    const b=this.rig.bones,p=b.pelvis.position,h=this.height;
    const reach=smoothstep(u,.13,.39)-smoothstep(u,.45,.79);
    const recoil=smoothstep(u,.34,.57)-smoothstep(u,.67,1);
    const back=input.shoveRole==="recoil";
    const beat=back?recoil:reach;
    p.z=h*(back?-.105:.061)*beat;
    p.y-=h*.034*beat;
    b.spine.rotation.x+=(back?-.33:.25)*beat;
    b.head.rotation.x-=.18*beat;
    this.rig.setJawOpen(.2+.65*beat);
    this.foot("L");
    if(back){
      const step=smoothstep(u,.34,.56)-smoothstep(u,.75,1);
      this.foot("R",-.19*step,.05*sin(Math.PI*step));
    }else this.foot("R");
    for(const side of sides){
      const s=side==="L"?1:-1;
      // Keep the weapon outside the partner's silhouette.
      this.grip(side,s*(.16+(back?.17:-.04)*beat),.58+.106*beat,
        .19+(back?-.13:.29)*beat,1.28,-1.84);
    }
  }

  private stumble(progress:number){
    const u=clamp(progress,0,1),b=this.rig.bones,h=this.height;
    const seated=smoothstep(u,.12,.46)-smoothstep(u,.61,1);
    const flail=sin(Math.PI*smoothstep(u,0,.48));
    const push=sin(Math.PI*smoothstep(u,.51,1));
    b.pelvis.position.y-=.358*h*seated;
    b.pelvis.position.z-=.148*h*seated;
    b.spine.rotation.x+=-.4*seated+.9*push+.23*flail;
    b.spine.rotation.z=.24*flail;
    for(const side of sides){
      const s=side==="L"?1:-1;
      const arm=b[`upperArm${side}`],forearm=b[`forearm${side}`];
      arm.rotation.set(.09+flail*sin(15*u)*s+.48*seated,0,s*(flail*(1.32+.6*cos(15*u))+.24*seated));
      forearm.rotation.x=-.2-.45*flail;
      this.foot(side,.21*seated*seated,.017*seated,-.78*seated);
      const brace=smoothstep(u,.34,.48)-smoothstep(u,.62,.8);
      if(brace>0){
        this.flailing.copy(arm.quaternion);
        this.bent.copy(forearm.quaternion);
        this.grip(side,s*.2,.046,-.21,1.51,-1.57);
        arm.quaternion.slerp(this.flailing,1-brace);
        forearm.quaternion.slerp(this.bent,1-brace);
        b[`hand${side}`].quaternion.slerp(identity,1-brace);
      }
    }
  }

  private pose(input:OrcAnimInput){
    const b=this.rig.bones,h=this.height,p=b.pelvis.position;
    const t=this.time+this.profile.seed*2.39, breath=sin(1.87*t), sway=sin(1.09*t);
    const spear=this.profile.appearance.weapon==="spear";
    b.spine.rotation.x=.033*breath;
    b.chest.rotation.x=.036*sin(1.87*t-.54);
    b.head.rotation.x=.026*sin(2*t);
    b.head.rotation.z=.027*sway;
    this.rig.setGrip(.5+.42*sin(3.2*t)*smoothstep(sway,-.6,.6));
    this.rig.setJawOpen(.046+.04*breath);
    for(const side of sides){
      const s=side==="L"?1:-1;
      b[`shoulder${side}`].rotation.z=s*.089*breath;
      b[`upperArm${side}`].rotation.set(.09+.04*sway,0,.05*s);
      b[`forearm${side}`].rotation.x=-.15+.04*breath;
    }
    const {clip}=input;
    if(clip==="walk"||clip==="march"||clip==="haul"){
      this.gait(clip);
    }else{
      p.y-=.014*h;
      switch(clip){
        case "idle":
          p.x=.023*h*sway;
          b.spine.rotation.x+=.086;
          b.spine.rotation.z=.057*sway;
          b.handR.rotation.z=.053*sin(3.2*t);
          break;
        case "guard":{
          const shift=smoothstep(sin(.69*t),.42,.96);
          p.x=h*(-.032+.056*shift);
          b.spine.rotation.z=.09-.11*shift;
          b.head.rotation.y=.73*sin(.53*t);
          if(spear){
            p.y-=.052*h;
            b.spine.rotation.x+=.18;
            this.grip("R",-.213,.325,.17);
          }else this.grip("R",-.215,.52,.18,-.41);
          break;
        }
        case "sharpen":{
          const u=this.elapsed%6;
          const inspect=smoothstep(u,3.9,4.6)-smoothstep(u,5.2,6);
          const draw=.09*sin(tau*u)*(1-inspect);
          p.y-=h*.171;
          p.z=-h*.074;
          b.spine.rotation.x+=.48-.36*inspect;
          b.head.rotation.x+=.32-.17*inspect;
          b.head.rotation.y=.23*sin(3*u)*inspect;
          // Left palm holds the stone under the edge.
          this.grip("L",.075,.346,.238,-.4);
          this.grip("R",-.164+draw,.398+.233*inspect,.238,1.57-.5*inspect,1.57);
          break;
        }
        case "forge":{
          const u=this.elapsed%1.36;
          const raise=smoothstep(u,.13,.91)-smoothstep(u,.97,1.28);
          b.spine.rotation.x+=.33-.41*raise;
          b.head.rotation.x+=.28;
          this.grip("L",.115,.471,.335);
          this.grip("R",-.098-.1*raise,.536+.399*raise,.153-.061*raise,
            1.57-1.96*raise,.29);
          break;
        }
        case "look":
          b.chest.rotation.y=.43*sin(1.62*t);
          b.head.rotation.y=.77*sin(1.62*t+.61);
          b.head.rotation.x+=.18*cos(2.7*t);
          break;
        case "snarl":
          p.y-=.038*h;
          b.spine.rotation.x+=.36;
          b.head.rotation.x-=.31;
          this.rig.setJawOpen(.85+.14*sin(9*t));
          this.grip("R",-.246,.797+.042*sway,.22,.17+.19*breath,-.51);
          break;
        case "squabble":{
          const beat=.5+.5*sin(5*t);
          b.spine.rotation.x+=.19+.11*beat;
          b.chest.rotation.y=.19*sway;
          b.head.rotation.x-=.24+.1*cos(5*t);
          this.rig.setJawOpen(.45+.38*sin(11*t));
          this.grip("L",.155+.11*sway,.55+.21*beat,.35-.09*beat,-.65);
          this.grip("R",-.24,.49+.18*(1-beat),.18,.69,-1.72);
          break;
        }
      }
      if(clip==="stumble")this.stumble(input.stumbleProgress??this.elapsed/3);
      else if(clip==="shove")this.shove(input);
      else for(const side of sides)this.foot(side);
    }
    this.gaze(input);
  }
}

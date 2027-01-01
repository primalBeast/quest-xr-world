import * as T from "three";
import { bag, bridge, deckHeight, footpaths, holes, homeWidth, inn, mill, SHIRE_X, SHIRE_Z, STREAM_Z, walks, BENCH_SEAT_TOP } from "../shared/shire.ts";
import { clearWalk } from "../shared/shireAvoid.ts";
import type { Obstacle } from "../shared/alienAvoidance.ts";
import { dry, drySegment, onDeck, type Height, type Point } from "../shared/shireFooting.ts";
import { courtyard, daytimeSpot, HOBBIT_TEMPLATE_ID, SHIRE_HOBBITS, type HobbitProfile, type HobbitProp } from "../shared/shireHobbits.ts";
import { applyPhysicalForce, type ForceInput } from "../shared/physics.ts";
import { BLAST_RADIUS } from "../shared/structure.ts";
import type { Vec3, WorldObject } from "../shared/schema.ts";
import { HobbitAnimator, type HobbitClip } from "./shireHobbitAnim.ts";
import { createHobbitRig, type HobbitVisual } from "./shireHobbitModels.ts";

type Node=Point & {links:Set<Node>};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const NO_OBSTACLES:Obstacle[]=[];
const {clamp,damp,smoothstep}=T.MathUtils;
const doors=[bag,...holes,inn,mill].map(h=>({
  id:h.id,x:h.x,z:h.z+(h===inn?4.1:h===mill?4.6:-.65)
}));
// Limit avoidance and knockback at the facades, including the deep inn wings.
const fronts=[bag,...holes].map(h=>({...h,width:homeWidth(h.id)*h.scale+.25,
  nx:Math.sin(h.yaw),nz:Math.cos(h.yaw)}));
function clearFront(x:number,z:number){
  if(Math.abs(x-inn.x)<11.7 && z>inn.z && z<inn.z+6)return Math.max(z,inn.z+(Math.abs(x-inn.x)>4.7?5.15:3.85));
  if(Math.abs(x-mill.x)<4.4 && z>mill.z && z<mill.z+4.3)return Math.max(z,mill.z+4.3);
  for(const h of fronts){
    const dx=x-h.x,dz=z-h.z;
    if(Math.abs(dx)>h.width+1 || Math.abs(dz)>2)continue;
    if(Math.abs(dx*h.nz-dz*h.nx)<h.width)return Math.min(z,h.z+(.45-dx*h.nx)/h.nz);
  }
  return z;
}
const party={x:-10,z:-15};
const stops=[...doors,party,{x:0,z:-53},{x:0,z:-71}];
const guests=[6,9,14,20,23,7,8,11,12,13,17,19,21,24,25,3];
const owls=[6,9,14,22];
// Preserve the exact knots where lanes meet, sampling the same curves as laneMask.
export class Lanes {
  nodes=new Map<string,Node>();
  constructor(readonly height:Height,readonly span:boolean,readonly obstacles:Obstacle[]=[]){
    const trace=(line:number[][])=>{
      const [x,z]=line.at(-1)!;
      // A doorstep may end between knots. Find its lane before adding the spur.
      const lane=this.nodes.size?this.nearest({x,z}):undefined;
      const curve=new T.CatmullRomCurve3(line.map(([x,z])=>new T.Vector3(x,0,z)));
      let last:Node|undefined;
      for(const p of curve.getPoints((line.length-1)*12)){
        if(Math.abs(p.z-STREAM_Z)<=8 && Math.abs(p.x)<2)p.x=0;
        const n=this.node(p);
        if(last)this.join(last,n);
        last=n;
      }
      if(lane && last && distance(lane,last)<2)this.join(last,lane);
    };
    walks.forEach(trace);
    footpaths.forEach(trace);
    this.join(this.node({x:7,z:-15}),this.node({x:6,z:-17}));
    const attach=(p:Point,from=this.nearest(p))=>this.join(from,this.node(p));
    for(const d of doors)attach(d);
    attach(party,this.node({x:-6,z:-28}));
    attach(party,this.node({x:6,z:-17}));
    for(const p of SHIRE_HOBBITS){
      const spot=daytimeSpot(p);
      if(p.role==="gardener"){
        const d=doors.find(d=>d.id===p.homeId)!;
        // Approach from the path beyond the pickets, inside the washing line.
        const a=spot.bedYaw!,depth=spot.flowers?3.2:4.52;
        const path=this.nearest({x:d.x+depth*Math.sin(a),z:d.z+.65+depth*Math.cos(a)});
        if(spot.flowers)attach(spot,path);
        else{
          const corner=this.node({x:spot.x+.24*Math.sin(a),z:spot.z+.24*Math.cos(a)});
          this.join(path,corner);
          attach(spot,corner);
        }
      }else if(p.role==="bench-smoker"){
        if(p.seed===10)attach(spot,this.node(party));
        else attach(spot);
      }
    }
    // Approach along the paving behind the bench, then turn before the posts.
    const entry=this.node({x:-6,z:-74}),aisle=this.node({x:-9.65,z:-75.2});
    const corner=this.node({x:-10.7,z:-74.6});
    this.join(entry,aisle);
    this.join(aisle,corner);
    for(const [i] of guests.entries()){
      const p=courtyard(i);
      attach(p,p.x< -10.5?corner:p.x< -8?aisle:entry);
    }

    // A longer way round the west end also works after losing the bridge.
    const bypass=[[-6,-28],[-59,-46],[-59,-75],[-26,-75.25],[-16.4,-75.25],[-15.8,-74.6],[-10.7,-74.6]];
    let prev:Node|undefined;
    for(const [x,z] of bypass){
      const n=this.node({x,z});
      if(prev)this.join(prev,n);
      prev=n;
    }
    // Filter once per terrain/bridge revision, including spurs and shortcuts.
    for(const [key,n] of this.nodes){
      if(!dry(n.x,n.z,height,span)){
        for(const other of n.links)other.links.delete(n);
        this.nodes.delete(key);
        continue;
      }
      for(const other of n.links){
        if((n.x<other.x || n.x===other.x && n.z<other.z) && !drySegment(n,other,height,span)){
          n.links.delete(other);
          other.links.delete(n);
        }
      }
    }
    for(const [key,n] of this.nodes)if(!n.links.size)this.nodes.delete(key);
  }
  node(p:Point){
    const key=Math.round(p.x*10000)+","+Math.round(p.z*10000);
    let n=this.nodes.get(key);
    if(!n)this.nodes.set(key,n={x:p.x,z:p.z,links:new Set()});
    return n;
  }
  join(a:Node,b:Node){
    if(a!==b){a.links.add(b);b.links.add(a);}
  }
  nearest(p:Point,accept?:(n:Node)=>boolean){
    let best!:Node,d=Infinity;
    for(const n of this.nodes.values()){
      const r=distance(n,p);
      if(r<d && (!accept || accept(n))){best=n;d=r;}
    }
    return best;
  }
  // A* only when a destination changes. Routes are consumed from the end.
  route(p:Point,dest:Point){
    const nearest=this.nearest(p);
    const start=drySegment(p,nearest,this.height,this.span)?nearest:
      this.nearest(p,n=>drySegment(p,n,this.height,this.span));
    if(!start)return [];
    const goal=this.nearest(dest);
    const open=new Set([start]),cost=new Map([[start,0]]),parent=new Map<Node,Node>();
    while(open.size){
      let n!:Node,min=Infinity;
      for(const candidate of open){
        const f=cost.get(candidate)!+distance(candidate,goal);
        if(f<min){min=f;n=candidate;}
      }
      if(n===goal){
        const path=[goal];
        while(n!==start){n=parent.get(n)!;path.push(n);}
        return path;
      }
      open.delete(n);
      for(const next of n.links){
        const c=cost.get(n)!+distance(n,next);
        if(c>=(cost.get(next)??Infinity))continue;
        cost.set(next,c);parent.set(next,n);open.add(next);
      }
    }
    return []; // Terrain edits can isolate a lane. Never cut across water.
  }
}

type Phase="day"|"dusk"|"night";
export function shirePhase(sunAltitude:number):Phase{
  return sunAltitude>6?"day":sunAltitude< -6?"night":"dusk";
}
const chores:HobbitClip[]=["dig","weed","idle","water","wheelbarrow","idle"];
class Resident {
  root=new T.Group();
  rig?:HobbitVisual;
  animator?:HobbitAnimator;
  fadeMaterial?:T.Material;
  material?:T.Material;
  pos:Point;
  feet?:Point;
  offset=new T.Vector2();
  velocity=new T.Vector2();
  path:Node[]=[];
  phase?:Phase;
  activity:"home"|"roam"|"work"|"seat"|"gather"="roam";
  yaw:number;
  facing=0;
  elapsed=0;
  bumpCooldown=0;
  trip=0;
  opacity=1;
  lift=0;
  seated=false;
  bench=false;
  get seatIgnore(){return this.seated || this.activity==="seat" ? daytimeSpot(this.profile).seatId ?? "" : "";}
  visitor?:Point;
  wave=0;
  cooldown=0;
  approach=false;
  passingSide=0;
  stumble=0;
  held=false;
  chat=0;
  partner?:Resident;
  nextChat=0;
  active=false;
  clip:HobbitClip="idle";
  readonly garden?:{yaw:number,flowers:boolean};
  constructor(public object:WorldObject,readonly profile:HobbitProfile){
    this.root.userData.objectId=object.id;
    this.root.visible=false;
    // Three raycasts recurse through hidden LODs unless propagation is stopped.
    this.root.raycast=()=>this.root.visible;
    this.pos={x:object.position.x-SHIRE_X,z:object.position.z-SHIRE_Z};
    this.yaw=2*Math.atan2(object.rotation.y,object.rotation.w);
    if(profile.role==="gardener"){
      const spot=daytimeSpot(profile),yaw=spot.bedYaw!;
      this.garden={yaw,flowers:!!spot.flowers};
      // Start legacy saves clear of the crops without rewriting saved anchors.
      const bed=profile.favoriteSpot;
      if(Math.hypot(this.pos.x-bed.x+.85*Math.sin(yaw),this.pos.z-bed.z+.85*Math.cos(yaw))<.01){
        this.pos={x:spot.x,z:spot.z};
        this.yaw=spot.yaw;
      }
    }
  }
  dispose(){
    this.endChat();
    this.animator?.dispose();
    this.fadeMaterial?.dispose();
    this.rig?.dispose();
    this.root.removeFromParent();
  }
  endChat(){
    if(this.partner)this.partner.partner=undefined;
    this.partner=undefined;
  }
  plan(phase:Phase,lanes:Lanes){
    this.visitor=undefined;
    this.phase=phase;
    this.endChat();
    this.elapsed=0;
    const p=this.profile,i=p.seed;
    let target=daytimeSpot(p);
    if(phase==="day"){
      if(p.role==="villager" || p.role==="wanderer"){
        this.activity="roam";
        const stop=stops[(i*7+this.trip++*5)%stops.length];
        this.path=lanes.route(this.pos,stop);
        return;
      }
      this.activity=p.role==="gardener"?"work":p.role==="bench-smoker"?"seat":"gather";
    }else if(phase==="night"?!owls.includes(i):!guests.includes(i)&&i!==22){
      this.activity="home";
      this.path=lanes.route(this.pos,doors.find(d=>d.id===p.homeId)!);
      return;
    }else if(i===22)this.activity="seat";
    else{
      this.activity="gather";
      target=courtyard(guests.indexOf(i));
      if(phase==="night" && i===14)target.yaw=Math.PI/2;
    }
    this.facing=target.yaw;
    this.path=lanes.route(this.pos,target);
  }
  private limitWorkOffset(){
    if(!this.garden || this.path.length || this.activity!=="work")return;
    const {yaw,flowers}=this.garden,nx=Math.sin(yaw),nz=Math.cos(yaw);
    const side=clamp(this.offset.x*nz-this.offset.y*nx,flowers?-.48:-.52,flowers?.09:.48);
    const out=clamp(this.offset.x*nx+this.offset.y*nz,-.035,flowers?.55:.38);
    this.offset.set(side*nz+out*nx,out*nz-side*nx);
  }
  impulse(v:Vec3){
    this.endChat();
    this.visitor=undefined;
    this.wave=0;
    this.seated=false;
    this.clip="stumble";
    this.stumble=2.5;
    this.bumpCooldown=5;
    this.velocity.set(v.x,v.z).multiplyScalar(2).clampLength(1.1,3.2);
    if(this.velocity.lengthSq()===0)this.velocity.set(-Math.sin(this.yaw),-Math.cos(this.yaw));
    this.yaw=Math.atan2(-this.velocity.x,-this.velocity.y);
  }
  tick(dt:number,phase:Phase,eye:Point,others:Resident[],lanes:Lanes){
    if(this.phase!==phase)this.plan(phase,lanes);
    const p=this.profile,i=p.seed;
    const dx=eye.x-this.pos.x,dz=eye.z-this.pos.z,d=Math.hypot(dx,dz);
    this.cooldown-=dt;this.wave-=dt;this.nextChat-=dt;
    const close=d<5.5 && dx*Math.sin(this.yaw)+dz*Math.cos(this.yaw)>.25*d;
    if(close && !this.approach && this.cooldown<=0 && this.stumble<=0 && this.opacity===1){
      this.wave=1.55;this.cooldown=16;
    }
    this.approach=close;
    if(this.stumble>0){
      this.stumble=Math.max(0,this.stumble-dt);
      this.offset.addScaledVector(this.velocity,dt).clampLength(0,1.15);
      this.limitWorkOffset();
      this.velocity.multiplyScalar(Math.exp(-3*dt));
      this.clip="stumble";
      return 0;
    }
    while(this.path.length && distance(this.pos,this.path.at(-1)!)<1e-6)this.path.pop();
    const walking=this.path.length>0;
    const indoors=!walking && this.activity==="home";
    this.opacity=clamp(this.opacity+(indoors?-dt:dt)*1.4,0,1);
    if(!this.opacity)return 0;
    this.seated=!walking && this.activity==="seat" && this.bench;
    let ox=0,oz=0;
    if(!this.seated && !indoors && d<2.2){
      this.passingSide ||= dx*Math.cos(this.yaw)-dz*Math.sin(this.yaw)>0?-1:1;
      const amount=1-smoothstep(d,.45,2.2);
      ox=amount*(this.passingSide*Math.cos(this.yaw)-.4*dx);
      oz=amount*(-this.passingSide*Math.sin(this.yaw)-.4*dz);
    }else this.passingSide=0;
    if(walking)for(const other of others){
      if(other===this || !other.active || !other.opacity)continue;
      const x=other.pos.x-this.pos.x,z=other.pos.z-this.pos.z,r=Math.hypot(x,z);
      if(r<1.25){
        const side=(i<other.profile.seed?1:-1)*(.95-.75*r);
        if(Math.abs(Math.sin(this.yaw))>.7)oz+=side;else ox+=side;
      }
      if(!this.partner && !other.partner && this.activity==="roam" && other.activity==="roam" &&
        this.nextChat<=0 && other.nextChat<=0 && !other.stumble && r>.85 && r<1.6 && Math.abs(this.pos.z-STREAM_Z)>9){
        this.partner=other;other.partner=this;
        this.chat=other.chat=5+i%4;
        this.nextChat=other.nextChat=30;
      }
    }
    this.offset.set(damp(this.offset.x,clamp(ox,-1,1),5,dt),damp(this.offset.y,clamp(oz,-1,1),5,dt));
    let speed=0,yaw=this.yaw;
    if(this.visitor && (this.chat-=dt)<=0)this.visitor=undefined;
    if(this.visitor){
      yaw=Math.atan2(this.visitor.x-this.pos.x,this.visitor.z-this.pos.z);
      this.clip=this.chat>3.5?"wave":"chat";
    }else if(this.wave>0)this.clip="wave";
    else if(this.partner){
      const q=this.partner.pos;
      this.clip="chat";yaw=Math.atan2(q.x-this.pos.x,q.z-this.pos.z);
      if((this.chat-=dt)<=0 || !this.partner.active)this.endChat();
    }else if(walking){
      const n=this.path.at(-1)!;
      yaw=Math.atan2(n.x-this.pos.x,n.z-this.pos.z);
      speed=Math.min(distance(this.pos,n)/dt,.86+.065*(i%5));
      const x=this.pos.x+speed*dt*Math.sin(yaw),z=this.pos.z+speed*dt*Math.cos(yaw);
      // A frame advances at most 11.2 cm. Recheck the actual step in case
      // terrain changed underneath a previously approved route.
      if(!dry(x,z,lanes.height,lanes.span) || !clearWalk(this.pos.x,this.pos.z,x,z,lanes.obstacles,this.seatIgnore)){
        this.phase=undefined;
        this.clip="idle";
        return 0;
      }
      this.pos.x=x;this.pos.z=z;
      this.clip="walk";
    }else{
      this.elapsed+=dt;
      this.clip="idle";
      if(this.activity==="roam"){
        if(this.elapsed>2+i%4)this.plan(phase,lanes);
      }else if(!indoors){
        yaw=this.facing;
        if(this.seated)this.clip="smoke";
        else if(this.activity==="work"){
          const t=this.elapsed/(4.4+i%3)+i;
          this.clip=chores[Math.floor(t)%chores.length];
          // Turn during the pause before the long handles and wheel appear.
          const stage=t%chores.length;
          if(stage>=3.82 && stage<5){
            yaw=this.garden!.yaw+(this.garden!.flowers?0:-Math.PI/2);
            if(stage<4 || Math.cos(yaw-this.yaw)<.97)this.clip="idle";
            else{
              const u=stage-4;
              this.offset.set(Math.sin(yaw),Math.cos(yaw)).multiplyScalar(.35*Math.sin(Math.PI*u));
              speed=.35*Math.PI*Math.abs(Math.cos(Math.PI*u))/(4.4+i%3);
            }
          }else if(Math.cos(yaw-this.yaw)<.95)this.clip="idle";
        }else this.clip=(Math.floor(this.elapsed/5)+i)%3?"chat":"idle";
      }
    }
    this.limitWorkOffset();
    this.yaw+=Math.atan2(Math.sin(yaw-this.yaw),Math.cos(yaw-this.yaw))*(1-Math.exp(-7*dt));
    return speed;
  }
  render(dt:number,d:number,head:T.Vector3,speed:number){
    if(!this.rig){
      this.rig=createHobbitRig(this.profile);
      this.rig.nameplate.raycast=()=>{};
      for(const mesh of [this.rig.lod0,this.rig.lod1,this.rig.lod2]){
        const raycast=mesh.raycast.bind(mesh);
        mesh.raycast=(ray,hits)=>{if(mesh.visible)raycast(ray,hits);};
      }
      this.root.add(this.rig.root);
      this.material=this.rig.lod0.material as T.Material;
      this.animator=new HobbitAnimator(this.rig,this.profile);
    }
    const rig=this.rig,tier=d<15?0:d<45?1:2;
    const prop:HobbitProp=this.clip==="smoke"?"pipe":this.clip==="water"?"watering-can":
      this.clip==="dig"?(this.profile.appearance.prop==="trowel"?"trowel":"hoe"):
      this.clip==="wheelbarrow"?"wheelbarrow":this.clip==="walk"&&this.activity==="roam"?this.profile.appearance.prop:"none";
    rig.setLod(tier);
    rig.setPropVisible(tier?"none":prop);
    rig.updateNameplate(d);
    if(this.opacity<1){
      if(!this.fadeMaterial){
        this.fadeMaterial=this.material!.clone();
        this.fadeMaterial.transparent=true;
      }
      this.fadeMaterial.opacity=this.opacity;
      rig.nameplate.material.opacity*=this.opacity;
    }
    rig.lod0.material=rig.lod1.material=rig.lod2.material=this.opacity<1?this.fadeMaterial!:this.material!;
    this.animator!.update(dt,{clip:this.clip,seated:this.seated,lodTier:tier,speed,lookAt:d<8?head:undefined,stumbleProgress:1-this.stumble/2.5});
  }
}

export class ShireHobbits {
  readonly group=new T.Group();
  private residents=new Map<string,Resident>();
  private list:Resident[]=[];
  private frusta=[new T.Frustum(),new T.Frustum()];
  private matrix=new T.Matrix4();
  private bounds=new T.Sphere(new T.Vector3(),1.4);
  private lanes?:Lanes;
  private obstacles:Obstacle[]=[];
  private span=false;
  private porch=false;
  private world?:string;

  sync(objects:WorldObject[],world?:string){
    const live=new Set<string>();
    const oldSpan=this.span;
    this.span=this.porch=false;
    for(const o of objects){
      if(o.props.destroyed)continue;
      if(o.id===bridge.id)this.span=true;
      if(o.id===inn.id)this.porch=true;
      if(o.templateId!==HOBBIT_TEMPLATE_ID)continue;
      const profile=SHIRE_HOBBITS[Number(o.props.hobbitIndex)];
      if(!profile)continue;
      live.add(o.id);
      const old=this.residents.get(o.id);
      if(old && this.world===world && old.profile===profile && !distance(old.object.position,o.position)){
        old.object=o;
        continue;
      }
      old?.dispose();
      const r=new Resident(o,profile);
      this.residents.set(o.id,r);
      this.group.add(r.root);
    }
    for(const [id,r] of this.residents)if(!live.has(id)){
      r.dispose();this.residents.delete(id);
    }
    if(oldSpan!==this.span || world!==this.world)this.lanes=undefined;
    this.world=world;
    this.list=[...this.residents.values()];
    for(const r of this.list)if(r.profile.role==="bench-smoker"){
      const spot=daytimeSpot(r.profile);
      const bench=objects.find(o=>o.id===spot.seatId && !o.props.destroyed);
      r.bench=!!bench && Math.hypot(bench.position.x-SHIRE_X-spot.x,bench.position.z-SHIRE_Z-spot.z)<.2;
    }
  }

  greetVisitor(p:Point){
    for(const r of this.list){
      if(!r.active || r.opacity<1 || r.held || r.stumble || r.partner || r.nextChat>0 ||
        r.activity!=="roam" || r.phase!=="day")continue;
      const q=r.feet??r.pos,d=distance(p,q);
      if(d<.95 || d>3)continue;
      r.visitor={...p};
      r.chat=5.6;
      r.nextChat=30;
      return r.root;
    }
  }

  root(id:string){return this.residents.get(id)?.root;}
  applyImpulse(id:string,v:Vec3){this.residents.get(id)?.impulse(v);}
  hit(id:string,input:ForceInput){
    const r=this.residents.get(id);
    if(!r)return;
    const result=applyPhysicalForce({...r.object,props:{...r.object.props}},input);
    if(input.force>0)this.applyImpulse(id,result.impulse);
    return result;
  }
  explode(point:Vec3,direct:string|null,origin:Point){
    for(const r of this.list){
      if(!r.active || !r.opacity)continue;
      const p=r.root.position;
      const direction={x:p.x+origin.x-point.x,y:p.y+.5-point.y,z:p.z+origin.z-point.z};
      const d=r.object.id===direct?0:Math.hypot(direction.x,direction.y,direction.z);
      if(d<BLAST_RADIUS)this.hit(r.object.id,{kind:"blast",force:82*(1-d/BLAST_RADIUS),direction});
    }
  }

  update(dt:number,sunAltitude:number,head:T.Vector3,height:(x:number,z:number)=>number,
    camera:T.Camera,origin:Point,held:(id:string)=>boolean=()=>false,xrRig?:T.Object3D,terrainChanged=false,obstacles:Obstacle[]=NO_OBSTACLES){
    if(terrainChanged || obstacles!==this.obstacles)this.lanes=undefined;
    this.obstacles=obstacles;
    if(!this.list.length)return;
    const eye={x:head.x+origin.x-SHIRE_X,z:head.z+origin.z-SHIRE_Z};
    const phase=shirePhase(sunAltitude);
    dt=clamp(dt,.0001,.1);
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
    for(const r of this.list){
      const root=r.root,id=r.object.id;
      const grabbed=held(id);
      if(grabbed || r.held){
        const grip={x:root.position.x+origin.x-SHIRE_X,z:root.position.z+origin.z-SHIRE_Z};
        const last=r.feet??r.pos;
        if(drySegment(last,grip,height,this.span)){
          r.feet=grip;
          r.pos={...grip};
        }else{
          r.pos={...last};
          root.position.x=last.x+SHIRE_X-origin.x;
          root.position.z=last.z+SHIRE_Z-origin.z;
        }
        r.offset.set(0,0);
        if(grabbed && dry(r.pos.x,r.pos.z,height,this.span)){
          const {x,z}=r.pos;
          const floor=this.span && onDeck(x,z)?bridge.y+deckHeight(z-STREAM_Z):height(x+SHIRE_X,z+SHIRE_Z);
          root.position.y=Math.max(root.position.y,floor);
          if(!r.held)r.impulse({x:0,y:1,z:0});
          r.held=true;
          r.stumble=Math.max(1.55,r.stumble-dt);
          if(r.rig)r.render(dt,head.distanceTo(root.position),head,0);
          continue;
        }
        r.held=false;
        r.phase=undefined;
        r.impulse({x:r.pos.x-eye.x,y:.2,z:r.pos.z-eye.z});
      }
      const d=distance(eye,r.pos);
      r.active=d<=120 && Math.hypot(d,head.y-(r.phase?root.position.y:r.object.position.y))<=120;
      if(!r.active){root.visible=false;r.endChat();continue;}
      if(!this.lanes){
        this.lanes=new Lanes(height,this.span,this.obstacles);
        for(const other of this.list)other.phase=undefined;
      }
      if(!this.lanes.nodes.size){root.visible=false;continue;}
      // Correct old saves, drops and removed support locally. Never rewrite anchors.
      if(!dry(r.pos.x,r.pos.z,height,this.span)){
        const n=this.lanes.nearest(r.pos,n=>!onDeck(n.x,n.z));
        if(!n){root.visible=false;continue;}
        r.pos={x:n.x,z:n.z};
        r.feet=undefined;
        r.offset.set(0,0);
        r.phase=undefined;
      }
      r.bumpCooldown-=dt;
      if(d<1.7 && r.bumpCooldown<=0 && r.opacity===1 && Math.abs(head.y-root.position.y)<2.5 &&
        Math.hypot(r.pos.x+r.offset.x-eye.x,r.pos.z+r.offset.y-eye.z)<.48)
        this.hit(id,{kind:"impact",force:34,direction:{x:r.pos.x-eye.x,y:.2,z:r.pos.z-eye.z}});
      const beforeX=r.pos.x,beforeZ=r.pos.z;
      const speed=r.tick(dt,phase,eye,this.list,this.lanes);
      if(!r.opacity){root.visible=false;continue;}
      let x=r.pos.x+r.offset.x;
      let z=clearFront(x,r.pos.z+r.offset.y);
      if(this.span && onDeck(r.pos.x,r.pos.z))x=clamp(x,-1.35,1.35);
      // All pose offsets (including stumble, recovery and tool motion) pass
      // through this guard after facade correction and before grounding.
      if((x!==r.pos.x || z!==r.pos.z) && !drySegment(r.pos,{x,z},height,this.span)){
        x=r.pos.x;z=r.pos.z;
        r.offset.set(0,0);
      }
      // A rapid offset change can cut a corner between two safe poses.
      // Retrace the previous checked offset before taking another step.
      if(r.feet && distance(r.feet,{x,z})>.25 && !drySegment(r.feet,{x,z},height,this.span)){
        x=r.pos.x=beforeX;z=r.pos.z=beforeZ;
        r.offset.set(0,0);
      }
      r.feet={x,z};
      const crossing=this.span && onDeck(x,z),span=z-STREAM_Z;
      const ground=height(x+SHIRE_X,z+SHIRE_Z);
      const porch=this.porch && Math.abs(x-inn.x)<11 && z>inn.z+3.5 && z<inn.z+7.25;
      const y=crossing?bridge.y+deckHeight(span):porch?Math.max(ground,inn.y+.24):ground;
      // Thigh underside sits about 0.083*height below the seated pelvis joint.
      const h=r.profile.appearance.height;
      const seat=r.seated ? BENCH_SEAT_TOP-(.266*h-.083*h) : 0;
      r.lift=r.rig?damp(r.lift,seat,13,dt):seat;
      // Slide forward so the knees clear the front plank and the shins hang in front.
      const forward=r.seated ? .16 : 0;
      root.position.set(x+SHIRE_X-origin.x+Math.sin(r.yaw)*forward,y+r.lift,z+SHIRE_Z-origin.z+Math.cos(r.yaw)*forward);
      root.rotation.set(0,r.yaw,0);
      this.bounds.center.copy(root.position).y+=.55;
      root.visible=views===0 || this.frusta[0].intersectsSphere(this.bounds) ||
        (views===2 && this.frusta[1].intersectsSphere(this.bounds));
      if(root.visible)r.render(dt,head.distanceTo(root.position),head,speed);
    }
  }
}

import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Weapon } from "./gravity.ts";
import type { Kick } from "./recoil.ts";

export const RELOAD_MS = 850;
const black=0x121b28, steel=0x576e83, silver=0xb8cad4, ivory=0xe2e6db, brass=0xe79b46;
const lamp = { Gravity:0x38ffce, Pulse:0x55cfff, Igniter:0xff6418, "Rocket Launcher":0xffbf3e };
const finish = new T.MeshStandardMaterial({vertexColors:true,metalness:.46,roughness:.36});
const lights = new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});

// Dimensions in mm. Positive depth runs down the controller's -Z aim axis.
// Merge each rigid assembly once and share its buffers across both hands.
class Assembly {
  pieces:T.BufferGeometry[]=[];
  add(g:T.BufferGeometry, colour:number, x:number,y:number,d:number, roll=0) {
    g.rotateZ(roll).translate(x,y,-d);
    g.deleteAttribute("uv");
    const c=new T.Color(colour);
    const rgb=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3) c.toArray(rgb,i);
    g.setAttribute("color",new T.BufferAttribute(rgb,3));
    this.pieces.push(g.index ? g.toNonIndexed() : g);
  }
  box(c:number,x:number,y:number,d:number,w:number,h:number,l:number, bevel=0,roll=0) {
    this.add(bevel ? new RoundedBoxGeometry(w,h,l,1,bevel) : new T.BoxGeometry(w,h,l),c,x,y,d,roll);
  }
  tube(c:number,d:number,r:number,l:number,x=0,y=0,front=r,n=16) {
    this.add(new T.CylinderGeometry(front,r,l,n).rotateX(-Math.PI/2),c,x,y,d);
  }
  radial(c:number,d:number,r:number,w:number,h:number,l:number,count:number,phase=0) {
    for(let i=0;i<count;i++) {
      const a=phase+i*Math.PI*2/count;
      this.box(c,r*Math.cos(a),r*Math.sin(a),d,w,h,l,0,a);
    }
  }
  mesh(name:string, lit=false) {
    const mesh=new T.Mesh(mergeGeometries(this.pieces),lit ? lights : finish);
    mesh.name=name;
    return mesh;
  }
}

function build(weapon:Weapon) {
  const model=new T.Group();
  model.scale.setScalar(.001);
  const shell=new Assembly(), glow=new Assembly(), moving=new Assembly();
  const colour=lamp[weapon];
  const launcher=weapon==="Rocket Launcher";
  const radius=launcher ? 64 : 42;
  // Rubber palm rest, milled collar and rear status gauge visible to the wearer.
  shell.add(new RoundedBoxGeometry(34,96,43,1,7).rotateX(-.22),black,0,-57,65);
  for(let i=0;i<5;i++) shell.box(steel,0,-46-i*10,63-i*2,36,3,36);
  shell.box(steel,0,-28,93,32,12,78,4);
  shell.tube(black,68,radius-10,78,0,0,radius);
  shell.tube(steel,49,radius-2,12);
  shell.tube(black,42,radius-5,5);
  shell.tube(steel,29,28,10);
  shell.tube(silver,23,24,4);
  shell.tube(black,20,22,4);
  shell.tube(steel,16,10,4,0,0,10,6);
  glow.tube(colour,13,6,3);
  glow.radial(colour,16,17,5,2.5,3,16);
  const gauge=new Assembly();
  gauge.box(brass,0,15,11,3,17,3);
  gauge.box(ivory,0,22,11,5,4,4);
  model.add(gauge.mesh("gauge"));
  shell.radial(silver,39,radius-10,4,4,6,8,Math.PI/8);
  shell.tube(steel,105,radius+3,12);
  glow.tube(colour,115,radius,7);
  shell.tube(black,140,radius+1,44);
  for(const side of [-1,1]) {
    shell.box(steel,side*(radius-4),0,84,12,32,49,4);
    for(let j=0;j<4;j++) shell.box(black,side*(radius+2),0,68+j*10,3,19,5);
  }

  if(weapon==="Gravity") {
    shell.tube(steel,190,35,70,0,0,26);
    shell.tube(black,235,25,32,0,0,18);
    glow.tube(colour,249,19,15,0,0,9);
    for(let j=0;j<5;j++) shell.tube(brass,169+j*10,37-j*1.3,5);
    moving.tube(black,138,48,29);
    moving.radial(brass,138,49,8,12,26,12);
    moving.radial(silver,136,49,6,5,15,12,.26);
    const claw=new Assembly(), emitter=new Assembly();
    claw.box(black,0,0,52,21,20,115,4);
    claw.box(ivory,8,0,47,15,25,106,5);
    claw.box(steel,0,0,125,15,15,60,2);
    claw.add(new T.CylinderGeometry(15,15,31,12),steel,0,0,0);
    for(const side of [-1,1]) claw.add(new T.CylinderGeometry(8,8,4,6),brass,0,side*16,0);
    claw.add(new RoundedBoxGeometry(16,22,64,1,4).rotateY(.34),ivory,-8,0,170);
    claw.box(black,-17,0,201,17,18,11);
    for(let i=0;i<3;i++) claw.box(steel,16,0,28+10*i,2,18,5);
    emitter.box(colour,-17,0,207,14,15,4);
    emitter.box(colour,8,0,124,3,7,39);
    const jaw=claw.mesh("jaw");
    jaw.add(emitter.mesh("contact",true));
    for(let i=0;i<3;i++){
      const pivot=new T.Group();
      pivot.rotation.z=i*2*Math.PI/3;
      const finger=jaw.clone();
      finger.name="jaw"+i;
      finger.position.set(55,0,-158);
      pivot.add(finger);
      model.add(pivot);
      const a=pivot.rotation.z;
      shell.box(steel,44*Math.cos(a),44*Math.sin(a),162,24,20,14,0,a);
    }
  } else if(weapon==="Pulse") {
    shell.box(black,0,0,212,70,60,169,8);
    shell.tube(steel,343,18,142);
    for(let i=0;i<5;i++) shell.tube(silver,314+i*13,22,6);
    shell.tube(black,397,26,32,0,0,21);
    glow.tube(colour,411,22,5);
    shell.tube(black,415,14,5);
    for(const s of [-1,1]) {
      shell.box(ivory,s*32,0,243,14,50,202,5);
      glow.box(colour,s*40,3,238,3,5,144);
      moving.box(steel,s*31,29,215,11,10,132,2);
      for(let j=0;j<6;j++) moving.box(black,s*19,40,170+13*j,10,4,7);
    }
    moving.box(ivory,0,33,219,55,14,160,4);
    moving.box(black,0,41,214,15,4,144);
    moving.box(steel,0,48,287,7,14,8);
    glow.box(colour,0,35,310,6,6,31);
  } else if(weapon==="Igniter") {
    shell.tube(black,198,36,108);
    shell.tube(brass,256,42,30,0,0,31);
    shell.tube(black,281,32,28,0,0,40);
    glow.tube(colour,294,41,6);
    shell.tube(black,299,31,6);
    glow.tube(colour,195,40,67);
    moving.radial(steel,201,44,11,12,82,10);
    moving.radial(brass,201,50,5,8,64,10);
    moving.tube(black,237,49,12);
    for(const s of [-1,1]) {
      shell.tube(0xaa3320,137,17,117,s*49,-27,17,12);
      for(const d of [84,174]) shell.tube(brass,d,19,10,s*49,-27);
      shell.tube(steel,71,13,16,s*49,-27);
      glow.tube(colour,61,7,5,s*49,-27);
    }
  } else {
    shell.tube(steel,203,64,96);
    shell.tube(black,232,76,27);
    shell.tube(black,319,17,164);
    shell.radial(0xc99039,178,65,8,29,56,8);
    shell.box(black,0,68,176,35,20,119,5);
    shell.tube(steel,173,17,104,0,86);
    glow.tube(colour,120,13,5,0,86);
    for(let i=0;i<3;i++){
      const a=i*2*Math.PI/3+Math.PI/2;
      const x=43*Math.cos(a),y=43*Math.sin(a);
      moving.tube(black,380,35,266,x,y);
      moving.tube(0x9aaba8,364,36,164,x,y);
      for(const d of [270,449,490]) moving.tube(steel,d,39,14,x,y);
      moving.tube(brass,473,36,11,x,y);
      moving.tube(black,512,30,21,x,y);
      moving.box(black,79*Math.cos(a),79*Math.sin(a),360,4,12,133,0,a);
      for(const d of [308,322,336]) moving.tube(steel,d,37,6,x,y);
    }
    moving.tube(steel,258,78,22);
    moving.radial(brass,258,79,7,12,18,12);
  }
  model.add(shell.mesh("housing"),glow.mesh("power",true),moving.mesh("mechanism"));
  return model;
}

const prototypes=new Map<Weapon,T.Group>();

export class WeaponModel extends T.Group {
  private mechanism:T.Object3D;
  private jaws:T.Object3D[];
  private gauge:T.Object3D;
  private activeAt=-Infinity;
  private opening=0;

  constructor(readonly weapon:Weapon) {
    super();
    this.name=weapon;
    if (!prototypes.has(weapon)) prototypes.set(weapon,build(weapon));
    const body=prototypes.get(weapon)!.clone();
    this.add(body);
    this.mechanism=body.getObjectByName("mechanism")!;
    this.gauge=body.getObjectByName("gauge")!;
    this.jaws=weapon==="Gravity" ? [0,1,2].map(i=>body.getObjectByName("jaw"+i)!) : [];
  }

  activate(kind:Kick,now:number) {
    if (kind===this.weapon || (kind==="launch" && this.weapon==="Gravity")) this.activeAt=now;
  }

  animate(dt:number,now:number,holding:boolean) {
    const elapsed=Math.max(0,now-this.activeAt);
    const m=this.mechanism;
    switch(this.weapon) {
      case "Gravity": {
        this.opening=T.MathUtils.damp(this.opening,holding ? 1 : 0,18,dt);
        // Open contacts line up with the three 44 mm tendril origins.
        for(const jaw of this.jaws) jaw.rotation.y=.10-.129*this.opening;
        this.gauge.rotation.z=1.9-3.8*this.opening;
        m.rotation.z+=dt*(.6+5*this.opening+7*Math.exp(-elapsed/140));
        break;
      }
      case "Pulse": {
        const t=Math.min(1,elapsed/195);
        this.gauge.rotation.z=1.9-3.8*t;
        m.position.z=36*Math.sin(Math.PI*Math.sqrt(t))*(1-t);
        break;
      }
      case "Igniter":
        this.gauge.rotation.z=1.9-3.8*Math.exp(-elapsed/260);
        m.rotation.z+=dt*(.85+22*Math.exp(-elapsed/260));
        m.position.z=12*Math.exp(-elapsed/120);
        break;
      case "Rocket Launcher": {
        const t=Math.min(1,elapsed/RELOAD_MS);
        this.gauge.rotation.z=1.9-3.8*t;
        m.position.z=t===1 ? 0 : 29*Math.sin(Math.PI*t);
        m.rotation.z=T.MathUtils.smoothstep(t,.12,.93)*Math.PI*2/3;
        break;
      }
    }
  }
}

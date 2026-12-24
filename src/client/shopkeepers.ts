import * as T from "three";
import { elf, Sculpt, type Uniform } from "./festiveFigures.ts";

const uniforms: (Uniform & {name:string})[] = [
  {name:"Cinnamon",cloth:"#ab1935",trim:"#174e3a",hair:"#98391b",light:"#ec8745"},
  {name:"Tinker",cloth:"#09543c",trim:"#b42125",hair:"#281621",light:"#663727"},
  {name:"Opal",cloth:"#204587",trim:"#138786",hair:"#d49d4a",light:"#ffe1a1"},
  {name:"Wick",cloth:"#772350",trim:"#3a2869",hair:"#51332d",light:"#965237"},
];
const milk="#ffedcb", brass="#f6b33a";
const models:T.Group[]=[];
const up=new T.Vector3(0,1,0);

function workbench(root:T.Group,index:number) {
  const work=new Sculpt(), tool=new Sculpt();
  if(index===0){
    work.add(new T.CylinderGeometry(.094,.079,.16,20),"#cb2532",[0,.08,0]);
    work.add(new T.TorusGeometry(.055,.014,6,16),milk,[-.098,.087,0]);
    work.add(new T.TorusGeometry(.092,.007,6,20),milk,[0,.16,0],[Math.PI/2,0,0]);
    work.add(new T.CylinderGeometry(.086,.086,.006,20),"#58291d",[0,.161,0]);
    tool.add(new T.CylinderGeometry(.009,.009,.244,8),brass,[0,.122,0]);
    tool.oval(brass,[0,.014,0],[.018,.028,.01]);
    tool.finish(root).name="Spoon";
  } else if(index===1){
    work.box("#c52733",[0,.095,0],[.236,.19,.194]);
    work.box("#ed433a",[0,.177,0],[.25,.046,.207]);
    work.box(brass,[0,.103,0],[.039,.207,.214]);
    work.box(brass,[0,.103,0],[.255,.207,.033]);
    for(const s of [-1,1])
      work.add(new T.TorusGeometry(.036,.008,5,14).scale(1,.52,1),brass,[s*.034,.221,0],[0,0,s*.45]);
  } else if(index===2){
    work.oval("#14899d",[0,.096,0],[.096,.096,.096]);
    work.add(new T.TorusGeometry(.096,.005,6,24),brass,[0,.096,0],[Math.PI/2,0,0]);
    for(let j=0;j<10;j++){
      const a=j*Math.PI/5;
      work.oval(milk,[.091*Math.sin(a),.126,.091*Math.cos(a)],[.009,.011,.009]);
    }
    work.add(new T.CylinderGeometry(.027,.03,.031,10),brass,[0,.201,0]);
    work.add(new T.TorusGeometry(.019,.004,5,12),brass,[0,.231,0]);
    tool.oval(milk,[0,0,0],[.027,.065,.062]);
    tool.finish(root).name="Cloth";
  } else {
    work.add(new T.CylinderGeometry(.067,.067,.176,16),milk,[0,.088,0]);
    work.add(new T.CylinderGeometry(.083,.087,.033,16),brass,[0,.018,0]);
    work.box("#2f2017",[0,.185,0],[.006,.031,.006]);
    tool.add(new T.CylinderGeometry(.009,.012,.218,8),"#bd7936",[0,.109,0]);
    tool.finish(root).name="Taper";
    const fire=new Sculpt();
    fire.add(new T.ConeGeometry(.022,.076,8),"#ff9824",[0,.038,0]);
    fire.oval("#fff9a7",[0,.02,.009],[.014,.022,.014]);
    const flame=fire.finish(root,[0,0,0],true);
    flame.name="Wick flame";
    const ember=flame.clone();
    ember.name="Taper flame";
    root.add(ember);
  }
  work.finish(root).name="Work";
}

function build(index:number) {
  const profile=uniforms[index];
  const root=new T.Group();
  root.name=profile.name;
  for(const far of [false,true]) {
    const body=elf(index%2===1,far,profile);
    body.name=far?"Distant":"Near";
    body.scale.setScalar(1.12);
    body.position.set(0,.32,.243);
    body.children.find(part=>part.userData.anim)!.name="Head";
    if(far) body.children.forEach(part=>part.castShadow=false);
    root.add(body);
  }
  for(const side of [-1,1]){
    const upper=new Sculpt(),lower=new Sculpt();
    upper.add(new T.CylinderGeometry(.065,.087,.25,10),profile.cloth,[0,.125,0]);
    upper.oval(profile.cloth,[0,0,0],[.087,.087,.087]);
    lower.add(new T.CylinderGeometry(.052,.068,.25,10),profile.cloth,[0,.125,0]);
    lower.oval(profile.cloth,[0,0,0],[.067,.067,.067]);
    lower.oval(milk,[0,.174,0],[.072,.04,.072]);
    lower.oval(profile.trim,[0,.25,0],[.06,.076,.062]);
    lower.oval(profile.trim,[-.048*side,.244,.024],[.029,.046,.03]);
    upper.finish(root).name="Sleeve"+side;
    lower.finish(root).name="Mitten"+side;
  }
  workbench(root,index);
  return root;
}

// Solve the elbow in the plane of the wrist and an outward, downward bend.
function arm(root:T.Group,side:number) {
  const upper=root.getObjectByName("Sleeve"+side)!;
  const lower=root.getObjectByName("Mitten"+side)!;
  const shoulder=upper.position.set(side*.151,1.033,.243);
  const direction=new T.Vector3(), bend=new T.Vector3();
  return (x:number,y:number,z:number)=>{
    direction.set(x,y,z).sub(shoulder);
    const length=direction.length();
    direction.normalize();
    bend.set(side,-.88,0);
    bend.addScaledVector(direction,-bend.dot(direction)).normalize();
    const height=Math.sqrt(Math.max(0,.25**2-(length/2)**2));
    lower.position.copy(shoulder).addScaledVector(direction,length/2).addScaledVector(bend,height);
    upper.quaternion.setFromUnitVectors(up,direction.subVectors(lower.position,shoulder).normalize());
    lower.quaternion.setFromUnitVectors(up,direction.set(x,y,z).sub(lower.position).normalize());
  };
}

type Tick=(time:number,dx:number,dz:number)=>void;
const workers=new WeakMap<T.Group,Tick>();

export function staffMarket(stall:T.Group,index:number){
  models[index]??=build(index);
  const root=models[index].clone();
  stall.add(root);
  const near=root.getObjectByName("Near")!, far=root.getObjectByName("Distant")!;
  const head=near.getObjectByName("Head")!, distantHead=far.getObjectByName("Head")!;
  const left=arm(root,-1),right=arm(root,1);
  const work=root.getObjectByName("Work")!;
  const spoon=root.getObjectByName("Spoon"),cloth=root.getObjectByName("Cloth");
  const taper=root.getObjectByName("Taper"),ember=root.getObjectByName("Taper flame"),flame=root.getObjectByName("Wick flame");
  const axis=new T.Vector3();
  let last=-Infinity;
  const tick:Tick=(time,dx,dz)=>{
    const range=Math.hypot(dx,dz);
    root.visible=range<45;
    if(!root.visible || !stall.visible) return;
    near.visible=range<12;
    far.visible=!near.visible;
    if(far.visible && time-last<.1) return;
    last=time;
    const t=time*(1+index*.073)+index*1.87;
    const phase=(t%6)/6;
    const lift=Math.sin(phase*Math.PI)**4;
    // Turn to greet visitors on the counter side, then return attention to the task.
    // Cloning a booth can express a half-turn as rotations about X and Z.
    const q=stall.quaternion;
    const sin=2*(q.x*q.z+q.w*q.y),cos=1-2*(q.x*q.x+q.y*q.y);
    const forward=sin*dx+cos*dz;
    const look=forward>0 ? (1-T.MathUtils.smoothstep(range,2,5))*lift : 0;
    const yaw=T.MathUtils.clamp(Math.atan2(dx*cos-dz*sin,forward),-.69,.69);
    const face=near.visible ? head : distantHead;
    face.rotation.set(.32-.48*look+.04*Math.sin(t*2.2),.084*Math.sin(t)+look*yaw,.045*Math.cos(t*1.7),"YXZ");
    work.position.set(0,.945,.633);
    if(spoon){
      const angle=t*3.8;
      const x=.043*Math.sin(angle),z=.633+.043*Math.cos(angle);
      spoon.position.set(x,1.038,z);
      spoon.rotation.z=-.56;
      left(-.145,1.038,.626);
      right(x+.11,1.213,z);
    } else if(cloth){
      work.position.y+=.089+.055*Math.sin(t);
      work.rotation.y=t*1.7;
      const a=.82*Math.sin(t*3.5);
      cloth.position.set(.098*Math.cos(a),work.position.y+.096+.098*Math.sin(a),.65);
      left(-.13,work.position.y+.084,.628);
      right(cloth.position.x+.055,cloth.position.y,.65);
    } else if(taper && ember && flame){
      const reach=T.MathUtils.smoothstep(phase,.06,.31)*(1-T.MathUtils.smoothstep(phase,.41,.72));
      ember.position.set(.13*(1-reach),1.114+.135*(1-reach),.636);
      taper.position.copy(ember.position);
      axis.set(.165,-.142,0).normalize();
      taper.quaternion.setFromUnitVectors(up,axis);
      right(ember.position.x+.129,ember.position.y-.111,.636);
      left(-.125,1.036,.639);
      const lit=T.MathUtils.smoothstep(phase,.285,.334)*(1-T.MathUtils.smoothstep(phase,.89,.99));
      flame.position.set(0,1.14,.633);
      flame.scale.set(lit,lit*(1+.19*Math.sin(17*t)),lit);
      flame.visible=lit>.01;
      ember.scale.setScalar(.65+.07*Math.cos(t*21));
    } else {
      work.position.y+=lift*.17;
      work.position.z+=lift*.07;
      left(-.16,work.position.y+.095,work.position.z);
      right(.16,work.position.y+.095,work.position.z);
    }
  };
  workers.set(stall,tick);
  tick(0,0,0);
}

export function animateShopkeeper(stall:T.Group,time:number,playerX:number,playerZ:number){
  workers.get(stall)?.(time,playerX-stall.position.x,playerZ-stall.position.z);
}

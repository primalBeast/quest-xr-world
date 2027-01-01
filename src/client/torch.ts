import * as T from "three";
import { combustion } from "./hearth.ts";

// The handle follows the hand. The flame and embers rise in world space.
export class TorchModel extends T.Group {
  readonly weapon = "Torch";
  readonly flame = combustion();
  readonly light = new T.PointLight(0xffa251, 11, 18, 2);
  private readonly shaft=new T.Group();
  private readonly tip=new T.Group();
  private readonly sleeve=new T.Mesh(new T.CylinderGeometry(.016,.019,1,12),
    new T.MeshStandardMaterial({color:0x996333,metalness:.52,roughness:.38}));
  private thrust=0;
  private tapped=0;
  private touching:string|null=null;
  private readonly inverseHand = new T.Quaternion();

  constructor() {
    super();
    this.name = this.weapon;
    const shaft = this.shaft;
    shaft.add(this.sleeve,this.tip);
    this.sleeve.visible=false;
    const tip=this.tip;
    shaft.rotation.x = -.72;
    this.add(shaft);
    const wood = new T.MeshStandardMaterial({color:0x66331e, roughness:.85});
    const iron = new T.MeshStandardMaterial({color:0x393637, metalness:.55, roughness:.42});
    const brass = new T.MeshStandardMaterial({color:0xd99043, metalness:.45, roughness:.34});
    function band(y:number, top:number, base:number, length:number, material:T.Material) {
      const part=new T.Mesh(new T.CylinderGeometry(top,base,length,12),material);
      part.position.y=y;
      (y>.2 ? tip : shaft).add(part);
    }
    band(.085,.023,.015,.46,wood);
    band(-.14,.019,.016,.027,brass);
    band(.08,.022,.022,.021,iron);
    band(.27,.044,.022,.065,brass);
    band(.34,.062,.044,.086,iron);
    band(.375,.064,.063,.012,brass);
    band(.39,.051,.057,.024,new T.MeshBasicMaterial({color:0xff610e}));
    this.flame.position.y=.377;
    this.flame.scale.setScalar(.27);
    this.flame.geometry.instanceCount=24;
    tip.add(this.flame);
    this.light.position.y=.42;
    this.flame.add(this.light);
  }

  startThrust() {
    // A short WebXR selectstart/selectend pair still completes one stroke.
    this.tapped=.20;
  }

  reset() {
    this.tapped=this.thrust=0;
    this.touching=null;
    this.shaft.rotation.x=-.72;
    this.tip.position.y=0;
    this.sleeve.visible=false;
  }

  extend(dt:number,held:boolean,distance:number,id:string|null,above?:()=>string|null) {
    const active=this.tapped>0 || (held && this.thrust>0);
    this.tapped=Math.max(0,this.tapped-dt);
    this.thrust=T.MathUtils.clamp(this.thrust+(active?1:-1)*dt/.16,0,1);
    const tilt=T.MathUtils.smoothstep(this.thrust,0,.4);
    this.shaft.rotation.x=T.MathUtils.lerp(-.72,-Math.PI/2,tilt);
    const travel=.98*T.MathUtils.smoothstep(this.thrust,.4,1);
    // Stop the brass cup just short of the first solid surface.
    const length=Math.min(travel,Math.max(0,distance-.42));
    this.tip.position.y=length;
    this.sleeve.visible=length>0;
    this.sleeve.scale.y=length;
    this.sleeve.position.y=.27+length/2;
    let contact:string|null=null;
    if (active && tilt===1) {
      contact=distance<=length+.44 ? id : above?.() ?? null;
    }
    const ignition=contact && contact!==this.touching;
    this.touching=contact;
    return ignition;
  }

  animate(_dt:number,now:number,_holding:boolean) {
    const t=now/1000;
    this.flame.material.uniforms.seconds.value=t;
    this.flame.parent!.getWorldQuaternion(this.inverseHand);
    this.flame.quaternion.copy(this.inverseHand).invert();
    this.light.intensity=10+1.15*Math.sin(11*t)+.7*Math.sin(19.3*t);
  }
}

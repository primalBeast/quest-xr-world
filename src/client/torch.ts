import * as T from "three";
import { combustion } from "./hearth.ts";

// The handle follows the hand. The flame and embers rise in world space.
export class TorchModel extends T.Group {
  readonly weapon = "Torch";
  readonly flame = combustion();
  readonly light = new T.PointLight(0xffa251, 9, 8, 2);
  private readonly inverseHand = new T.Quaternion();

  constructor() {
    super();
    this.name = this.weapon;
    const shaft = new T.Group();
    shaft.rotation.x = -.72;
    this.add(shaft);
    const wood = new T.MeshStandardMaterial({color:0x66331e, roughness:.85});
    const iron = new T.MeshStandardMaterial({color:0x393637, metalness:.55, roughness:.42});
    const brass = new T.MeshStandardMaterial({color:0xd99043, metalness:.45, roughness:.34});
    function band(y:number, top:number, base:number, length:number, material:T.Material) {
      const part=new T.Mesh(new T.CylinderGeometry(top,base,length,12),material);
      part.position.y=y;
      shaft.add(part);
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
    shaft.add(this.flame);
    this.light.position.y=.49;
    shaft.add(this.light);
  }

  animate(_dt:number,now:number,_holding:boolean) {
    const t=now/1000;
    this.flame.material.uniforms.seconds.value=t;
    this.flame.parent!.getWorldQuaternion(this.inverseHand);
    this.flame.quaternion.copy(this.inverseHand).invert();
    this.light.intensity=10+1.15*Math.sin(11*t)+.7*Math.sin(19.3*t);
  }
}

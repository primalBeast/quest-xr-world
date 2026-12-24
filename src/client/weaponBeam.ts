import * as T from "three";

// Capture the shot in world space so a fast wrist turn cannot drag it off target.
export function weaponBeam(scene: T.Scene) {
  const group = new T.Group();
  group.name = "weapon-beam";
  group.visible = false;
  const cylinder = new T.CylinderGeometry(1, 1, 1, 8, 1, true);
  cylinder.rotateX(Math.PI / 2);
  const core = new T.Mesh(cylinder, new T.MeshBasicMaterial({color:0xffffff, transparent:true, depthWrite:false}));
  const halo = new T.Mesh(cylinder, new T.MeshBasicMaterial({
    transparent:true, blending:T.AdditiveBlending, depthWrite:false, side:T.DoubleSide
  }));
  const flare = new T.Mesh(new T.IcosahedronGeometry(1,1), halo.material);
  group.add(core, halo, flare);
  scene.add(group);
  const start = new T.Vector3();
  const axis = new T.Vector3(0,0,-1);
  let life = 0;

  function fire(origin:T.Vector3, direction:T.Vector3, distance:number, heat:boolean) {
    const muzzle = Math.min(distance * .5, heat ? .30 : .41);
    const length = distance - muzzle;
    start.copy(origin).addScaledVector(direction,muzzle);
    group.quaternion.setFromUnitVectors(axis,direction);
    core.position.z = halo.position.z = -length / 2;
    core.scale.set(.012,.012,length);
    halo.scale.set(.044,.044,length);
    flare.position.z = -length;
    halo.material.color.setHex(heat ? 0xff4909 : 0x159eff);
    core.material.color.setHex(heat ? 0xffed93 : 0xcaffff);
    life = .18;
  }

  function update(dt:number, offset:{x:number;z:number}) {
    group.visible = life > 0;
    if (!group.visible) return;
    group.position.set(start.x-offset.x,start.y,start.z-offset.z);
    core.material.opacity = Math.min(1, life * 12);
    halo.material.opacity = life * 3;
    flare.scale.setScalar(.08 + (.18-life)*.75);
    life -= dt;
  }

  function clear() { life = 0; group.visible = false; }
  return {fire, update, clear};
}

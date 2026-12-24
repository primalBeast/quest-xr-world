import { expect, it } from "vitest";
import { Mesh, Vector3 } from "three";
import { weapons } from "../src/client/gravity.ts";
import { RELOAD_MS, WeaponModel } from "../src/client/weaponModels.ts";

it.each(weapons)("shares %s geometry but keeps hand animations independent", weapon => {
  const left = new WeaponModel(weapon);
  const right = new WeaponModel(weapon);
  const part = (model: WeaponModel) => model.getObjectByName("mechanism") as Mesh;
  expect(part(left).geometry).toBe(part(right).geometry);
  left.activate(weapon,100);
  left.animate(.05,150,true);
  right.animate(.05,150,false);
  expect(left.getObjectByName("gauge")!.rotation.z).not.toBe(right.getObjectByName("gauge")!.rotation.z);
  expect(left.position.length()).toBe(0);
  expect(left.rotation.x).toBe(0);
  if (weapon==="Pulse" || weapon==="Rocket Launcher") {
    expect(part(left).position.z).toBeGreaterThan(0);
    expect(part(right).position.z).toBe(0);
  } else {
    expect(part(left).rotation.z).toBeGreaterThan(part(right).rotation.z);
  }
  let draws=0, triangles=0;
  left.traverse(node=>{
    if (node instanceof Mesh) {
      draws++;
      triangles+=node.geometry.attributes.position.count/3;
    }
  });
  expect(draws).toBeLessThanOrEqual(10);
  expect(triangles).toBeLessThan(5000);
});

it("opens Gravity contacts onto the tendril origins and closes them on release",()=>{
  const gun=new WeaponModel("Gravity");
  gun.animate(1,1000,true);
  for(let i=0;i<3;i++) {
    const tip=gun.getObjectByName("jaw"+i)!.localToWorld(new Vector3(-17,0,-207));
    expect(Math.hypot(tip.x,tip.y)).toBeCloseTo(.044,3);
    expect(tip.z).toBeCloseTo(-.365,3);
  }
  gun.animate(1,2000,false);
  expect(gun.getObjectByName("jaw0")!.rotation.y).toBeCloseTo(.10);
});

it("advances the launcher one tube and seats the drum at the reload boundary",()=>{
  const gun=new WeaponModel("Rocket Launcher");
  const drum=gun.getObjectByName("mechanism")!;
  gun.activate("Rocket Launcher",0);
  gun.animate(.01,RELOAD_MS/2,false);
  expect(drum.position.z).toBeCloseTo(29);
  gun.animate(.01,RELOAD_MS,false);
  expect(drum.position.z).toBe(0);
  expect(drum.rotation.z).toBeCloseTo(2*Math.PI/3);
});

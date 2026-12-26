import { Group } from "three";
import { expect, it, vi } from "vitest";
import { Recoil, vibrate, type Kick } from "../src/client/recoil.ts";

it.each<[Kick, number, number]>([
  ["Gravity", .35, 45], ["launch", .8, 85], ["Pulse", .62, 42],
  ["Igniter", .4, 115], ["Rocket Launcher", .95, 135],
])("applies one %s impulse and returns to rest at different refresh rates", (kind, strength, ms) => {
  const pulse = vi.fn();
  const model = new Group(), recoil = new Recoil();
  recoil.kick(model,kind,{hapticActuators:[{pulse}]} as unknown as Gamepad);
  expect(pulse).toHaveBeenCalledExactlyOnceWith(strength,ms);
  for(let i=0;i<4;i++) recoil.update(1/72);
  expect(model.position.z).toBeGreaterThan(0);
  expect(model.rotation.x).toBeGreaterThan(0);
  const initial = model.position.z;
  recoil.reset();
  recoil.kick(model,kind,null);
  for(let i=0;i<5;i++) recoil.update(1/90);
  expect(model.position.z).toBeCloseTo(initial,8);
  for(let i=0;i<90;i++) recoil.update(1/90);
  expect(model.position.z).toBe(0);
  expect(model.rotation.x).toBe(0);
});

it("bounds repeated kicks and clears motion when the weapon is hidden",()=>{
  const model = new Group(), recoil = new Recoil();
  for(let i=0;i<50;i++){
    recoil.kick(model,"Pulse",null);
    recoil.update(1/90);
    expect(model.position.z).toBeLessThanOrEqual(.04);
  }
  model.visible=false;
  recoil.update(.01);
  expect(model.rotation.x).toBe(0);
  expect(model.position.z).toBe(0);
});

it("handles unavailable motors and rejected vibration requests",async()=>{
  const playEffect = vi.fn().mockRejectedValue(new Error("session ended"));
  await vibrate({vibrationActuator:{playEffect}} as unknown as Gamepad,.6,50);
  expect(playEffect).toHaveBeenCalledWith("dual-rumble",{duration:50,strongMagnitude:.6,weakMagnitude:.3});
  await vibrate(null,.6,50);
});

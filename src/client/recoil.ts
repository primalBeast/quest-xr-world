import type { Group } from "three";
import type { Weapon } from "./gravity.ts";

// Travel in metres, muzzle climb in radians, spring rate in inverse seconds.
const profiles = {
  Gravity:           { travel: .008, climb: .012, rate: 35, strength: .35, ms: 45 },
  launch:            { travel: .046, climb: .101, rate: 23, strength: .80, ms: 85 },
  Pulse:             { travel: .032, climb: .075, rate: 34, strength: .62, ms: 42 },
  Igniter:           { travel: .014, climb: .028, rate: 20, strength: .40, ms: 115 },
  "Rocket Launcher": { travel: .065, climb: .145, rate: 18, strength: .95, ms: 135 },
} satisfies Record<Weapon | "launch", object>;

export type Kick = keyof typeof profiles;

export async function vibrate(pad: Gamepad | null, strength: number, ms: number) {
  try {
    const motor = pad?.hapticActuators?.[0];
    if (motor?.pulse) await motor.pulse(strength, ms);
    else await pad?.vibrationActuator?.playEffect?.("dual-rumble", {
      duration: ms, strongMagnitude: strength, weakMagnitude: strength * .5,
    });
  } catch {
    // Some XR runtimes reject haptics during tracking loss or session exit.
  }
}

// Each hand has its own critically damped spring. Only the rendered model
// moves, leaving tracking, interaction rays and launch directions untouched.
export class Recoil {
  private model: Group | null = null;
  private profile = profiles.Gravity;
  private displacement = 0;
  private velocity = 0;

  kick(model: Group, kind: Kick, pad: Gamepad | null) {
    if (this.model !== model || this.profile !== profiles[kind]) this.reset();
    this.model = model;
    this.profile = profiles[kind];
    const {rate, strength, ms} = this.profile;
    this.velocity = Math.min(this.velocity + Math.E * rate, Math.E * rate);
    void vibrate(pad, strength, ms);
  }

  update(dt: number) {
    const model = this.model;
    if (!model) return;
    if (!model.visible) return this.reset();
    const {rate, travel, climb} = this.profile;
    const decay = Math.exp(-rate * dt);
    const slope = this.velocity + rate * this.displacement;
    this.displacement = (this.displacement + slope * dt) * decay;
    this.velocity = (this.velocity - slope * rate * dt) * decay;
    if (this.displacement < .001 && this.velocity <= 0) return this.reset();
    const amount = Math.min(1.25, this.displacement);
    model.position.z = travel * amount;
    model.rotation.x = climb * amount;
  }

  reset() {
    if (this.model) {
      this.model.position.z = 0;
      this.model.rotation.x = 0;
    }
    this.model = null;
    this.displacement = this.velocity = 0;
  }
}

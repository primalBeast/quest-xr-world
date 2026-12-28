import type { Vec3, WorldObject } from "../shared/schema.ts";
import { stepWalker, stepWaterBody, supportHeight } from "../shared/waterPhysics.ts";

// Keep moving bodies active when a throw or the player crosses the simulation
// boundary. A stationary body can enter the radius without the player moving.
export class BodyMotion {
  private velocities = new Map<string, Vec3>();

  clear() { this.velocities.clear(); }
  stop(id: string) { this.velocities.delete(id); }
  wake(id: string) { this.velocities.set(id, { x: 0, y: 0, z: 0 }); }

  active(object: WorldObject, player: Pick<Vec3, "x" | "z">) {
    const { x, z } = object.position;
    return (x-player.x)**2 + (z-player.z)**2 <= 72**2 || this.velocities.has(object.id);
  }

  step(object: WorldObject, terrain: number, level: number, docks: WorldObject[],
       dt: number, time: number, bottomOffset = 0) {
    const { x, y, z } = object.position;
    const bottom = y + bottomOffset;
    const floor = supportHeight(x, z, bottom, terrain, level, docks);
    const velocity = this.velocities.get(object.id);
    if (floor < level && bottom <= level + 0.8 && object.templateId !== "cabin") {
      const next = stepWaterBody(object, level, floor, dt, time, velocity, undefined, bottomOffset);
      if (next.y + bottomOffset === floor && next.velocity.y === 0) this.stop(object.id);
      else this.velocities.set(object.id, next.velocity);
      return next.y;
    }
    if (bottom <= floor) {
      this.stop(object.id);
      return y;
    }
    const next = stepWalker(bottom, velocity?.y ?? 0, floor, dt, level);
    if (next.y === floor) this.stop(object.id);
    else this.velocities.set(object.id, { x: 0, y: next.vy, z: 0 });
    return next.y - bottomOffset;
  }
}

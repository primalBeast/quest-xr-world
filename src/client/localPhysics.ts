import { onChristmasIsland } from "../shared/islandRepair.ts";
import { BRIDGE } from "../shared/shire.ts";
import { livePosition } from "../shared/runner.ts";
import { applyPhysicalForce, defaultPhysics,readPhysics,writePhysics, type ForceInput } from "../shared/physics.ts";
import type { Quat, Vec3, WorldObject, WorldState } from "../shared/schema.ts";
import { blastDistance, BLAST_RADIUS } from "../shared/structure.ts";

type Change = {rotation?: Quat; position?: Vec3; damage?: WorldObject["props"]};

function damageFrom(object: WorldObject): WorldObject["props"] {
  const { hp, maxHp, lean, burning, destroyed, brokenPosts, torchUntil, torchOffset, mass, crushability, crush, material, flammable, grabbable, destructible } = object.props;
  return { hp, maxHp, lean, burning, destroyed, brokenPosts, torchUntil, torchOffset, mass, crushability, crush, material, flammable, grabbable, destructible };
}

// Keep visitor gameplay separate from shared snapshots and builder API calls.
export class LocalPhysics {
  constructor(private persist = true) {}
  private key = "";
  private changes = new Map<string, Change>();

  clear(worldId?: string) {
    const key = this.key || (worldId ? "quest-local-physics-v1:" + worldId : "");
    this.changes.clear();
    this.key = "";
    if (!this.persist || !key) return;
    try { sessionStorage.removeItem(key); }
    catch { /* Storage can be disabled in private browsing. */ }
  }

  // Rebuild the visitor overlay so a later shared-world sync still matches the save.
  adopt(saved: WorldState, shared: WorldState) {
    this.clear(saved.worldId);
    this.key = "quest-local-physics-v1:" + saved.worldId;
    const base = new Map(shared.objects.map((object) => [object.id, object]));
    for (const object of saved.objects) {
      const prior = base.get(object.id);
      const moved = !prior || prior.position.x !== object.position.x || prior.position.y !== object.position.y || prior.position.z !== object.position.z
        || prior.rotation.x !== object.rotation.x || prior.rotation.y !== object.rotation.y || prior.rotation.z !== object.rotation.z || prior.rotation.w !== object.rotation.w;
      const damage = damageFrom(object);
      const changed = !prior || JSON.stringify(damageFrom(prior)) !== JSON.stringify(damage);
      if (!moved && !changed) continue;
      this.changes.set(object.id, {
        ...(moved ? { position: { ...object.position }, rotation: { ...object.rotation } } : {}),
        ...(changed ? { damage } : {}),
      });
    }
    const sharedDestroyed = new Set(shared.destroyedVeg ?? []);
    for (const id of saved.destroyedVeg ?? []) {
      if (!sharedDestroyed.has(id)) this.changes.set(id, { damage: { destroyed: true } });
    }
    this.save();
  }

  merge(world: WorldState): WorldState {
    const key = "quest-local-physics-v1:" + world.worldId;
    if (key !== this.key) {
      this.key = key;
      this.changes.clear();
      try {
        if (this.persist) {
          this.changes = new Map(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
          if (world.worldId==="starter-island" && !sessionStorage.getItem(key+":repair50")) {
            for (const [id,change] of this.changes) {
              const position=change.position ?? world.objects.find(o=>o.id===id)?.position;
              if (onChristmasIsland(id,position)) delete change.damage;
            }
            this.save();
            sessionStorage.setItem(key+":repair50","1");
          }
        }
      } catch { /* Storage can be disabled in private browsing. */ }
    }
    if (!this.changes.size) return world;
    const objects = world.objects.map(o => {
      const change = this.changes.get(o.id);
      if (!change) return o;
      // The bridge stays on the authored bank seat. Visitor storage cannot lift it.
      const pinned = o.templateId===BRIDGE || o.id===BRIDGE;
      const copy={...o,rotation:pinned ? o.rotation : change.rotation ?? o.rotation,position:pinned ? o.position : change.position ?? o.position,props:{...o.props,...change.damage}};
      writePhysics(copy,readPhysics(copy));
      return copy;
    });
    const ids = new Set(objects.map(o => o.id));
    const destroyedVeg = new Set(world.destroyedVeg);
    for (const [id, change] of this.changes) {
      if (!id.startsWith("veg:") || ids.has(id) || world.portalAway?.includes(id) || destroyedVeg.has(id)) continue;
      // A promoted instance stays a world object after destruction so the
      // renderer can spawn debris at its last position.
      if (!change.position) {
        if (change.damage?.destroyed) destroyedVeg.add(id);
      } else {
        const kind = id.split(":")[1];
        const templateId = kind === "oak" || kind === "pine" ? kind+"-tree" : "granite-rock";
        objects.push({id, name:kind, templateId, position:change.position, props:{...defaultPhysics(templateId,kind),...change.damage},
          rotation:change.rotation ?? {x:0,y:0,z:0,w:1}, scale:{x:1,y:1,z:1}, createdAt:"", updatedAt:""});
      }
    }
    return {...world, objects, destroyedVeg:[...destroyedVeg]};
  }

  private save() {
    if (!this.persist) return;
    try { sessionStorage.setItem(this.key, JSON.stringify([...this.changes])); }
    catch { /* Keep playing in memory when storage is unavailable. */ }
  }

  move(id: string, position: Vec3, rotation?: Quat) {
    if (id===BRIDGE) return;
    this.changes.set(id, {...this.changes.get(id), position:{...position}, ...(rotation ? {rotation} : {})});
    this.save();
  }

  ownsBurn(id:string) {
    return !!this.changes.get(id)?.damage?.torchUntil;
  }

  private damage(o: WorldObject, input: ForceInput) {
    const copy = {...o, props:{...o.props}};
    const result = applyPhysicalForce(copy, input);
    this.changes.set(o.id, {...this.changes.get(o.id), damage:damageFrom(copy)});
    return result;
  }

  hit(world: WorldState, id: string, input: ForceInput, ground?:(x:number,z:number)=>number) {
    if (input.kind==="torch" && id.startsWith("veg:") && !world.objects.some(o=>o.id===id) && ground) {
      const [x,z]=id.split(":")[2].split(",").map(Number);
      this.move(id,{x,y:ground(x,z),z});
      world=this.merge(world);
    }
    const o = world.objects.find(o => o.id === id);
    const target=o && ground && input.kind==="torch" ? {...o,position:livePosition(o,ground)} : o;
    const result = target && !target.props.destroyed ? this.damage(target, input) : null;
    if (!o && id.startsWith("veg:") && input.kind!=="burnout") this.changes.set(id, {damage:{destroyed:true}});
    this.save();
    return result;
  }

  explode(world: WorldState, point: Vec3, direct: string | null, instances: Set<string>, ground: (x:number,z:number)=>number) {
    const ids = new Set<string>();
    for (const o of world.objects) {
      ids.add(o.id);
      if (o.props.destroyed) continue;
      const position=livePosition(o,ground);
      const x=position.x-point.x, y=position.y-point.y, z=position.z-point.z;
      const distance = o.id === direct ? 0 : blastDistance(o,point,Math.hypot(x,y,z));
      if (distance >= BLAST_RADIUS) continue;
      this.damage(o,{kind:"blast", force:82*(1-distance/BLAST_RADIUS), point, area:true, direction:{x,y,z}});
    }
    for (const id of instances) {
      if (ids.has(id)) continue;
      const [x,z] = id.split(":")[2].split(",").map(Number);
      if (id === direct || Math.hypot(x-point.x, ground(x,z)-point.y, z-point.z) < BLAST_RADIUS)
        this.changes.set(id,{damage:{destroyed:true}});
    }
    this.save();
  }
}

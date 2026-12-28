import { defaultPhysics } from "../shared/physics.ts";
import { portalTarget, type Destination, type PortalGrip } from "../shared/portal.ts";
import type { WorldState } from "../shared/schema.ts";

// Each tab visits its own scenes. Start with the player's current view,
// including local physics edits, and fetch only missing built-in destinations.
export class PlayTravel {
  private scenes = new Map<Destination,WorldState>();
  get active() { return this.scenes.size > 0; }

  preview(destination:Destination) { return this.scenes.get(destination); }

  async visit(source:WorldState, destination:Destination, carry:PortalGrip[],
              load:(preset:Destination)=>Promise<WorldState>) {
    const from = source.biomeRules.preset;
    if (from === destination) return source;
    const target = this.scenes.get(destination) ?? await load(destination);
    const spawn = target.landmarks.find(m=>m.id==="spawn")?.position;
    if (!spawn || target.biomeRules.preset !== destination) throw new Error("Destination unavailable");
    const next = structuredClone(target);
    const templates = new Set(next.templates.map(t=>t.id));
    next.templates.push(...source.templates.filter(t=>!templates.has(t.id)));
    const outgoing = new Set<string>();
    for (const {id,offset,rotation} of carry) {
      if (portalTarget(from)!==destination || next.objects.some(o=>o.id===id))
        throw new Error("Cannot transfer this object");
      const position = {x:spawn.x+offset.x,y:spawn.y+offset.y,z:spawn.z+offset.z};
      let object = source.objects.find(o=>o.id===id);
      if (!object && id.startsWith("veg:") && !source.destroyedVeg?.includes(id) && !source.portalAway?.includes(id)) {
        const name = id.split(":")[1];
        const templateId = name==="oak" || name==="pine" ? name+"-tree" : "granite-rock";
        object = {id,name,templateId,position,rotation,scale:{x:1,y:1,z:1},
          props:{...defaultPhysics(templateId,name)},createdAt:"",updatedAt:""};
      }
      if (!object || object.props.destroyed) throw new Error("Held object unavailable");
      const moved = structuredClone(object);
      delete moved.anchor;
      next.objects.push({...moved,position,rotation});
      next.portalAway = next.portalAway?.filter(away=>away!==id);
      outgoing.add(id);
    }
    if (from==="starter-island" || from==="object-mall" || from==="middle-earth") {
      this.scenes.set(from,{...source,objects:source.objects.filter(o=>!outgoing.has(o.id)),
        portalAway:[...new Set([...(source.portalAway??[]),...outgoing])]});
    }
    this.scenes.set(destination,next);
    return next;
  }
}

import { christmasMask } from "./terrain.ts";
import { readPhysics, writePhysics } from "./physics.ts";
import type { Vec3, WorldState } from "./schema.ts";

export function onChristmasIsland(id:string, position?:Vec3) {
  if (position) return christmasMask(position.x,position.z)>0;
  if (!id.startsWith("veg:")) return false;
  const [x,z]=(id.split(":")[2]??"").split(",").map(Number);
  return christmasMask(x,z)>0;
}

// Applied only to the original island save during the 0.5.50 upgrade.
export function repairChristmas(state:WorldState) {
  if (state.christmasRepair50 || state.biomeRules?.preset!=="starter-island") return false;
  state.christmasRepair50=true;
  for (const o of state.objects??[]) {
    if (!o.props || !onChristmasIsland(o.id,o.position)) continue;
    const body=readPhysics(o);
    if (!body.destroyed && body.hp>=body.maxHp && !body.burning && !body.lean &&
        !o.props.torchUntil && !o.props.brokenPosts) continue;
    delete o.props.torchUntil;
    delete o.props.torchOffset;
    delete o.props.brokenPosts;
    writePhysics(o,{...body,hp:body.maxHp,destroyed:false,burning:false,lean:0});
    o.updatedAt=new Date().toISOString();
  }
  state.destroyedVeg=state.destroyedVeg?.filter(id=>!onChristmasIsland(id));
  return true;
}

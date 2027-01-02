import { fortressSite } from "./fortress.ts";
import { isShireGandalf } from "./shireGandalf.ts";
import { ORC_TEMPLATE_ID } from "./mordorOrcs.ts";
import { isShireHobbit } from "./shireHobbits.ts";
import { sceneryKind, portable, BRIDGE, isShireBuilding } from "./shire.ts";
import { framed, strikeFrame } from "./structure.ts";
import type { Vec3, WorldObject } from "./schema.ts";

export type MaterialKind = "wood" | "stone" | "metal" | "glass" | "organic" | "snow";
export type ForceKind = "impact" | "punch" | "kick" | "throw" | "blast" | "slash" | "heat" | "crush" | "torch" | "burnout";

export interface PhysicsBody {
  destructible: boolean;
  hp: number;
  maxHp: number;
  mass: number;
  crushability: number;
  crush: number;
  material: MaterialKind;
  flammable: boolean;
  grabbable: boolean;
  destroyed: boolean;
  burning: boolean;
  lean: number;
}

export interface ForceInput {
  force: number;
  point?: Vec3;
  direction?: Vec3;
  kind: ForceKind;
  area?: boolean;
}

export interface DebrisBody {
  id: string;
  sourceId: string;
  material: MaterialKind;
  position: Vec3;
  velocity: Vec3;
  angular: Vec3;
  size: number;
}

export interface ForceResult {
  body: PhysicsBody;
  damage: number;
  destroyed: boolean;
  debris: DebrisBody[];
  impulse: Vec3;
}

const KIND_SCALE: Record<ForceKind, number> = {
  punch: 0.55,
  kick: 0.72,
  slash: 0.95,
  impact: 1,
  throw: 1.15,
  crush: 1.35,
  blast: 1.9,
  heat: 0.42,
  torch: 0,
  burnout: 0,
};

const RESIST: Record<MaterialKind, number> = {
  snow: 0.55,
  glass: 0.4,
  organic: 0.8,
  wood: 1,
  stone: 1.7,
  metal: 2.3,
};

export function materialFor(templateId: string, name = ""): MaterialKind {
  const key = `${templateId} ${name}`.toLowerCase();
  if (fortressSite(templateId) || templateId===BRIDGE || templateId==="shire-wall") return "stone";
  if (templateId==="shire-bench") return "wood";
  if (["shire-hedge","shire-flowers","shire-vegetables","shire-reeds"].includes(templateId)) return "organic";
  if (isShireHobbit(templateId) || isShireGandalf(templateId) || templateId===ORC_TEMPLATE_ID || templateId==="village-grey") return "organic";
  if (key.includes("glass") || key.includes("window")) return "glass";
  if (key.includes("snow")) return "snow";
  if (key.includes("rock") || key.includes("stone") || key.includes("granite")) return "stone";
  if (key.includes("lantern") || key.includes("switch") || key.includes("metal")) return "metal";
  if (key.includes("tree") || key.includes("oak") || key.includes("pine") || key.includes("leaf") || key.includes("santa")) return "organic";
  return "wood";
}

export function defaultPhysics(templateId: string, name = ""): PhysicsBody {
  const material = materialFor(templateId, name);
  const kind=sceneryKind(templateId);
  const tree = templateId.includes("tree") || name.toLowerCase().includes("tree");
  const building = !!fortressSite(templateId) || isShireBuilding(templateId) || /^cafe-(shop|inn|porch|chapel)$/.test(templateId) || templateId === "cabin" || templateId === "dock" || /^(lodge|booth)-/.test(templateId) || name.toLowerCase().includes("cottage") || name.toLowerCase().includes("cabin");
  const maxHp = building ? 5 : material==="stone" ? 4 : tree || material==="metal" ? 3
    : material==="glass" || material==="snow" || ["tuft","flower","pebble"].includes(templateId) ? 1 : 2;
  const key = `${templateId} ${name}`.toLowerCase();
  const resident=isShireHobbit(templateId) || isShireGandalf(templateId) || templateId===ORC_TEMPLATE_ID;
  const character = resident || /rowan|santa|elf|alien|grey|worker|snowman/.test(key) || templateId.startsWith("starlight-") || templateId === "village-grey" || templateId === "santa_claus";
  const boat = templateId === "rowboat" || key.includes("boat");
  const mass = fortressSite(templateId) ? 480000 : templateId===BRIDGE ? 96000 : templateId==="shire-inn" ? 48000 : templateId==="shire-mill" ? 32000 : building ? 12000 : tree ? 420 : boat ? 90 : material === "stone" ? (templateId === "pebble" ? 3 : 800)
    : character ? 72 : key.includes("gift") ? 2 : key.includes("crate") ? 14 : material === "snow" ? 18 : material === "metal" ? 36 : 9;
  const crushability = building ? 0.12 : material === "stone" ? 0.05 : material === "metal" ? 0.08
    : tree ? 0.28 : character ? 0.86 : key.includes("gift") || material === "snow" ? 0.94 : key.includes("crate") ? 0.48 : 0.4;
  return {
    destructible: !resident,
    hp: maxHp,
    maxHp,
    mass,
    crushability,
    crush: 0,
    material,
    flammable: !resident && (material === "wood" || material === "organic"),
    grabbable: kind ? portable.has(kind) : !building && !tree,
    destroyed: false,
    burning: false,
    lean: 0,
  };
}

export function scaledMass(object: WorldObject) {
  const body = defaultPhysics(object.templateId, object.name);
  const volume = Math.max(0.05, object.scale.x * object.scale.y * object.scale.z);
  return body.mass * volume;
}

export function readPhysics(object: WorldObject): PhysicsBody {
  const base = defaultPhysics(object.templateId, object.name);
  const props = object.props ?? {};
  // Preserve the remaining proportion of legacy health without reviving a
  // destroyed object. Newly spawned objects can lack stored physics entirely.
  const previous=Number(props.maxHp);
  const maxHp=Number.isInteger(previous) && previous>=1 && previous<=5 ? previous : base.maxHp;
  const raw=typeof props.hp==="number" && Number.isFinite(props.hp) ? props.hp : previous || maxHp;
  const hp=props.destroyed===true ? 0 : Math.max(1,Math.min(maxHp,Math.ceil(previous>5 ? raw*maxHp/previous : raw)));
  return {
    ...base,
    hp,maxHp,
    mass: scaledMass(object),
    crushability: typeof props.crushability === "number" ? props.crushability : base.crushability,
    crush: typeof props.crush === "number" ? Math.max(0, Math.min(1, props.crush)) : 0,
    material: typeof props.material === "string" ? (props.material as MaterialKind) : base.material,
    flammable: typeof props.flammable === "boolean" ? props.flammable : base.flammable,
    grabbable: typeof props.grabbable === "boolean" ? props.grabbable : base.grabbable,
    destroyed: props.destroyed === true,
    burning: props.burning === true,
    lean: typeof props.lean === "number" ? props.lean : 0,
  };
}

export function writePhysics(object: WorldObject, body: PhysicsBody): void {
  object.props = {
    ...object.props,
    destructible: body.destructible,
    hp: body.hp,
    maxHp: body.maxHp,
    mass: body.mass,
    crushability: body.crushability,
    crush: body.crush,
    material: body.material,
    flammable: body.flammable,
    grabbable: body.grabbable,
    destroyed: body.destroyed,
    burning: body.burning,
    lean: body.lean,
  };
}

function unit(direction?: Vec3): Vec3 {
  const x = direction?.x ?? 0;
  const y = direction?.y ?? 0.2;
  const z = direction?.z ?? 1;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

export function makeDebris(sourceId: string, origin: Vec3, body: PhysicsBody, force: ForceInput, count: number): DebrisBody[] {
  const dir = unit(force.direction);
  const debris: DebrisBody[] = [];
  for (let i = 0; i < count; i++) {
    const spin = (i + 1) * 1.7;
    const spread = ((i % 5) - 2) * 0.35;
    const speed = Math.max(2.2, force.force / Math.max(4, body.mass)) * (0.7 + (i % 4) * 0.18);
    debris.push({
      id: `${sourceId}-debris-${i}`,
      sourceId,
      material: body.material,
      position: {
        x: origin.x + spread,
        y: origin.y + 0.4 + (i % 3) * 0.25,
        z: origin.z + ((i % 3) - 1) * 0.3,
      },
      velocity: {
        x: dir.x * speed + spread,
        y: 2.4 + (i % 4) * 0.7 + Math.max(0, dir.y) * speed * 0.3,
        z: dir.z * speed + ((i % 2) - 0.5),
      },
      angular: { x: spin, y: spin * 0.6, z: -spin * 0.4 },
      size: body.material === "stone" ? 0.42 : 0.32 + (i % 3) * 0.08,
    });
  }
  return debris;
}

export function applyPhysicalForce(object: WorldObject, input: ForceInput): ForceResult {
  const body = readPhysics(object);
  const force = Math.max(0, Math.min(500, Number(input.force) || 0));
  const dir = unit(input.direction);
  const impulse = {
    x: dir.x * force / Math.max(1, body.mass),
    y: Math.max(0.4, dir.y) * force / Math.max(1, body.mass),
    z: dir.z * force / Math.max(1, body.mass),
  };
  if(isShireHobbit(object.templateId) || isShireGandalf(object.templateId) || object.templateId===ORC_TEMPLATE_ID){
    Object.assign(body,{hp:body.maxHp,destroyed:false,burning:false,flammable:false,crush:0,lean:0});
    writePhysics(object,body);
    object.updatedAt=new Date().toISOString();
    return {body,damage:0,destroyed:false,debris:[],impulse};
  }
  const kind = input.kind;
  let scale = KIND_SCALE[kind] ?? 1;
  if (kind === "heat" && !body.flammable) scale *= 0.12;
  if (kind === "slash" && (body.material === "wood" || body.material === "organic")) scale *= 1.25;
  // Structural supports react to impulse, independent of discrete hit points.
  const energy=(force*scale)/RESIST[body.material];
  let damage=0;
  if(!body.destroyed && force>0 && scale>0){
    damage=input.area ? Math.ceil(force/16) : force>=140 ? 5 : 1;
  }
  // Fortress stone shrugs off light blows. Structural failure can still exhaust HP.
  if(fortressSite(object.templateId)) damage=energy>=12 ? Math.min(1,damage) : 0;
  if (kind==="torch" && !fortressSite(object.templateId) && !body.destroyed && !object.props.torchUntil && force>0) {
    // Even glass and snow should visibly catch before they disintegrate.
    damage=Math.min(1,body.hp-1);
    body.burning=true;
    object.props.torchUntil=Date.now()+4000;
    if (input.point) object.props.torchOffset={
      x:input.point.x-object.position.x,y:input.point.y-object.position.y,z:input.point.z-object.position.z,
    };
  }
  if (kind==="burnout" && body.burning && Number(object.props.torchUntil)<=Date.now()) damage=body.hp;
  if (kind!=="torch" && kind!=="burnout" && input.point && framed(object) && damage > 0) {
    const frame = strikeFrame(object,input.point,energy,!!input.area);
    if (frame.collapse) damage = Math.max(damage,body.hp);
  }
  damage=Math.min(body.hp,damage);
  body.hp -= damage;
  if (kind!=="torch") body.lean = Math.min(1.2, body.lean + damage / Math.max(8, body.maxHp));
  if (kind === "heat" && body.flammable && damage > 0) body.burning = true;
  const destroyed = body.hp <= 0;
  body.destroyed = destroyed;
  if (destroyed) body.hp = 0;
  if (kind === "crush" && damage > 0) {
    body.crush = 1;
    object.props.crushed = true;
    body.destroyed = true;
    body.hp = 0;
  }
  const debris = kind === "crush"
    ? []
    : destroyed
    ? makeDebris(object.id, input.point ?? object.position, body, { ...input, force }, object.templateId.includes("tree") ? 10 : 8)
    : makeDebris(object.id, input.point ?? object.position, body, { ...input, force: force * 0.25 }, 2);
  if (kind !== "crush" && damage > 0) body.crush = Math.min(1, Math.max(body.crush, 1 - body.hp / Math.max(1, body.maxHp)));
  writePhysics(object, body);
  if (kind === "crush" && object.props.crushed) object.props.crushed = true;
  object.updatedAt = new Date().toISOString();
  return { body, damage, destroyed: body.destroyed, debris, impulse };
}

// Heavy, hard bodies crush lighter, softer ones. A light drop cannot crush stone.
export function crushForce(crusher: WorldObject, target: WorldObject, speed: number) {
  const falling = readPhysics(crusher);
  const under = readPhysics(target);
  if (under.destroyed) return 0;
  if (falling.mass < under.mass * 0.45 && falling.crushability >= under.crushability) return 0;
  if (falling.material === "stone" && under.material === "stone" && falling.mass <= under.mass * 1.15) return 0;
  const load = falling.mass * (9.81 + Math.max(0, speed) * Math.max(0, speed) * 0.35);
  const resist = Math.max(8, under.mass * (1.15 - under.crushability) * 6);
  if (load < resist) return 0;
  return Math.min(500, (load / resist) * 18 * under.crushability * 4);
}

export function supportTop(object: WorldObject, height: number) {
  const crush = readPhysics(object).crush;
  return object.position.y + height * (1 - crush * 0.72);
}

export function nearbyIds(objects: WorldObject[], origin: Vec3, radius: number, exceptId: string): string[] {
  return objects
    .filter((object) => object.id !== exceptId && object.props?.destroyed !== true)
    .filter((object) => Math.hypot(object.position.x - origin.x, object.position.z - origin.z) <= radius)
    .map((object) => object.id);
}

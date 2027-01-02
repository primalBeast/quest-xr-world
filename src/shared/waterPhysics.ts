import { morgulSite, morgulDeck, morgulBlocked } from "./minasMorgul.ts";
import { osgiliathSite, osgiliathBlocked, osgiliathDeck } from "./osgiliath.ts";
import { cirithUngolSite, cirithBlocked, cirithDeck, cave } from "./cirithUngol.ts";
import { fangornBlocked, fangornSite } from "./fangorn.ts";
import { weathertopSite, weathertopDeck, weathertopBlocked } from "./weathertop.ts";
import { breeSite, breeDeck, breeBlocked } from "./bree.ts";
import { ereborSite, ereborDeck, ereborBlocked } from "./erebor.ts";
import { minasTirithSite, minasTirithDeck, minasTirithBlocked } from "./minasTirith.ts";
import { rivendellSite, rivendellDeck, rivendellBlocked } from "./rivendell.ts";
import { blackGateSite, blackGateBlocked, blackGateDeck } from "./blackGate.ts";
import { baradDurBlocked, baradDurDeck } from "./baradDur.ts";
import { isengardDeck } from "./isengard.ts";
import { dikeSurface } from "./heightmap.ts";
import { dikeRelief, helmsDeck } from "./helmsDeep.ts";
import { fortressSite } from "./fortress.ts";
import { BRIDGE, deckHeight } from "./shire.ts";
import { scaledMass } from "./physics.ts";
import { roofHeight } from "./roofSupport.ts";
import type { WorldObject } from "./schema.ts";

export const WADE_DEPTH = 0.9144;
export const WATER_DENSITY = 1000;
export const DOCK_DECK = 0.61;
export const DOCK_HALF_X = 1.25;
export const DOCK_HALF_Z = 1.75;
export const STEP_UP = 1.9;

export function seabedHeight(terrain: number, waterLevel: number) {
  if (terrain >= waterLevel) return terrain;
  return Math.min(terrain, waterLevel - WADE_DEPTH);
}

export function dockDeckTop(dock: WorldObject) {
  return dock.position.y + DOCK_DECK * dock.scale.y;
}

export function onDock(dock: WorldObject, x: number, z: number) {
  if (dock.templateId !== "dock" || dock.props.destroyed === true) return false;
  const yaw = Math.atan2(2 * dock.rotation.y * dock.rotation.w, 1 - 2 * dock.rotation.y * dock.rotation.y);
  const dx = x - dock.position.x;
  const dz = z - dock.position.z;
  const lx = dx * Math.cos(yaw) + dz * Math.sin(yaw);
  const lz = -dx * Math.sin(yaw) + dz * Math.cos(yaw);
  return Math.abs(lx) <= DOCK_HALF_X * dock.scale.x && Math.abs(lz) <= DOCK_HALF_Z * dock.scale.z;
}

export function supportHeight(
  x: number,
  z: number,
  feetY: number,
  terrain: number,
  waterLevel: number,
  objects: readonly WorldObject[],
) {
  let support = seabedHeight(terrain, waterLevel);
  for (const object of objects) {
    const cirith=cirithUngolSite(object.templateId,object.id);
    const morgul=morgulSite(object.templateId,object.id);
    const city=osgiliathSite(object.templateId,object.id);
    const site=morgul??city??cirith??fortressSite(object.templateId);
    if((site || object.templateId===BRIDGE) && !object.props.destroyed){
      const {rotation:q,position:p,scale:s}=object;
      const c=1-2*q.y*q.y, sin=2*q.w*q.y;
      const u=((x-p.x)*c-(z-p.z)*sin)/s.x;
      const v=((z-p.z)*c+(x-p.x)*sin)/s.z;
      if(site){
        if(fangornSite(site.id))continue;
        const localX=u+site.x,localZ=v+site.z;
        const fixed=morgul??city??cirith;
        if(fixed){
          const deck=morgul ? morgulDeck(morgul.id,localX,localZ) : city ? osgiliathDeck(city.id,localX,localZ) : cirithDeck(site.id,localX,fixed.y+(feetY-p.y)/s.y,localZ);
          if(deck!==undefined){
            const level=p.y+(deck-fixed.y)*s.y;
            if(site.id===cave && support===terrain)support=level;
            else if(feetY>=level-STEP_UP)support=Math.max(support,level);
          }
          continue;
        }
        if(site.id==="helms-dike"){
          if(dikeRelief(localX,localZ)>0)
            support=Math.max(support,p.y+dikeSurface(localX,localZ)*s.y);
          continue;
        }
        // Select the reachable level below a gatehouse or balcony.
        const reachable=(feetY+STEP_UP-p.y)/s.y;
        const h=weathertopSite(site.id) ? weathertopDeck(u,v)
          : breeSite(site.id) ? breeDeck(site.id,u,v,reachable)
          : ereborSite(site.id) ? ereborDeck(site.id,u,v)
          : minasTirithSite(site.id) ? minasTirithDeck(site.id,localX,localZ,reachable)
          : site.id.startsWith("rivendell-") ? rivendellDeck(site.id,localX,localZ,reachable)
          : site.id.startsWith("black-gate-") ? blackGateDeck(site.id,localX,localZ,reachable)
          : site.id==="barad-dur-base" ? baradDurDeck(localX,localZ,reachable)
          : site.id.startsWith("barad-dur-") ? undefined
          : site.id.startsWith("isengard-") ? isengardDeck(site.id,localX,localZ,reachable)
          : helmsDeck(site.id,localX,localZ);
        if(h!==undefined && feetY>=p.y+h*s.y-STEP_UP)support=Math.max(support,p.y+h*s.y);
        continue;
      }
      const deck=p.y+deckHeight(v)*s.y;
      if(Math.abs(u)<=2 && Math.abs(v)<=8 && feetY>=deck-STEP_UP) support=Math.max(support,deck);
      continue;
    }
    const roof = roofHeight(object, x, z);
    if (roof !== undefined && feetY >= roof - STEP_UP) support = Math.max(support, roof);
    if (!onDock(object, x, z)) continue;
    const top = dockDeckTop(object);
    if (feetY >= top - STEP_UP) support = Math.max(support, top);
  }
  return support;
}

export function stepWalker(y: number, vy: number, support: number, dt: number, waterLevel: number) {
  if (y > support + 0.025) {
    let nextVy = vy - 9.81 * dt;
    if (y < waterLevel) nextVy *= Math.exp(-3.4 * dt);
    let nextY = y + nextVy * dt;
    if (nextY <= support) return { y: support, vy: 0 };
    return { y: nextY, vy: nextVy };
  }
  return { y: support, vy: 0 };
}

export function objectDensity(object: WorldObject) {
  const key = `${object.templateId} ${object.name}`.toLowerCase();
  if (fortressSite(object.templateId)) return 2500;
  if (object.templateId === "rowboat" || key.includes("boat")) return 380;
  if (key.includes("crate") || key.includes("log") || object.templateId === "crate") return 620;
  if (key.includes("rock") || key.includes("stone") || key.includes("granite") || object.templateId === "granite-rock") return 2500;
  if (key.includes("metal") || key.includes("lantern")) return 7800;
  if (/rowan|santa|elf|alien|grey|worker|snowman/.test(key)) return 1050;
  return 700;
}

export function bodyHeight(object: WorldObject) {
  if (object.templateId === "rowboat") return 0.55 * object.scale.y;
  if (object.templateId === "granite-rock") return 0.9 * object.scale.y;
  return Math.max(0.35, 0.8 * object.scale.y);
}

export function buoyant(object: WorldObject) {
  return objectDensity(object) < WATER_DENSITY * 0.98;
}

export function equilibriumY(object: WorldObject, waterLevel: number, floor: number) {
  const height = bodyHeight(object);
  const density = objectDensity(object);
  if (density >= WATER_DENSITY) return floor;
  const submerged = Math.min(height * 0.92, height * (density / WATER_DENSITY));
  return Math.max(floor, waterLevel - submerged);
}

export function stepWaterBody(
  object: WorldObject,
  waterLevel: number,
  floor: number,
  dt: number,
  time: number,
  velocity = { x: 0, y: 0, z: 0 },
  angular = { x: 0, y: 0, z: 0 },
  bottomOffset = 0,
) {
  const height = bodyHeight(object);
  const density = objectDensity(object);
  const mass = Math.max(0.2, scaledMass(object));
  const bottom = object.position.y + bottomOffset;
  const submerged = Math.max(0, Math.min(height, waterLevel - bottom));
  const fraction = submerged / height;
  const volume = Math.max(0.02, mass / density);
  const displaced = volume * fraction;
  const weight = mass * 9.81;
  const buoyancy = displaced * WATER_DENSITY * 9.81;
  let vy = velocity.y + ((buoyancy - weight) / mass) * dt;
  const wet = fraction > 0.02;
  if (wet) {
    const drag = Math.exp(-(density >= WATER_DENSITY ? 2.2 : 1.4) * dt);
    vy *= drag;
    velocity.x *= drag;
    velocity.z *= drag;
    angular.x *= Math.exp(-2.8 * dt);
    angular.y *= Math.exp(-2.4 * dt);
    angular.z *= Math.exp(-2.8 * dt);
  } else {
    vy -= 9.81 * dt;
  }
  let y = bottom + vy * dt;
  if (y < floor) {
    y = floor;
    vy = Math.max(0, vy) * -0.05;
  }
  if (buoyant(object) && wet) {
    const target = equilibriumY(object, waterLevel, floor);
    y += (target - y) * Math.min(1, 3.2 * dt);
    y += Math.sin(time * 1.7 + object.position.x) * 0.025 * fraction;
    vy *= 0.86;
  }
  return {
    y: y - bottomOffset,
    velocity: { x: velocity.x, y: vy, z: velocity.z },
    angular,
  };
}

// Check stick/keyboard travel in the saved object's frame, including yaw.
export function blockedAtFortress(x:number,y:number,z:number,objects:readonly WorldObject[]){
  for(const o of objects){
    const gate=blackGateSite(o.templateId);
    const valley=rivendellSite(o.templateId);
    const city=minasTirithSite(o.templateId);
    const mountain=ereborSite(o.templateId);
    const bree=breeSite(o.templateId);
    const ruins=weathertopSite(o.templateId);
    const forest=fangornSite(o.templateId);
    const cirith=cirithUngolSite(o.templateId,o.id);
    const morgul=morgulSite(o.templateId,o.id);
    const bank=osgiliathSite(o.templateId,o.id);
    if((!morgul && !bank && !cirith && !forest && !ruins && !bree && !mountain && !city && !valley && !gate && o.templateId!=="barad-dur-base") || o.props.destroyed)continue;
    const {position:p,rotation:q,scale:s}=o,c=1-2*q.y*q.y,a=2*q.w*q.y;
    const u=((x-p.x)*c-(z-p.z)*a)/s.x,v=((z-p.z)*c+(x-p.x)*a)/s.z,h=(y-p.y)/s.y;
    if(morgul ? morgulBlocked(morgul.id,u+morgul.x,h+morgul.y,v+morgul.z,Number(o.props.brokenPosts??0),o.props.open!==false)
      : bank ? osgiliathBlocked(bank.id,u+bank.x,h+bank.y,v+bank.z,Number(o.props.brokenPosts??0))
      : cirith ? cirithBlocked(cirith.id,u+cirith.x,h+cirith.y,v+cirith.z,Number(o.props.brokenPosts??0))
      : forest ? fangornBlocked(forest.id,u,h,v)
      : ruins ? weathertopBlocked(u,h,v,Number(o.props.brokenPosts??0))
      : bree ? breeBlocked(bree.id,u,h,v,Number(o.props.brokenPosts??0))
      : mountain ? ereborBlocked(mountain.id,u,h,v,Number(o.props.brokenPosts??0))
      : city ? minasTirithBlocked(city.id,u+city.x,h,v+city.z,Number(o.props.brokenPosts??0))
      : valley ? rivendellBlocked(valley.id,u+valley.x,h,v+valley.z,Number(o.props.brokenPosts??0))
      : gate ? blackGateBlocked(gate.id,u+gate.x,h,v+gate.z,Number(o.props.brokenPosts??0))
      : baradDurBlocked(u,h,v))return true;
  }
  return false;
}

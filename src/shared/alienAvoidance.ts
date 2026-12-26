export const ALIEN_RADIUS = 0.38;
const LOOKAHEAD = 2.6;
const MARGIN = 0.42;
const TURN = 3.6;
const BOUNCE_TIME = 0.22;

export type Obstacle = { id: string; x: number; z: number; radius: number };

export type AlienBody = {
  id: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  bounce: number;
  stuck: number;
  homeX: number;
  homeZ: number;
};

export type FootprintSource = {
  id: string;
  templateId: string;
  name: string;
  position: { x: number; z: number };
  scale: { x: number; y: number; z: number };
  props: Record<string, unknown>;
};

const bodies = new Map<string, AlienBody>();
const GROUND_DETAIL = new Set(["tuft", "flower", "pebble"]);

export function alienPose(id: string) {
  return bodies.get(id);
}

export function dropAlienBody(id: string) {
  bodies.delete(id);
}

export function clearAlienBodies() {
  bodies.clear();
}

export function ensureAlienBody(id: string, x: number, z: number, heading: number, homeX: number, homeZ: number) {
  let body = bodies.get(id);
  if (!body) {
    body = { id, x, z, heading, speed: 0, bounce: 0, stuck: 0, homeX, homeZ };
    bodies.set(id, body);
  } else {
    body.homeX = homeX;
    body.homeZ = homeZ;
  }
  return body;
}

export function footprintRadius(object: Pick<FootprintSource, "id" | "templateId" | "name" | "scale">) {
  const span = Math.max(object.scale.x, object.scale.z, 0.35);
  const id = object.templateId;
  const name = object.name.toLowerCase();
  if (GROUND_DETAIL.has(id)) return 0;
  if (object.id.startsWith("xmas-market-") || name.endsWith(" stall")) return 1.15 * span;
  if (object.id.startsWith("xmas-lamp-") || id === "lantern") return 0.28 * span;
  if (object.id.startsWith("xmas-fire-")) return 0.72 * span;
  if (id === "village-grey") return 0.4 * span;
  if (id === "santa_claus" || id === "starlight-rowan" || id.startsWith("worker-") || name.includes("elf") || name.includes("santa")) return 0.5 * span;
  if (id === "cabin" || id.startsWith("cafe-") || id.startsWith("lodge-") || id.startsWith("booth-") || name.includes("cottage") || name.includes("cabin") || name.includes("chalet")) return 2.15 * span;
  if (id.includes("tree") || name.includes("tree")) return 0.9 * span;
  if (id.includes("rock") || name.includes("rock") || name.includes("boulder")) return 0.85 * span;
  return 0.52 * span;
}

export function collectObstacles(objects: FootprintSource[], extras: Obstacle[] = []) {
  const out: Obstacle[] = [];
  for (const object of objects) {
    if (object.props.destroyed === true) continue;
    const radius = footprintRadius(object);
    if (radius <= 0) continue;
    out.push({ id: object.id, x: object.position.x, z: object.position.z, radius });
  }
  for (const extra of extras) out.push(extra);
  return out;
}

function wrapAngle(delta: number) {
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function steerHeading(body: AlienBody, desired: number, obstacles: Obstacle[], dt: number) {
  if (body.bounce <= 0) {
    const blend = Math.min(1, 2.4 * dt);
    body.heading += wrapAngle(desired - body.heading) * blend;
  }
  const fx = Math.sin(body.heading);
  const fz = Math.cos(body.heading);
  let steer = 0;
  for (const obstacle of obstacles) {
    if (obstacle.id === body.id) continue;
    const dx = obstacle.x - body.x;
    const dz = obstacle.z - body.z;
    const dist = Math.hypot(dx, dz);
    const reach = LOOKAHEAD + obstacle.radius + ALIEN_RADIUS;
    if (dist > reach + 0.8) continue;
    const ahead = dx * fx + dz * fz;
    if (ahead < -obstacle.radius || ahead > LOOKAHEAD + obstacle.radius) continue;
    const side = dx * fz - dz * fx;
    const clearance = obstacle.radius + ALIEN_RADIUS + MARGIN;
    if (Math.abs(side) > clearance) continue;
    const urgency = (1 - Math.max(0, ahead) / (LOOKAHEAD + obstacle.radius)) * (1 - Math.abs(side) / clearance);
    const choice = Math.abs(side) < 0.08 ? (body.id.charCodeAt(body.id.length - 1) % 2 === 0 ? -1 : 1) : side >= 0 ? -1 : 1;
    steer += choice * urgency;
  }
  const limited = Math.max(-1.4, Math.min(1.4, steer));
  body.heading += limited * TURN * dt;
}

function separate(body: AlienBody, obstacles: Obstacle[]) {
  let hits = 0;
  let pushX = 0;
  let pushZ = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (const obstacle of obstacles) {
      if (obstacle.id === body.id) continue;
      const dx = body.x - obstacle.x;
      const dz = body.z - obstacle.z;
      const dist = Math.hypot(dx, dz);
      const minDist = obstacle.radius + ALIEN_RADIUS;
      if (dist >= minDist) continue;
      hits++;
      const nx = dist < 1e-5 ? Math.sin(body.heading) : dx / dist;
      const nz = dist < 1e-5 ? Math.cos(body.heading) : dz / dist;
      body.x = obstacle.x + nx * (minDist + 0.012);
      body.z = obstacle.z + nz * (minDist + 0.012);
      pushX += nx;
      pushZ += nz;
      const vx = Math.sin(body.heading) * Math.max(body.speed, 0.8);
      const vz = Math.cos(body.heading) * Math.max(body.speed, 0.8);
      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        const rx = vx - 2 * vn * nx + nx * 1.15;
        const rz = vz - 2 * vn * nz + nz * 1.15;
        body.heading = Math.atan2(rx, rz);
        body.bounce = BOUNCE_TIME;
        body.speed = Math.max(body.speed, Math.hypot(rx, rz) * 0.92);
      }
    }
  }
  return { hits, pushX, pushZ };
}

export function stepAlien(body: AlienBody, dt: number, desiredHeading: number, cruise: number, obstacles: Obstacle[]) {
  const step = Math.min(0.05, Math.max(0, dt));
  body.speed = body.bounce > 0 ? Math.max(cruise, body.speed * 0.96) : cruise;
  if (body.bounce > 0) body.bounce = Math.max(0, body.bounce - step);
  steerHeading(body, desiredHeading, obstacles, step);
  const beforeX = body.x;
  const beforeZ = body.z;
  body.x += Math.sin(body.heading) * body.speed * step;
  body.z += Math.cos(body.heading) * body.speed * step;
  const hit = separate(body, obstacles);
  const moved = Math.hypot(body.x - beforeX, body.z - beforeZ);
  if (hit.hits > 0 && moved < cruise * step * 0.2) body.stuck += step;
  else body.stuck = 0;
  if (body.stuck > 0.28) {
    const push = Math.hypot(hit.pushX, hit.pushZ);
    if (push < 0.2) body.heading += Math.PI * 0.55;
    else body.heading = Math.atan2(hit.pushX, hit.pushZ);
    body.x += Math.sin(body.heading) * 0.18;
    body.z += Math.cos(body.heading) * 0.18;
    separate(body, obstacles);
    body.stuck = 0;
    body.bounce = BOUNCE_TIME;
  }
  return body;
}

export function overlapsObstacle(x: number, z: number, obstacles: Obstacle[], selfId = "") {
  for (const obstacle of obstacles) {
    if (obstacle.id === selfId) continue;
    if (Math.hypot(x - obstacle.x, z - obstacle.z) < obstacle.radius + ALIEN_RADIUS - 1e-4) return true;
  }
  return false;
}

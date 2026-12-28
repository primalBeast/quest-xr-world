import type { Tunnel } from "./schema.ts";

export function carveRadiusFor(precision = 1) {
  return Math.max(0.7, 1.15 / Math.max(0.4, precision));
}

export function addCarve(
  tunnels: Tunnel[],
  hit: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number },
  amount: number,
  precision = 1,
): Tunnel[] {
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
  const dx = direction.x / length;
  const dy = direction.y / length;
  const dz = direction.z / length;
  const step = Math.max(0.8, amount * 1.35);
  const radius = carveRadiusFor(precision);
  const end = { x: hit.x + dx * step, y: hit.y + dy * step, z: hit.z + dz * step };
  const existing = tunnels.find((tunnel) => Math.hypot(tunnel.bx - hit.x, tunnel.by - hit.y, tunnel.bz - hit.z) < radius * 1.6);
  if (existing) {
    existing.bx = end.x;
    existing.by = end.y;
    existing.bz = end.z;
    existing.radius = Math.max(existing.radius, radius);
    return tunnels;
  }
  tunnels.push({
    id: `cave-${tunnels.length + 1}-${Math.round(hit.x * 10)}`,
    ax: hit.x,
    ay: hit.y,
    az: hit.z,
    bx: end.x,
    by: end.y,
    bz: end.z,
    radius,
  });
  return tunnels;
}

export function distanceToTunnel(tunnel: Tunnel, x: number, y: number, z: number) {
  const abx = tunnel.bx - tunnel.ax;
  const aby = tunnel.by - tunnel.ay;
  const abz = tunnel.bz - tunnel.az;
  const lengthSq = abx * abx + aby * aby + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((x - tunnel.ax) * abx + (y - tunnel.ay) * aby + (z - tunnel.az) * abz) / lengthSq));
  return Math.hypot(x - (tunnel.ax + abx * t), y - (tunnel.ay + aby * t), z - (tunnel.az + abz * t));
}

export function insideCave(tunnels: readonly Tunnel[], x: number, y: number, z: number) {
  return tunnels.some((tunnel) => distanceToTunnel(tunnel, x, y, z) <= tunnel.radius);
}

export function caveSample(tunnels: readonly Tunnel[], x: number, z: number, feetY: number, terrain: number) {
  let floor: number | null = null;
  let roof: number | null = null;
  for (const tunnel of tunnels) {
    const abx = tunnel.bx - tunnel.ax;
    const abz = tunnel.bz - tunnel.az;
    const lengthSq = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((x - tunnel.ax) * abx + (z - tunnel.az) * abz) / lengthSq));
    const cx = tunnel.ax + abx * t;
    const cz = tunnel.az + abz * t;
    if (Math.hypot(x - cx, z - cz) > tunnel.radius) continue;
    const cy = tunnel.ay + (tunnel.by - tunnel.ay) * t;
    const localFloor = cy - tunnel.radius * 0.72;
    const localRoof = cy + tunnel.radius * 0.72;
    floor = floor == null ? localFloor : Math.min(floor, localFloor);
    roof = roof == null ? localRoof : Math.max(roof, localRoof);
  }
  if (floor == null || roof == null) return null;
  if (feetY > roof + 0.2 && feetY >= terrain - 0.35) return null;
  return { floor, roof };
}

export function caveContainsSurface(tunnels: readonly Tunnel[], x: number, y: number, z: number) {
  return tunnels.some((tunnel) => distanceToTunnel(tunnel, x, y, z) <= tunnel.radius * 1.02);
}

export function caveMesh(tunnel: Tunnel) {
  const ax = tunnel.bx - tunnel.ax;
  const ay = tunnel.by - tunnel.ay;
  const az = tunnel.bz - tunnel.az;
  const length = Math.hypot(ax, ay, az) || 1;
  const dir = { x: ax / length, y: ay / length, z: az / length };
  let sx = -dir.z;
  let sy = 0;
  let sz = dir.x;
  const sideLen = Math.hypot(sx, sy, sz) || 1;
  sx /= sideLen; sy /= sideLen; sz /= sideLen;
  const ux = dir.y * sz - dir.z * sy;
  const uy = dir.z * sx - dir.x * sz;
  const uz = dir.x * sy - dir.y * sx;
  const rings = Math.max(4, Math.ceil(length / 0.45));
  const sides = 12;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    const cx = tunnel.ax + ax * t;
    const cy = tunnel.ay + ay * t;
    const cz = tunnel.az + az * t;
    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      const nx = Math.cos(angle) * sx + Math.sin(angle) * ux;
      const ny = Math.cos(angle) * sy + Math.sin(angle) * uy;
      const nz = Math.cos(angle) * sz + Math.sin(angle) * uz;
      positions.push(cx + nx * tunnel.radius, cy + ny * tunnel.radius, cz + nz * tunnel.radius);
      normals.push(-nx, -ny, -nz);
      uvs.push(side / sides, t * length / 4);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < sides; side++) {
      const a = ring * (sides + 1) + side;
      const b = a + sides + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { positions, normals, uvs, indices };
}

export function tunnelOpenings(tunnel: Tunnel, heightAt: (x: number, z: number) => number) {
  const startOpen = heightAt(tunnel.ax, tunnel.az) <= tunnel.ay + tunnel.radius + 0.4;
  const endOpen = heightAt(tunnel.bx, tunnel.bz) <= tunnel.by + tunnel.radius + 0.4;
  return { startOpen, endOpen };
}

import type { Tunnel, Vec3 } from "./schema.ts";

export function segmentDistance(tunnel: Tunnel, x: number, y: number, z: number): number {
  const abx = tunnel.bx - tunnel.ax;
  const aby = tunnel.by - tunnel.ay;
  const abz = tunnel.bz - tunnel.az;
  const length = abx * abx + aby * aby + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((x - tunnel.ax) * abx + (y - tunnel.ay) * aby + (z - tunnel.az) * abz) / length));
  return Math.hypot(x - (tunnel.ax + abx * t), y - (tunnel.ay + aby * t), z - (tunnel.az + abz * t));
}

export function tunnelFloorAt(tunnels: Tunnel[] | undefined, x: number, z: number): number | null {
  let floor: number | null = null;
  for (const tunnel of tunnels ?? []) {
    const abx = tunnel.bx - tunnel.ax;
    const abz = tunnel.bz - tunnel.az;
    const length = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((x - tunnel.ax) * abx + (z - tunnel.az) * abz) / length));
    const px = tunnel.ax + abx * t;
    const pz = tunnel.az + abz * t;
    if (Math.hypot(x - px, z - pz) > tunnel.radius * 0.82) continue;
    const y = tunnel.ay + (tunnel.by - tunnel.ay) * t - tunnel.radius + 0.35;
    floor = floor == null ? y : Math.min(floor, y);
  }
  return floor;
}

export function nearTunnelMouth(tunnels: Tunnel[] | undefined, x: number, z: number): boolean {
  return (tunnels ?? []).some((tunnel) =>
    Math.hypot(x - tunnel.ax, z - tunnel.az) < tunnel.radius + 1.4 ||
    Math.hypot(x - tunnel.bx, z - tunnel.bz) < tunnel.radius + 1.4,
  );
}

export function insideTunnel(tunnels: Tunnel[] | undefined, x: number, y: number, z: number): boolean {
  return (tunnels ?? []).some((tunnel) => segmentDistance(tunnel, x, y, z) < tunnel.radius);
}

export function hillside(heightAt: (x: number, z: number) => number, x: number, z: number, dx: number, dz: number): boolean {
  const here = heightAt(x, z);
  const ahead = heightAt(x + dx * 3, z + dz * 3);
  const side = Math.abs(heightAt(x + 1.6, z) - heightAt(x - 1.6, z)) + Math.abs(heightAt(x, z + 1.6) - heightAt(x, z - 1.6));
  return ahead - here > 1.1 || side > 2.4;
}

export function carveTunnel(
  tunnels: Tunnel[],
  hit: Vec3,
  direction: Vec3,
  amount: number,
  fill: boolean,
): Tunnel[] {
  const length = Math.hypot(direction.x, direction.z) || 1;
  let dx = direction.x / length;
  let dz = direction.z / length;
  const nearest = tunnels
    .map((tunnel) => ({ tunnel, dist: Math.min(Math.hypot(hit.x - tunnel.ax, hit.z - tunnel.az), Math.hypot(hit.x - tunnel.bx, hit.z - tunnel.bz)) }))
    .sort((a, b) => a.dist - b.dist)[0];
  if (fill) {
    if (!nearest || nearest.dist > 8) return tunnels;
    const radius = nearest.tunnel.radius - Math.max(0.25, amount);
    if (radius < 0.7) return tunnels.filter((tunnel) => tunnel.id !== nearest.tunnel.id);
    return tunnels.map((tunnel) => tunnel.id === nearest.tunnel.id ? { ...tunnel, radius } : tunnel);
  }
  const step = 2.2 + amount * 2.4;
  if (nearest && nearest.dist < 4) {
    return tunnels.map((tunnel) => {
      if (tunnel.id !== nearest.tunnel.id) return tunnel;
      const growA = Math.hypot(hit.x - tunnel.ax, hit.z - tunnel.az) < Math.hypot(hit.x - tunnel.bx, hit.z - tunnel.bz);
      return growA
        ? { ...tunnel, ax: tunnel.ax - dx * step, az: tunnel.az - dz * step, radius: Math.min(3.2, tunnel.radius + amount * 0.15) }
        : { ...tunnel, bx: tunnel.bx + dx * step, bz: tunnel.bz + dz * step, radius: Math.min(3.2, tunnel.radius + amount * 0.15) };
    });
  }
  const floor = hit.y;
  return [...tunnels, {
    id: `tunnel-${Math.random().toString(36).slice(2, 9)}`,
    ax: hit.x,
    ay: floor + 1.7,
    az: hit.z,
    bx: hit.x + dx * (6 + step),
    by: floor + 1.7,
    bz: hit.z + dz * (6 + step),
    radius: 2.05,
  }];
}

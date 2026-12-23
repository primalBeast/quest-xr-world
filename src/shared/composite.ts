export const COMPOSITE_SHAPES = ["box", "sphere", "cylinder", "cone", "torus", "capsule", "dodecahedron", "octahedron", "plane"] as const;
export const COMPOSITE_ANIMS = ["bob", "wing_flap", "spin", "sway", "pulse", "breathe"] as const;

export type CompositeShape = (typeof COMPOSITE_SHAPES)[number];
export type CompositeAnimKind = (typeof COMPOSITE_ANIMS)[number];

export interface CompositeAnim {
  kind: CompositeAnimKind;
  speed?: number;
  amp?: number;
  phase?: number;
  axis?: "x" | "y" | "z";
}

export interface CompositePart {
  shape: CompositeShape;
  pos: [number, number, number];
  rot: [number, number, number];
  scale: [number, number, number];
  color: string;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  anim?: CompositeAnim;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function finite(value: unknown, fallback: number, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function triple(value: unknown, fallback: [number, number, number], min: number, max: number): [number, number, number] {
  const list = Array.isArray(value) ? value : fallback;
  return [finite(list[0], fallback[0], min, max), finite(list[1], fallback[1], min, max), finite(list[2], fallback[2], min, max)];
}

export function validateCompositeParts(input: unknown): CompositePart[] {
  if (!Array.isArray(input) || input.length < 1) throw new Error("Composite parts required");
  if (input.length > 80) throw new Error("Composite objects can have at most 80 parts");
  return input.map((raw, index) => {
    const part = (raw ?? {}) as Record<string, unknown>;
    const shape = String(part.shape ?? "");
    if (!COMPOSITE_SHAPES.includes(shape as CompositeShape)) throw new Error(`Invalid shape on part ${index}`);
    const color = String(part.color ?? "");
    if (!HEX.test(color)) throw new Error(`Invalid color on part ${index}`);
    const next: CompositePart = {
      shape: shape as CompositeShape,
      pos: triple(part.pos, [0, 0, 0], -40, 40),
      rot: triple(part.rot, [0, 0, 0], -Math.PI * 4, Math.PI * 4),
      scale: triple(part.scale, [1, 1, 1], 0.05, 20),
      color,
    };
    if (part.roughness != null) next.roughness = finite(part.roughness, 0.6, 0, 1);
    if (part.metalness != null) next.metalness = finite(part.metalness, 0.05, 0, 1);
    if (part.emissive != null) {
      const emissive = String(part.emissive);
      if (!HEX.test(emissive)) throw new Error(`Invalid emissive on part ${index}`);
      next.emissive = emissive;
    }
    if (part.emissiveIntensity != null) next.emissiveIntensity = finite(part.emissiveIntensity, 0.4, 0, 4);
    if (part.opacity != null) next.opacity = finite(part.opacity, 1, 0.05, 1);
    if (part.anim && typeof part.anim === "object") {
      const anim = part.anim as Record<string, unknown>;
      const kind = String(anim.kind ?? "");
      if (!COMPOSITE_ANIMS.includes(kind as CompositeAnimKind)) throw new Error(`Invalid animation on part ${index}`);
      const axis = anim.axis === "x" || anim.axis === "z" ? anim.axis : "y";
      next.anim = {
        kind: kind as CompositeAnimKind,
        speed: finite(anim.speed, 1, 0.05, 8),
        amp: finite(anim.amp, 0.2, 0.01, 2),
        phase: finite(anim.phase, 0, -Math.PI * 4, Math.PI * 4),
        axis,
      };
    }
    return next;
  });
}

export function dragonRecipe(): CompositePart[] {
  return [
    { shape: "capsule", pos: [0, 1.1, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 1.8, 1.1], color: "#3f7a45", roughness: 0.55, anim: { kind: "breathe", speed: 1.2, amp: 0.06 } },
    { shape: "sphere", pos: [0, 1.55, 1.35], rot: [0, 0, 0], scale: [0.9, 0.75, 1.05], color: "#4d8d4a" },
    { shape: "cone", pos: [0, 1.45, 2.05], rot: [Math.PI / 2, 0, 0], scale: [0.45, 0.8, 0.45], color: "#d7b15a" },
    { shape: "sphere", pos: [-0.22, 1.75, 1.55], rot: [0, 0, 0], scale: [0.16, 0.16, 0.16], color: "#f2d36b", emissive: "#f2d36b", emissiveIntensity: 0.6 },
    { shape: "sphere", pos: [0.22, 1.75, 1.55], rot: [0, 0, 0], scale: [0.16, 0.16, 0.16], color: "#f2d36b", emissive: "#f2d36b", emissiveIntensity: 0.6 },
    { shape: "cone", pos: [-0.28, 2.05, 1.15], rot: [0.2, 0, 0.3], scale: [0.18, 0.55, 0.18], color: "#efe6c8" },
    { shape: "cone", pos: [0.28, 2.05, 1.15], rot: [0.2, 0, -0.3], scale: [0.18, 0.55, 0.18], color: "#efe6c8" },
    { shape: "box", pos: [-1.35, 1.45, 0.1], rot: [0, 0, 0.35], scale: [2.2, 0.08, 1.1], color: "#2f6238", anim: { kind: "wing_flap", speed: 2.4, amp: 0.55, axis: "z" } },
    { shape: "box", pos: [1.35, 1.45, 0.1], rot: [0, 0, -0.35], scale: [2.2, 0.08, 1.1], color: "#2f6238", anim: { kind: "wing_flap", speed: 2.4, amp: 0.55, axis: "z", phase: Math.PI } },
    { shape: "cylinder", pos: [-0.35, 0.45, 0.35], rot: [0, 0, 0], scale: [0.28, 0.9, 0.28], color: "#356b3c" },
    { shape: "cylinder", pos: [0.35, 0.45, 0.35], rot: [0, 0, 0], scale: [0.28, 0.9, 0.28], color: "#356b3c" },
    { shape: "cylinder", pos: [-0.32, 0.42, -0.55], rot: [0, 0, 0], scale: [0.26, 0.84, 0.26], color: "#356b3c" },
    { shape: "cylinder", pos: [0.32, 0.42, -0.55], rot: [0, 0, 0], scale: [0.26, 0.84, 0.26], color: "#356b3c" },
    { shape: "cone", pos: [0, 1.15, -1.7], rot: [-Math.PI / 2, 0, 0], scale: [0.35, 1.6, 0.35], color: "#3f7a45", anim: { kind: "sway", speed: 1.4, amp: 0.25, axis: "y" } },
    { shape: "dodecahedron", pos: [0, 1.35, 0.2], rot: [0, 0, 0], scale: [0.35, 0.28, 0.7], color: "#c9843a", metalness: 0.2 },
  ];
}

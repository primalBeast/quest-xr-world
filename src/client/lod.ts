import * as T from "three";
import { lodChoice, lodDither, type LodBand, type LodLevel } from "../shared/lod.ts";

export type LodBuilder = (level: LodLevel) => T.Object3D;

interface BoundLod {
  root: T.Object3D;
  band: LodBand;
  build: LodBuilder;
  current: number;
  shown: T.Object3D | null;
  fading: T.Object3D | null;
}

const bound: BoundLod[] = [];

function setFade(object: T.Object3D, mix: number, keep: boolean) {
  object.traverse((child) => {
    if (!(child instanceof T.Mesh) && !(child instanceof T.Sprite)) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      material.transparent = mix > 0 && mix < 1 ? true : material.transparent;
      material.opacity = keep ? 1 - mix : mix;
      material.depthWrite = material.opacity > 0.98;
      material.needsUpdate = true;
    }
  });
}

/** Attach a LOD builder to a root. Astra's character and foliage modules can call this. */
export function bindLod(root: T.Object3D, band: LodBand, build: LodBuilder) {
  const existing = bound.find((item) => item.root === root);
  if (existing) {
    existing.band = band;
    existing.build = build;
    existing.current = -2;
    return;
  }
  bound.push({ root, band, build, current: -2, shown: null, fading: null });
}

export function unbindLod(root: T.Object3D) {
  const index = bound.findIndex((item) => item.root === root);
  if (index >= 0) bound.splice(index, 1);
}

export function updateBoundLods(x: number, z: number) {
  for (const item of bound) {
    const distance = Math.hypot(item.root.position.x - x, item.root.position.z - z);
    const choice = lodChoice(distance, item.band, item.current);
    item.root.visible = choice.level >= 0;
    if (choice.level === -1) continue;
    if (choice.level !== item.current || !item.shown) {
      if (item.shown) item.root.remove(item.shown);
      if (item.fading) item.root.remove(item.fading);
      item.shown = item.build(choice.level as LodLevel);
      item.root.add(item.shown);
      item.fading = null;
      item.current = choice.level;
    }
    if (choice.mix > 0 && choice.next !== choice.level && choice.next !== -1) {
      if (!item.fading) {
        item.fading = item.build(choice.next as LodLevel);
        item.root.add(item.fading);
      }
      setFade(item.shown!, choice.mix, true);
      setFade(item.fading, choice.mix, false);
      // Screen-door bias keeps the nearer level readable while the next fades in.
      item.shown!.visible = lodDither(item.root.position.x, item.root.position.z) > choice.mix * 0.15;
      item.fading.visible = true;
    } else if (item.fading) {
      item.root.remove(item.fading);
      item.fading = null;
      if (item.shown) {
        item.shown.visible = true;
        setFade(item.shown, 0, true);
      }
    }
  }
}

export function boundLodCount() {
  return bound.length;
}

const fading = new WeakMap<T.Object3D, { until: number; from: T.Object3D; to: T.Object3D }>();

function paint(object: T.Object3D, opacity: number) {
  object.traverse((child) => {
    if (!(child instanceof T.Mesh) && !(child instanceof T.Sprite)) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    const next = materials.map((material) => {
      const copy = material.userData.lodClone ? material : material.clone();
      copy.userData.lodClone = true;
      copy.transparent = opacity < 0.98 || material.transparent;
      copy.opacity = opacity;
      copy.depthWrite = opacity > 0.92;
      return copy;
    });
    child.material = Array.isArray(child.material) ? next : next[0];
  });
}

/** Keep the previous level visible while the next one fades in. */
export function crossfadeLevel(root: T.Object3D, previous: T.Object3D | undefined, next: T.Object3D, now: number, seconds = 0.45) {
  if (previous && previous !== next) {
    root.add(previous);
    fading.set(root, { until: now + seconds, from: previous, to: next });
    paint(previous, 1);
    paint(next, 0);
  }
}

export function advanceCrossfade(root: T.Object3D, now: number) {
  const fade = fading.get(root);
  if (!fade) return;
  const left = fade.until - now;
  const mix = Math.min(1, Math.max(0, 1 - left / 0.45));
  paint(fade.from, 1 - mix);
  paint(fade.to, mix);
  if (mix >= 1) {
    fade.from.removeFromParent();
    paint(fade.to, 1);
    fading.delete(root);
  }
}

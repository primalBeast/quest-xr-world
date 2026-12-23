import * as THREE from "three";

const DURATION_MS = 1400;
const MOTE_COUNT = 28;

interface MaterialSnapshot {
  material: THREE.Material;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
}

interface Beam {
  root: THREE.Object3D;
  startedAt: number;
  column: THREE.Mesh;
  motes: THREE.Points;
  motePhase: Float32Array;
  snapshots: MaterialSnapshot[];
  height: number;
  radius: number;
}

const columnGeometry = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true);
const moteGeometry = new THREE.BufferGeometry();
const motePositions = new Float32Array(MOTE_COUNT * 3);
moteGeometry.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));

const beams: Beam[] = [];
const scratchBox = new THREE.Box3();
const scratchSize = new THREE.Vector3();
const scratchCenter = new THREE.Vector3();

function snapshotMaterials(root: THREE.Object3D): MaterialSnapshot[] {
  const snapshots: MaterialSnapshot[] = [];
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const standard = material as THREE.MeshStandardMaterial;
      snapshots.push({
        material,
        opacity: material.opacity,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
        emissive: standard.emissive ? standard.emissive.clone() : undefined,
        emissiveIntensity: standard.emissiveIntensity,
      });
      material.transparent = true;
      material.opacity = Math.min(material.opacity, 0.08);
      material.depthWrite = false;
      if (standard.emissive) {
        standard.emissive.set("#7fe7ff");
        standard.emissiveIntensity = 1.4;
      }
      material.needsUpdate = true;
    }
  });
  return snapshots;
}

function restoreMaterials(snapshots: MaterialSnapshot[]) {
  for (const snap of snapshots) {
    snap.material.opacity = snap.opacity;
    snap.material.transparent = snap.transparent;
    snap.material.depthWrite = snap.depthWrite;
    const standard = snap.material as THREE.MeshStandardMaterial;
    if (snap.emissive && standard.emissive) standard.emissive.copy(snap.emissive);
    if (snap.emissiveIntensity != null) standard.emissiveIntensity = snap.emissiveIntensity;
    snap.material.needsUpdate = true;
  }
}

export function beginTransporter(root: THREE.Object3D, scene: THREE.Scene) {
  if (root.userData.transporter) return;
  scratchBox.setFromObject(root);
  scratchBox.getSize(scratchSize);
  scratchBox.getCenter(scratchCenter);
  const height = Math.max(1.2, scratchSize.y + 0.8);
  const radius = Math.max(0.35, Math.max(scratchSize.x, scratchSize.z) * 0.65);
  const column = new THREE.Mesh(
    columnGeometry,
    new THREE.MeshBasicMaterial({
      color: 0x8fe7ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  column.scale.set(radius, height, radius);
  const phases = new Float32Array(MOTE_COUNT);
  for (let i = 0; i < MOTE_COUNT; i++) phases[i] = i / MOTE_COUNT;
  const motes = new THREE.Points(
    moteGeometry.clone(),
    new THREE.PointsMaterial({
      color: 0xf0c27a,
      size: 0.045,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  const beamRoot = new THREE.Group();
  beamRoot.add(column, motes);
  beamRoot.position.copy(scratchCenter);
  scene.add(beamRoot);
  const beam: Beam = {
    root,
    startedAt: performance.now(),
    column,
    motes,
    motePhase: phases,
    snapshots: snapshotMaterials(root),
    height,
    radius,
  };
  root.userData.transporter = beam;
  beams.push(beam);
}

export function tickTransporters(now: number, scene: THREE.Scene) {
  for (let i = beams.length - 1; i >= 0; i--) {
    const beam = beams[i];
    const t = Math.min(1, (now - beam.startedAt) / DURATION_MS);
    const fadeIn = Math.min(1, t / 0.18);
    const fadeOut = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
    const glow = fadeIn * fadeOut;
    const materialize = Math.min(1, Math.max(0, (t - 0.12) / 0.7));
    (beam.column.material as THREE.MeshBasicMaterial).opacity = 0.42 * glow;
    (beam.column.material as THREE.MeshBasicMaterial).color.set(t < 0.5 ? 0x8fe7ff : 0xf0c27a);
    beam.column.position.y = Math.sin(now * 0.012) * 0.03;
    const positions = beam.motes.geometry.getAttribute("position");
    for (let m = 0; m < MOTE_COUNT; m++) {
      const phase = (beam.motePhase[m] + t * 1.4) % 1;
      const angle = phase * Math.PI * 6 + m;
      positions.setXYZ(
        m,
        Math.cos(angle) * beam.radius * 0.7,
        -beam.height * 0.45 + phase * beam.height,
        Math.sin(angle) * beam.radius * 0.7,
      );
    }
    positions.needsUpdate = true;
    (beam.motes.material as THREE.PointsMaterial).opacity = 0.95 * glow;
    for (const snap of beam.snapshots) {
      snap.material.opacity = snap.opacity * (0.08 + 0.92 * materialize);
      const standard = snap.material as THREE.MeshStandardMaterial;
      if (standard.emissive) standard.emissiveIntensity = 1.4 * (1 - materialize) + (snap.emissiveIntensity ?? 0) * materialize;
    }
    if (t >= 1) {
      restoreMaterials(beam.snapshots);
      scene.remove(beam.column.parent!);
      (beam.column.material as THREE.Material).dispose();
      beam.motes.geometry.dispose();
      (beam.motes.material as THREE.Material).dispose();
      beam.root.userData.transporter = null;
      beams.splice(i, 1);
    }
  }
}

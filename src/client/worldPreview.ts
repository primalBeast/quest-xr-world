import { island } from "../shared/heightmap.ts";
import * as THREE from "three";
import type { WorldState } from "../shared/schema.ts";
import { sampleHeight } from "../shared/terrain.ts";

export class WorldPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 420 / 280, 0.1, 800);
  private root = new THREE.Group();
  private yaw = 0.6;
  private dragging = false;
  private lastX = 0;
  private frame = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    this.scene.add(this.root);
    this.scene.add(new THREE.HemisphereLight(0xffe2c4, 0x345, 1.1));
    const sun = new THREE.DirectionalLight(0xffd2a1, 1.6);
    sun.position.set(40, 60, 20);
    this.scene.add(sun);
    this.camera.position.set(90, 55, 90);
    this.camera.lookAt(0, 4, 0);
    canvas.addEventListener("pointerdown", (event) => {
      this.dragging = true;
      this.lastX = event.clientX;
    });
    canvas.addEventListener("pointerup", () => {
      this.dragging = false;
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      this.yaw += (event.clientX - this.lastX) * 0.01;
      this.lastX = event.clientX;
    });
    const tick = () => {
      this.frame = requestAnimationFrame(tick);
      if (!this.dragging) this.yaw += 0.004;
      this.root.rotation.y = this.yaw;
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  show(state: WorldState): void {
    this.root.clear();
    const rules = state.biomeRules;
    const deltas = new Map(state.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, chunk]));
    const scale=rules.preset==="middle-earth" && island ? island.grid.size/160 : 1;
    const size = scale>1 ? 144 : 48;
    const geo = new THREE.PlaneGeometry(220, 220, size, size);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = sampleHeight(x*scale, z*scale, rules, deltas)/scale;
      pos.setY(i, h);
      const water = h < rules.waterLevel/scale;
      colors[i * 3] = water ? 0.08 : 0.35;
      colors[i * 3 + 1] = water ? 0.32 : 0.55;
      colors[i * 3 + 2] = water ? 0.48 : 0.28;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    this.root.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(150, 40),
      new THREE.MeshStandardMaterial({ color: "#1f8f9a", transparent: true, opacity: 0.72, roughness: 0.15 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = rules.waterLevel/scale;
    this.root.add(water);
    for (const object of state.objects.slice(0, 80)) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1.1, 8, 6),
        new THREE.MeshStandardMaterial({ color: object.templateId.includes("tree") ? "#2f6b32" : "#c4a574" }),
      );
      mesh.position.set(object.position.x/scale, object.position.y/scale + 1.2, object.position.z/scale);
      this.root.add(mesh);
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
  }
}

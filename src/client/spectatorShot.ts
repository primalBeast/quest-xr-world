import * as THREE from "three";

// Mono view used for bug reports and capture_viewpoint while the headset is presenting.
// The WebXR compositor owns the canvas, so the shot is rendered to an offscreen target.
export function spectatorJpeg(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  source: THREE.Camera,
  width = 1280,
  height = 720,
): string {
  const target = new THREE.WebGLRenderTarget(width, height, { samples: 0 });
  const camera = new THREE.PerspectiveCamera(72, width / height, 0.08, Math.max(80, (source as THREE.PerspectiveCamera).far || 800));
  camera.position.setFromMatrixPosition(source.matrixWorld);
  camera.quaternion.setFromRotationMatrix(source.matrixWorld);
  camera.updateMatrixWorld(true);
  const previous = renderer.getRenderTarget();
  const xrEnabled = renderer.xr.enabled;
  const pixels = new Uint8Array(width * height * 4);
  try {
    renderer.xr.enabled = false;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  } finally {
    renderer.setRenderTarget(previous);
    renderer.xr.enabled = xrEnabled;
    target.dispose();
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * width * 4;
    image.data.set(pixels.subarray(src, src + width * 4), y * width * 4);
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.72);
}

export function headsetSpectatorCamera(rig: THREE.Object3D, head: THREE.Object3D, far: number): THREE.PerspectiveCamera {
  rig.updateMatrixWorld(true);
  head.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, far);
  const position = new THREE.Vector3().copy(head.position).applyQuaternion(rig.quaternion).add(rig.position);
  const quaternion = rig.quaternion.clone().multiply(head.quaternion);
  camera.position.copy(position);
  camera.quaternion.copy(quaternion);
  camera.updateMatrixWorld(true);
  return camera;
}

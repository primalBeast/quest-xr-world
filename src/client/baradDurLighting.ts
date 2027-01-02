import * as T from "three";

// Terrain uses absolute world coordinates, the cloud highlight uses the
// rebased scene coordinates of cameraPosition. W is zero without a live Eye.
export const searchOrigin=new T.Uniform(new T.Vector3());
export const searchAxis=new T.Uniform(new T.Vector3());
export const cloudLight=new T.Uniform(new T.Vector4(0,0,0,0));
export const searchStrength=new T.Uniform(0);
export const beamWidth="(12.+.115*along)";

export function aimSearchlight(eye:T.Object3D,origin:{x:number;z:number},glow:number){
  eye.getWorldPosition(searchOrigin.value);
  eye.getWorldDirection(searchAxis.value);
  searchStrength.value=glow;
  const p=searchOrigin.value,a=searchAxis.value;
  cloudLight.value.set(p.x+160*a.x,p.y+160*a.y,p.z+160*a.z,glow);
  p.x+=origin.x;
  p.z+=origin.z;
}

import * as T from "three";

// Count GPU submissions after LOD selection, including full instance counts
// and index buffers (even degenerate terrain stitch triangles).
export function measureView(root:T.Object3D,camera:T.Camera){
  camera.updateMatrixWorld();
  root.updateMatrixWorld(true);
  const view=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let triangles=0,calls=0;
  root.traverseVisible(mesh=>{
    if(mesh instanceof T.Sprite && view.intersectsSprite(mesh)){
      calls++;triangles+=2;
    }
    if(!(mesh instanceof T.Mesh) || !mesh.material.visible || (mesh.frustumCulled && !view.intersectsObject(mesh)))return;
    const instances=mesh instanceof T.InstancedMesh?mesh.count:1;
    if(!instances)return;
    const g=mesh.geometry;
    triangles+=instances*(g.index?.count??g.attributes.position.count)/3;
    calls++;
  });
  return {triangles,calls};
}

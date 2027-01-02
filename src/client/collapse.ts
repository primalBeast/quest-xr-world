import * as T from "three";
import { posts } from "../shared/structure.ts";
export { collapseField } from "./debris.ts";

const timbers = new T.MeshStandardMaterial({color:0x54301d,roughness:.91});
const postGeometry = new T.BoxGeometry(.26,1,.26);

export function frame(root:T.Group, dock=false, village=false, stall=false) {
  posts(dock,village,stall).forEach((p,i)=>{
    const post=new T.Mesh(postGeometry,timbers);
    post.position.set(p.x,p.y,p.z);
    post.scale.y=p.height;
    post.castShadow=true;
    post.userData.post=i;
    root.add(post);
  });
}

// Separate log courses give the walls actual thickness and individual falling pieces.
export function walls(root:T.Group,body:T.Mesh<T.BoxGeometry,T.Material>) {
  const {width:w,height:h,depth:d}=body.geometry.parameters;
  const front = new T.BoxGeometry(w,h/4-.008,.14);
  const side = new T.BoxGeometry(.14,h/4-.008,d-.28);
  for (let i=0;i<4;i++) for (const sign of [-1,1]) {
    const a=new T.Mesh(front,body.material), b=new T.Mesh(side,body.material);
    a.position.set(0,h*(i+.5)/4,sign*(d/2-.07));
    b.position.set(sign*(w/2-.07),a.position.y,0);
    a.castShadow=b.castShadow=a.receiveShadow=b.receiveShadow=true;
    root.add(a,b);
  }
}

export function syncPosts(root:T.Object3D, mask:number) {
  root.userData.syncPosts?.(mask);
  for (const mesh of root.children) {
    if (mesh.userData.post!==undefined) mesh.visible=!(mask & (1<<mesh.userData.post));
  }
}

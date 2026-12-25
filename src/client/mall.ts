import * as T from "three";
import { layout } from "../shared/catalog.ts";
import type { WorldState } from "../shared/schema.ts";

// The arcade is scenery. Only the saved exhibits participate in pickup and editing.
export const arcade = new T.Group();
const signatures = new WeakMap<T.Group,string>();
export function syncArcade(state:WorldState, group=arcade, endZ=Infinity) {
  const aisles = state.biomeRules.preset==="object-mall" ? layout(state.templates) : [];
  const key = JSON.stringify(aisles.map(a=>a.bays.map(b=>[b.item.id,b.item.name])));
  if (key===signatures.get(group)) return;
  signatures.set(group,key);
  group.traverse(o=>{
    if (!(o instanceof T.Mesh)) return;
    if (o instanceof T.InstancedMesh) o.dispose();
    o.material.map?.dispose();
    o.material.dispose();
    o.geometry.dispose();
  });
  group.clear();
  if (!aisles.length) return;
  const end=Math.min(endZ,aisles.at(-1)!.bays.at(-1)!.z+5);
  const batches=new Map<number,T.Matrix4[]>();
  function beam(color:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0) {
    const m=new T.Matrix4().makeRotationZ(angle).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    if (!batches.has(color)) batches.set(color,[]);
    batches.get(color)!.push(m);
  }
  const brass=0xba8850, slate=0x193044, mint=0x92ffe2, gold=0xffd899;
  function plaque(title:string,sub:string,x:number,y:number,z:number,width:number,yaw:number) {
    const canvas=document.createElement("canvas");
    canvas.width=768; canvas.height=192;
    const c=canvas.getContext("2d")!;
    c.fillStyle="#0d2332"; c.fillRect(0,0,768,192);
    c.strokeStyle="#d6ac68"; c.lineWidth=4; c.strokeRect(9,9,750,174);
    c.textAlign="center"; c.fillStyle="#a6f3df"; c.font="bold 31px sans-serif";
    c.fillText(sub.toUpperCase(),384,62,704);
    c.fillStyle="#fff4d8"; c.font="bold 68px Georgia, serif";
    c.fillText(title,384,143,710);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const sign=new T.Mesh(new T.PlaneGeometry(width,width/4),new T.MeshBasicMaterial({map,toneMapped:false}));
    sign.position.set(x,y,z); sign.rotation.y=yaw;
    group.add(sign);
    return sign;
  }
  const length=end-2, center=2+length/2;
  beam(slate,0,-.08,center,23,.18,length);
  for (let z=3;z<end;z+=2) {
    beam(z%4===1 ? 0x667986 : 0x738695,0,.014,z,4.96,.01,1.96);
  }
  for (const side of [-1,1]) {
    beam(gold,side*2.54,.022,center,.055,.015,length);
    beam(brass,side*11,9,center,.5,.35,length);
    beam(mint,side*10.74,8.94,center,.045,.06,length);
    beam(0x87d5ea,side*5.5,10.7,center,11.52,.04,length,-side*.3);
  }
  for (let z=1.5;z<=end;z+=9) {
    for (const side of [-1,1]) {
      beam(slate,side*11,4.5,z,.42,9,.42);
      beam(brass,side*11,.56,z,.7,1.12,.7);
      beam(brass,side*5.5,10.62,z,11.7,.28,.22,-side*.3);
      beam(gold,side*5.5,10.46,z,11.7,.04,.12,-side*.3);
    }
  }
  aisles.forEach(({name,start,bays},i)=>{
    if (start>end) return;
    const z=start-4.5;
    beam(slate,0,5.3,z,22,.22,.25);
    beam(brass,0,5.15,z,22,.08,.26);
    const number=String(i+1).padStart(2,"0");
    plaque(name,"Object Mall   /   "+number,0,4.4,z-.16,6,Math.PI);
    plaque(name,"Object Mall   /   "+number,0,4.4,z+.16,6,0);
    for (const bay of bays) {
      if (bay.z>end) continue;
      const side=Math.sign(bay.x);
      beam(0x344e5b,side*6.8,.016,bay.z,8,.014,8.6);
      beam(mint,side*2.82,.029,bay.z,.04,.014,8.6);
      beam(brass,side*2.98,.42,bay.z,.09,.84,.09);
      const sign=plaque(bay.item.name,name,side*2.9,.88,bay.z,2.15,bay.yaw);
      sign.userData.objectId="exhibit-"+bay.item.id;
    }
  });
  for (const [color,matrices] of batches) {
    const material=color===mint || color===gold ? new T.MeshBasicMaterial({color,toneMapped:false})
      : new T.MeshStandardMaterial({color, roughness:.39, metalness:color===brass?.6:.15,
        ...(color===0x87d5ea ? {transparent:true,opacity:.19,depthWrite:false,side:T.DoubleSide} : {})});
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    group.add(mesh);
  }
}

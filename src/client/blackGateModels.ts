import * as T from "three";
import { stableRangeLod } from "../shared/lod.ts";
import {
  blackGateScree, ridgeRadius, blackGateBastions, blackGateLeaves, blackGatePanels, blackGatePosts, blackGateRanges,
  blackGateRidges, blackGateRubble, blackGateSite, blackGateSpikes, blackGateSpurs,
  blackGateTowers, blackGateWall, toothProfile, walkHeight
} from "../shared/blackGate.ts";
import { Kit, type Finish } from "./shireModels.ts";
import { project } from "./shireMaterials.ts";
import { masonry, steel, crag, skyline, slit } from "./blackGateMaterials.ts";

const {sin,cos,PI}=Math,tau=2*PI;
const iron=0x313539,scale=0x41464b,edge=0x565e66,coal=0x191c21,black=0x080709;
const noise=(i:number)=>.5+.5*sin(i*57.17+14*sin(i*41.3));

class Gate extends Kit {
  // Author a bay in its tangent plane, or a rib facing radially outward.
  x=0; z=0; yaw=0;
  frame(x=0,z=0,yaw=0){this.x=x;this.z=z;this.yaw=yaw;}
  override material(k:Finish){
    if(k==="produce")return skyline;
    if(k==="metal")return slit;
    return k==="slate"?steel:k==="dirt"?crag:masonry;
  }
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    const a=this.yaw;
    super.add(g,this.detail?k:"produce",c,this.x+x*cos(a)+z*sin(a),y,
      this.z+z*cos(a)-x*sin(a),rz,rx,ry+a);
  }
  // A forged point, canted out of the face or hooked over the parapet.
  spike(x:number,y:number,z:number,r:number,h:number,out=0){
    const length=Math.hypot(h,out),angle=Math.atan2(out,h);
    const g=new T.ConeGeometry(r,length,this.near?6:4,1,true).scale(1,1,.71).toNonIndexed();
    g.computeVertexNormals();
    this.add(g,"slate",scale,x,y+h/2,z+out/2,0,angle);
    if(this.near && r>1.4)this.add(new T.CylinderGeometry(.91*r,1.15*r,.63,6),"slate",edge,
      x,y+.2*cos(angle),z+.2*sin(angle),0,angle);
  }
  stud(x:number,y:number,z:number,r=.19){
    this.add(new T.OctahedronGeometry(r).scale(1,1,.68),"slate",edge,x,y,z);
  }
}

function curtain(k:Gate,door:boolean,w:number,d:number){
  const {height}=blackGateWall,{topHeight,projection,faceY,radius,pitch}=blackGateSpikes;
  const f=d/2,n=Math.round(w/pitch),step=w/n,deck=door?height:walkHeight;
  // The core spans the entire bay, including a buried sill. Cladding
  // laps the core on both sides, so joints never expose the landscape.
  k.box("slate",iron,0,deck/2-1,0,w,deck+2,d);
  if(k.detail){
    const courses=door?5:6, rise=(door?height:42)/courses;
    for(let j=0;j<courses;j++){
      const plate=noise(j+Math.round(k.x)*31);
      k.box("slate",plate>.5?0x33373b:0x2c3035,0,(j+.5)*rise,0,w,rise-.08,d+.42+.16*plate);
    }
  }
  if(!door){
    k.box("slate",iron,0,(height+deck)/2,f-.75,w,height-deck,1.5);
    k.box("stone",scale,0,deck-.7,-f-2.45,w,1.4,5.1);
    if(k.detail){
      k.box("slate",iron,0,deck+.58,-9.8,w,1.16,.45);
      k.box("slate",scale,0,deck-5,-f-2,1.7,10,1.65,0,-.51);
      k.box("stone",coal,0,20,-f,2.1,42,1.3);
    }
  }
  for(let i=0;i<n;i++){
    const x=(i+.5)*step-w/2;
    k.spike(x,height-.4,f-.7,radius,topHeight+.4+(door?2*cos(i*PI):0),1.1);
    k.spike(x,faceY,f,1.68,-6,projection);
    k.spike(x,faceY,-f,1.33,-6,-projection);
    if(!k.detail)continue;
    // A flared shoe carries the vertical blade up to the overhanging breastwork.
    k.box("slate",coal,x,21,0,door?1.3:.94,42,d+1.36);
    k.box("slate",scale,x,3.8,f+.83,1.38,8.6,1.7,0,-.28);
    k.box("slate",scale,x,44,f+.85,1.88,8,2,0,-.29);
    k.box("slate",iron,x,51,f+.48,step*.93,6,1.38);
    for(const y of [15,29]){
      k.spike(x,y,f+.54,1.1,-4.8,7.6);
      k.spike(x,y,-f-.54,1.1,-4.8,-7.6);
    }
    if(!k.near)continue;
    k.box("slate",edge,x,23,f+.66,.19,33,.19);
    for(let j=0;j<(door?5:6);j++){
      const y=(j+.5)*(door?10.8:7);
      for(const sign of [-1,1]){
        k.stud(x+sign*(step/2-.37),y+2.2,f+.3);
        k.stud(x+sign*(step/2-.37),y+2.2,-f-.3);
      }
      k.spike(x,y+1,f+.69,.22,-.48,.83);
    }
    for(const u of [-.34,0,.34]){
      k.box("slate",scale,x+step*u,51,f+1.18,.26,6.27,.29);
      for(const y of [49,53])k.stud(x+step*u,y,f+1.33);
    }
    k.spike(x,48,-f,.47,2.9,-.71);
  }
  if(!k.detail)return;
  // Through-straps wrap both faces. Keep the rear walk clear above the deck.
  for(const y of door?[1,10.8,21.6,32.4,43.2,53]:[1,14,28,40,47]){
    const h=door?2.4:1.48;
    k.box("slate",scale,0,y,0,w,h,d+1.59);
    if(k.near)k.box("slate",edge,0,y+h/2-.09,0,w,.15,d+1.7);
  }
  if(door){
    for(const sign of [-1,1]){
      k.box("slate",scale,sign*(w/2-1.24),27,0,2.46,54.6,d+2);
      k.box("slate",iron,sign*(w/2-1.24),27,f+1,.66,55,.56);
      if(k.near)for(let j=0;j<26;j++)k.stud(sign*(w/2-1.24),1+2*j,f+1.29,.28);
    }
    for(let row=1;row<=4;row++){
      const y=10.8*row;
      for(const x of [-9.6,9.6]){
        k.add(new T.CylinderGeometry(.88,1.48,.82,8),"slate",edge,x,y,f+.93,0,PI/2);
        k.spike(x,y,f+1.27,.86,-2.1,4.7);
      }
      k.box("slate",scale,0,y-5,-f-.86,w*.92,1.04,.75,Math.sign(k.x)*(row%2?.4:-.4));
    }
  }
}

function watchtower(k:Gate,x:number,base:number,small:boolean){
  const profile=small?[[0,7],[7,6.9],[47,5.3],[61,5.3],[64,7],[74,7]]:toothProfile;
  const count=small?8:12,n=k.detail?count:8;
  const [height,radius]=profile[profile.length-1];
  k.frame(x);
  const outline=profile.map(([h,r])=>new T.Vector2(r,h));
  const shaft=new T.LatheGeometry(outline,n).toNonIndexed();
  shaft.computeVertexNormals();
  project(shaft,"stone");
  k.add(shaft,"stone",iron,0,base,0);
  // The shaft already encloses the sides. Cap only its walkable roof.
  k.add(new T.CircleGeometry(radius,n).rotateX(-PI/2),"slate",iron,0,base+height,0);
  if(k.detail){
    for(const h of small?[6,63,72]:[4,67,127,142]){
      const j=profile.findIndex(([y])=>y>=h),[a,b]=profile[j-1],[c,d]=profile[j];
      const r=b+(d-b)*(h-a)/(c-a);
      k.add(new T.CylinderGeometry(r+.44,r+.57,.86,n),"slate",iron,0,base+h,0);
    }
  }
  for(let i=0;i<count;i++){
    const a=tau*i/count;
    k.frame(x,0,a);
    k.spike(0,base+height-.4,radius-.53,small?1.43:3.55,(small?7:16)*(i%2?.76:1.14),small?1:2.4);
    if(!small)k.spike(0,base+67,15,2.7,10,8);
    if(!k.detail)continue;
    for(let j=1;j<profile.length;j++){
      const [y,b]=profile[j-1],[top,t]=profile[j];
      const width=small?1.34:y<69?5.1:3.55;
      const h=Math.hypot(top-y,t-b),angle=Math.atan2(t-b,top-y);
      // Bevel the projecting buttress down to a narrow worn ridge.
      const rib=new T.BoxGeometry(width,h+.27,width);
      const p=rib.attributes.position;
      for(let v=0;v<p.count;v++)if(p.getZ(v)>0)p.setX(v,p.getX(v)*.43);
      rib.computeVertexNormals();
      k.add(rib,"slate",scale,0,base+(y+top)/2,(b+t)/2,0,angle);
      if(k.near){
        k.box("slate",edge,0,base+(y+top)/2,(b+t+width)/2,.26,h,.26,0,angle);
        for(let u=1;u<h;u+=2.3)k.stud(0,base+y+u*cos(angle),b+u*sin(angle)+width/2+.14,.23);
      }
    }
    if(!small)k.box("slate",scale,0,base+68,16.4,4.2,11,3,0,.29);
    k.frame(x,0,a+PI/count);
    if(!small && i%3===1){
      // Bridge the diagonal pier heads back to the tapering shaft.
      k.box("stone",coal,0,base+31,13,4.6,2.7,7.6);
      k.box("slate",scale,0,base+35,13,3.6,10,2.7,0,-.49);
    }
    if(i%3!==0)continue;
    for(const [y,r] of small?[[69,7]]:[[50,14],[141,19]]){
      const z=r*cos(PI/count)+.14;
      k.box("slate",black,0,base+y,z,.96,4.8,.36);
      k.box("metal",black,0,base+y,z+.19,.53,3.65,.08);
    }
  }
}

// Faceted rock with a buried vertical skirt. Keep angular fractures aligned
// from ring to ring so strata read as long tilted blades at approach scale.
function ridge(k:Gate,x:number,z:number,w:number,d:number,h:number,spur=false){
  const major=w>=36;
  const n=major?(k.near?28:k.detail?16:6):k.near?10:7;
  const rows=major?(k.near?13:k.detail?9:spur?1:2):k.near?6:3;
  const g=new T.CylinderGeometry(1,1,1,n,rows+1,false);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const u=p.getX(i),v=p.getZ(i);
    const t=(p.getY(i)+.5)*(rows+1)/rows-1/rows;
    const f=Math.max(t,0),a=Math.round(Math.atan2(u,v)*n/tau);
    const sector=(a+n)%n,fault=noise(sector+x*3);
    const chip=noise(Math.round(f*rows)*73+sector+z);
    const cap=ridgeRadius(f)+(t<-.01?.34+.29*chip:0);
    const r=spur?1-.39*f+.17*(fault-.5)*(1-f):
      cap*(.69+.51*fault+.27*chip);
    const lift=spur?f:f*(.68+.29*fault+.13*chip);
    p.setXYZ(i,u*w*r+(spur?0:w*f*.31*sin(x)),
      t<-.01?-40:h*lift-(!spur?(1-f)*22*chip:0),v*d*r+(spur?0:d*f*.27*cos(z)));
  }
  // Project on the fracture planes before softening normals. Interpolate
  // across ring edges while retaining hard breaks on strongly tilted faces.
  g.computeVertexNormals();
  const rock=g.toNonIndexed();
  const smooth=rock.attributes.normal.clone();
  rock.computeVertexNormals();
  project(rock,"dirt",x,0,z);
  rock.userData.coursed=true;
  const face=new T.Vector3(),average=new T.Vector3();
  for(let i=0;i<smooth.count;i++){
    face.fromBufferAttribute(rock.attributes.normal,i);
    average.fromBufferAttribute(smooth,i);
    face.lerp(average,face.dot(average)>.35?.82:.34).normalize();
    rock.attributes.normal.setXYZ(i,face.x,face.y,face.z);
  }
  k.add(rock,"dirt",noise(x)>.5?0x393938:0x303031,x,0,z);
  const {color,normal,position}=rock.attributes;
  for(let i=0;i<color.count;i++){
    const light=.68+.6*Math.max(0,normal.getY(i))+.28*noise(position.getY(i));
    color.setXYZ(i,color.getX(i)*light,color.getY(i)*light,color.getZ(i)*light);
  }
}

function boulder(k:Gate,x:number,y:number,z:number,r:number){
  const g=new T.IcosahedronGeometry(1,k.near && r>1?1:0);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const a=p.getX(i),b=p.getY(i),c=p.getZ(i);
    const f=r*(.88+.18*sin(a*6+b*14+c*7+x));
    p.setXYZ(i,(a+b*.31)*f,b*f*.86,c*f*.82);
  }
  g.computeVertexNormals();
  k.add(g,"dirt",noise(z*9)>.5?0x514c46:0x3d3b3a,x,y,z,0,0,x);
}

function flank(k:Gate,id:string){
  const t=blackGateTowers.find(t=>t.id===id)!;
  const spur=blackGateSpurs.find(s=>s.x===t.x)!;
  ridge(k,0,0,spur.radiusX,spur.radiusZ,t.y,true);
  for(const r of blackGateRidges){
    if(r.x*t.x<0 || (!k.detail && r.radiusX<36))continue;
    ridge(k,r.x-t.x,r.z-t.z,r.radiusX,r.radiusZ,r.height);
  }
  if(k.detail){
    for(const b of blackGateScree){
      if(b.id===id && (k.near || b.large))boulder(k,b.x-t.x,b.y,b.z-t.z,b.r);
    }
  }
  watchtower(k,0,t.y,false);
}

const cache=new Map<string,T.Group>();
function tier(id:string,lod:number){
  const key=id+":"+lod;
  let model=cache.get(key);
  if(!model){
    const k=new Gate(lod);
    if(id==="black-gate-wall"){
      for(const p of blackGatePanels){
        k.frame(p.x,p.z,p.yaw);
        curtain(k,false,p.width+.26,blackGateWall.thickness);
      }
      k.frame();
      if(k.detail)for(const b of blackGateRubble){
        if(k.near || b.r>1)boulder(k,b.x,b.y,b.z,b.r);
      }
    }else if(id==="black-gate-doors"){
      for(const leaf of blackGateLeaves){
        k.frame(leaf.x);
        curtain(k,true,leaf.width,leaf.depth);
      }
      for(const b of blackGateBastions)watchtower(k,b.x,0,true);
    }else flank(k,id);
    model=k.finish();
    model.userData.nightLights=[
      {x:-8,y:6.2,z:6,nx:0,nz:1,flame:true},
      {x:8,y:6.2,z:6,nx:0,nz:1,flame:true},
      {x:-8,y:6.2,z:-6,nx:0,nz:-1,flame:true},
      {x:8,y:6.2,z:-6,nx:0,nz:-1,flame:true},
    ];
    cache.set(key,model);
  }
  return model.clone();
}

export function blackGateModel(id:string){
  const root=new T.Group(),supports=blackGatePosts(id);
  root.userData.rayRadius=blackGateSite(id)!.radius;
  // All supports in a given assembly share a section and a height.
  const {width,height,depth}=supports[0];
  const section=new T.Shape();
  section.moveTo(-.5,-.5);
  for(const [u,v] of [[.5,-.5],[.5,.24],[.28,.43],[0,.5],[-.28,.43],[-.5,.24]])section.lineTo(u,v);
  section.closePath();
  const block=new T.ExtrudeGeometry(section,{depth:height-.36,bevelThickness:.18,
    bevelSize:.07,bevelSegments:1}).translate(0,0,-(height-.36)/2)
    .rotateX(-PI/2).scale(width/1.14,1,depth/1.14);
  project(block,"slate");
  const tint=new T.Color(iron),rgb=new Float32Array(block.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
  block.setAttribute("color",new T.BufferAttribute(rgb,3));
  const posts=new T.InstancedMesh(block,steel,supports.length);
  posts.castShadow=posts.receiveShadow=true;
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach(({x,y,z},i)=>{
      if(!(mask & (1<<i)))posts.setMatrixAt(posts.count++,new T.Matrix4().makeTranslation(x,y,z));
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  let current=-2,level:T.Group|undefined;
  function tick(_:number,_time:number,x:number,z:number){
    const distance=Math.hypot(root.position.x-x,root.position.z-z);
    const lod=stableRangeLod(distance,blackGateRanges,current,16);
    if(lod===current)return;
    current=lod;
    if(level)root.remove(level);
    root.visible=lod>=0;
    if(root.visible){
      posts.material=lod===2?skyline:steel;
      level=tier(id,lod);
      root.add(level);
    }
  }
  return {root,tick};
}

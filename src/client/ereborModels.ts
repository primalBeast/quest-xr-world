import * as T from "three";
import { bridges, bridgeRise, ereborLod, ereborPosts, ereborSite, houses, quays, ruins, sides, terraces, towers } from "../shared/erebor.ts";
import { silhouette, softDisc, surface, tiers } from "./ereborMaterials.ts";

const {sin,cos,PI}=Math;
const basalt=0x63695f,jade=0x879182,trim=0xabb19a,shade=0x242723,bronze=0xa17b43,
  ash=0x998d7b,pine=0x79624c,tar=0x443932,slate=0x484849;
const shapes={
  stone:new T.BoxGeometry(),pine:new T.BoxGeometry(),shingle:new T.BoxGeometry(),
  rock:new T.IcosahedronGeometry(.6),drum:new T.CylinderGeometry(.46,.52,1,8),
  spike:new T.ConeGeometry(.55,1,6),light:new T.OctahedronGeometry(.6),halo:new T.PlaneGeometry()
};
type Kind=keyof typeof shapes;
type Part={matrix:T.Matrix4;color:T.Color};
class Kit {
  group=new T.Group();
  batches=new Map<Kind,Part[]>();
  animate:((t:number)=>void)[]=[];
  granite=false;
  squareLights=false;
  nightLights:{x:number;y:number;z:number;nx:number;nz:number;flame:boolean}[]=[];
  near:boolean;
  detail:boolean;
  constructor(level:number){this.near=level===0;this.detail=level<2;}
  part(kind:Kind,x:number,y:number,z:number,w:number,h:number,d:number,c:number,rz=0,rx=0,ry=0){
    if(!this.detail && (kind==="shingle" || kind==="pine"))kind="stone";
    const parts=this.batches.get(kind)??[];
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,"YXZ"))
      .scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    parts.push({matrix,color:new T.Color(c)});
    this.batches.set(kind,parts);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,c=basalt,rz=0,rx=0,ry=0){
    this.part("stone",x,y,z,w,h,d,c,rz,rx,ry);
  }
  lamp(x:number,y:number,z:number,r:number){
    this.part("light",x,y,z,r,1.7*r,r,0xffae4b);
    if(this.near)this.part("halo",x,y,z,r*5,r*5,1,0xff9434);
  }
  // Pack non-modular stone carving into a single indexed draw. Walls, timbers,
  // lamps and other repeated modules retain their instance buffers.
  carvings(){
    const pos:number[]=[],rgb:number[]=[],uv:number[]=[],normals:number[]=[],index:number[]=[];
    const v=new T.Vector3(),normal=new T.Matrix3();
    for(const kind of ["rock","drum","spike"] as const){
      const parts=this.batches.get(kind);
      if(!parts)continue;
      this.batches.delete(kind);
      const g=shapes[kind],{position,normal:n,uv:t}=g.attributes;
      for(const {matrix,color} of parts){
        const start=pos.length/3;
        normal.getNormalMatrix(matrix);
        for(let j=0;j<position.count;j++){
          v.fromBufferAttribute(position,j).applyMatrix4(matrix);
          pos.push(v.x,v.y,v.z);
          if(kind==="rock")uv.push((v.x+v.z*.37)/6,v.y/12);
          else uv.push(t.getX(j)*3,t.getY(j)*2);
          v.fromBufferAttribute(n,j).applyNormalMatrix(normal);
          normals.push(v.x,v.y,v.z);
          const frost=this.granite && kind==="rock"?Math.max(0,v.y-.25)*.16:0;
          rgb.push(color.r+frost,color.g+frost,color.b+frost);
        }
        for(let j=0;j<(g.index?.count??position.count);j++)index.push(start+(g.index?.getX(j)??j));
      }
    }
    if(!pos.length)return;
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
    geo.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    geo.setIndex(index);
    const mat=this.detail?surface(this.granite?"granite":"stone"):new T.MeshLambertMaterial();
    mat.vertexColors=true;
    const mesh=new T.Mesh(geo,mat);
    mesh.castShadow=this.near;mesh.receiveShadow=this.detail;
    this.group.add(mesh);
  }
  finish(){
    this.carvings();
    for(const [kind,parts] of this.batches){
      const mat=kind==="halo"?new T.MeshBasicMaterial({map:softDisc(),transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}):
        kind==="light"?new T.MeshStandardMaterial({emissive:0xff8a24,emissiveIntensity:2}):
        this.detail?surface(kind==="pine" || kind==="shingle"?kind:"stone"):new T.MeshLambertMaterial();
      mat.forceSinglePass=true;
      const mesh=new T.InstancedMesh(kind==="light" && this.squareLights?shapes.pine:shapes[kind],mat,parts.length);
      mesh.name=kind;
      mesh.receiveShadow=this.detail;
      mesh.castShadow=this.near && kind!=="halo" && kind!=="light";
      parts.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
      if(kind==="light" && mat instanceof T.MeshStandardMaterial)
        this.animate.push(t=>{mat.emissiveIntensity=1.8+.21*sin(t*8)+.14*cos(t*13);});
      this.group.add(mesh);
    }
    const lights=this.batches.get("light")??[];
    this.group.userData.nightLights=[...this.nightLights,...lights.map(({matrix})=>{
      const p=new T.Vector3().setFromMatrixPosition(matrix);
      return {x:p.x,y:p.y,z:p.z,nx:0,nz:0,flame:true};
    })];
    return this.group;
  }
}

function guardian(k:Kit,s:number){
  const x=s*24;
  k.box(x,2,8,16,4,14,jade);
  k.part("drum",x,15,8,14,22,11,basalt);
  k.part("drum",x,29,8,16,12,12,jade);
  k.part("drum",x,38,8,9,9,9,trim);
  k.part("spike",x,44,8,11,6,11,basalt);
  if(!k.detail){
    for(const a of sides)k.box(x+a*6,29,11,5,11,7,jade,a*.47);
    k.part("spike",x,32,13,8,13,5,shade,PI);
    k.box(x,21,16,1.8,30,2,trim);
    k.box(x,32,16,10,4,2,basalt);
    return;
  }
  for(const a of sides){
    k.box(x+a*3.4,7,10,5.6,6,9,basalt);
    k.part("rock",x+a*6,31,9,7,8,10,jade);
    k.box(x+a*5,27,13,5,10,5,basalt,a*.82);
    k.part("drum",x+a*1.6,25-a*1.3,15,4,4,4,trim);
    k.box(x+a*2,39,12,4,1.2,2,basalt,a*.16);
    k.box(x+a*1.7,38,12.4,2,.65,.8,shade);
    k.box(x+a*3.9,37,10,1.2,8,5,basalt);
    // Flared axe cheeks and a bright bevel at the cutting edge.
    k.box(x+a*2.1,31.5,16,4,3,1.1,jade,a*.24);
    k.box(x+a*4,32,16,1.5,6,1.3,trim,a*.16);
    if(k.near)for(let j=0;j<4;j++){
      k.part("drum",x+a*6,33-j*1.3,10,7+j*.3,1.6,9,j%2?basalt:jade,a*.28);
      k.box(x+a*1.5,24+j*.56,16,.56,.42,1.6,jade);
    }
  }
  k.box(x,37.5,13,1.4,3,2,trim);
  k.part("drum",x,40.4,8,10,1.1,10,basalt);
  k.box(x,40,13,1.3,3.6,.9,bronze);
  for(const a of sides){
    k.box(x+1.35*a,36,14,3.2,1.15,1.5,jade,-a*.34);
    k.box(x+1.3*a,38.8,13,2.9,.71,1.2,trim,a*.29);
  }
  k.part("spike",x,31,13,9,12,5,shade,PI);
  for(let j=-2;j<=2;j++){
    k.part("spike",x+j*1.35,31+Math.abs(j),14,1.9,11,2,basalt,PI+j*.08);
    if(k.near)for(let i=0;i<5;i++)
      k.box(x+j*1.4,35-i*1.45,14.7,1.3,1,.65,jade,(i%2?1:-1)*.34);
  }
  k.part("drum",x,21,16,1.2,32,1.2,shade);
  k.box(x,4,8,17,1,15,trim);
  k.box(x,22,9,14,1.4,11,shade);
  if(k.near)for(let j=0;j<4;j++)for(let i=-3;i<=3;i++)
    k.part("spike",x+i*1.88,20-j*2.3,14-.2*i*i,3,4,2,i%2?jade:basalt,PI);
}

function cascade(k:Kit){
  k.box(34,-3,7,15,6,9,basalt);
  k.box(34,-3,11.6,12,4,.5,shade);
  const water=surface("foam");
  water.color.setHex(0xb3dce0);
  water.map!.repeat.set(3,1);
  const fall=new T.Mesh(new T.PlaneGeometry(12,13.5),water);
  fall.position.set(34,-7.5,13.5);fall.rotation.x=-.22;
  k.group.add(fall);
  k.animate.push(t=>{water.map!.offset.y=t*.68;});
  if(!k.near)return;
  const spray=new T.InstancedMesh(shapes.halo,new T.MeshBasicMaterial({
    map:softDisc(),transparent:true,depthWrite:false,side:T.DoubleSide,color:0xe2f3fa
  }),52);
  spray.material.forceSinglePass=true;
  spray.frustumCulled=false;
  const m=new T.Matrix4();
  k.animate.push(t=>{
    for(let i=0;i<spray.count;i++){
      const f=(t*.57+i*.618)%1;
      spray.setMatrixAt(i,m.makeScale(3+f,3+f,1).setPosition(34+6*sin(i*56),-14+9*f*(1-f),15+f*6+cos(i)));
    }
    spray.instanceMatrix.needsUpdate=true;
  });
  k.group.add(spray);
}

function gate(k:Kit){
  k.granite=true;
  k.box(0,55,-8,28,50,18,jade);
  k.box(0,91,-9,15,32,15,basalt);
  k.box(0,15,-17,18,30,1,0x0c100f);
  k.box(0,-.6,4.5,48,1.2,43,jade);
  k.box(0,-6.6,56,20,1.2,24,ash);
  for(const s of sides){
    k.box(24*s,34,-9,30,68,18,basalt);
    k.box(19*s,75,-11,16,25,15,jade);
    guardian(k,s);
    k.part("drum",21*s,6,23,9,15,9,basalt);
    if(k.near)for(let j=0;j<3;j++){
      k.part("drum",21*s,2+j*5,23,9.7,.6,9.7,jade);
      for(let i=-2;i<=2;i++){
        const a=i*.69;
        k.box(21*s+4.34*sin(a),3.6+j*4,23+4.34*cos(a),.48,1.8,.43,shade,0,0,a);
      }
    }
    if(!k.detail){
      k.box(5*s,57,1,10,53,2,shade);
      for(const x of [10,15,29,36]){
        const h=112-1.48*x;
        k.box(x*s,h/2,2,2.4,h,5,jade);
        k.box((x-1.6)*s,h,2,2.4,7,5,trim,s*.62);
      }
      for(let j=0;j<4;j++){
        k.box(4.5*s,44+9*j,3,11,3,3,jade,-s*.51);
        k.part("rock",s*(34+j*5),37,-10,17,112-10*j,23,0x393f4b,s*.12);
      }
      continue;
    }
    for(let i=0;i<20;i++){
      const x=s*(38+14*Math.abs(sin(i*2.1))),h=64+54*cos(i*.54)**2;
      k.part("rock",x,h*.35,-9+10*sin(i*4),13,h*1.38,20,i%2?0x424957:0x313845,.07*sin(i));
      if(k.near)for(let j=0;j<3;j++){
        const r=sin(i*12+j*3+s);
        k.part("rock",x+3*r,h*(.15+.28*j),1+4*cos(i+j),4+2*r,24+15*r,8,0x505966,.13*r);
      }
      k.part("rock",s*(i*2.3),99+16*cos(i*.2),-16,11,39+14*sin(i),17,0x464e5c,.14*sin(i*7));
    }
    for(const x of [10.5,15,28,36]){
      const h=106-x*1.22;
      k.box(s*x,h/2,.8,3,h,4,jade);
      k.box(s*x,h/2,3,1.5,h,.6,trim);
      k.box(s*(x-1),h-2,2,2,6,3,trim,s*.54);
    }
    for(let i=0;i<3;i++){
      k.box(s*(9.5+i*1.45),15,3+i*.4,1.2,30,1.5,i===1?bronze:trim);
      k.box(s*(7.6+i*1.45),32,3+i*.4,1.3,6,1.5,jade,s*.78);
      if(s===1)k.box(0,34+i*1.6,3+i*.4,12+i*3,1.3,1.5,trim);
    }
    k.box(6*s,15,-16,6,30,.75,0x493c2e);
    if(k.near)for(let j=0;j<5;j++){
      k.box(6*s,4+j*5,-15.14,3.12,3.12,.32,bronze,PI/4);
      k.box(6*s,4+j*5,-14.95,2.64,2.64,.27,shade,PI/4);
    }
    for(let i=0;i<6;i++){
      k.box(s*6,2+i*5,-15.5,6,.24,.3,bronze);
      k.box(s*(3+i),15,-15.5,.2,30,.25,bronze);
    }
    for(const y of [40,54,68,82]){
      const x=s*(y>60?5:22);
      k.box(x,y,.2,10,11,1,shade);
      k.box(x,y-5,2,12,1.25,5,jade);
      k.box(x,y+5,2,11,.7,4,trim);
      for(let j=-3;j<=3;j++){
        k.box(x+j*1.5,y,3,.47,10,1,basalt);
        if(k.near){
          k.box(x+j*1.5,y-3.5,4,.85,2,1,trim);
          k.box(x+j*1.5,y+4,3,.6,2,1,jade,.54);
        }
      }
    }
    for(let i=0;i<9;i++){
      k.box(3*s,41+i*3.1,2,1,7,1.4,i%3?trim:bronze,s*1.08);
      k.box(9*s,-2-i*.5,27+i*2,.9,7,2,basalt);
      k.box(9*s,1.8-i*.5,27+i*2,1.2,1,1,trim);
      k.box(21*s+3.8*cos(i*.7),14,23+3.8*sin(i*.7),1.5,2,1.4,jade);
    }
    k.box(13*s,6.4,18,2,.9,13,jade);
    for(const z of [13,18,23]){
      k.part("drum",s*13,7.2,z,1.7,1,1.7,shade);
      k.lamp(s*13,8.3,z,1.2);
    }
  }
  const n=k.detail?30:3;
  for(let i=0;i<n;i++)k.box(0,-6*(i+1)/n-1,26+(i+.5)*18/n,18,2,18/n,jade);
  if(k.detail)cascade(k);
}

function tower(k:Kit,x:number,y:number,z:number,h:number){
  k.part("drum",x,y+h*.34,z,10,h*.68,10,ash);
  if(!k.detail)return;
  for(let i=0;i<8;i++){
    const a=i*PI/4,l=h*(.22+.105*sin(5*i)+.03);
    k.box(x+3.8*sin(a),y+h*.67+l/2,z+3.8*cos(a),1.35,l,1.4,i%2?ash:basalt,0,0,a);
    if(i<4)k.box(x+3.8*sin(a+.4),y+h*.91,z+3.8*cos(a+.4),3.4,1.2,1.6,ash,.09*sin(i),0,a+.4);
    if(k.near)for(let j=0;j<3;j++)
      k.box(x+4.82*sin(a),y+h*(.16+j*.18),z+4.82*cos(a),.8,2.1,.35,shade,0,0,a);
  }
  k.part("drum",x,y+h*.66,z,11,1,11,trim);
  k.part("drum",x,y+h*.76,z,3,3,3,bronze);
}
function crossing(k:Kit,x:number,z:number,wood:boolean){
  const span=wood?3.5:12,rise=wood?1.1:1,n=k.near?24:8;
  const height=(u:number)=>(wood?3:0)+rise*bridgeRise(u,span);
  for(let i=0;i<n;i++){
    const w=2*span/n,u=(i+.5)*w-span,y=height(u);
    const h=wood?.36:.78+3.7*(u/span)**4;
    k.part(wood?"pine":"stone",x+u,y-h/2,z,w+.025,h,wood?4:6,wood?pine:ash,wood?-2*u*rise/span**2:0);
    for(const s of sides){
      const v=z+s*(wood?1.92:2.91);
      k.part(wood?"pine":"stone",x+u,y+.91,v,w+.04,.19,.21,wood?tar:trim,-2*u*rise/span**2);
      if(i%3===0)k.part(wood?"pine":"stone",x+u,y+.45,v,.25,1,.25,wood?pine:ash);
    }
  }
}
function dale(k:Kit){
  for(const s of sides)for(const {x,w,y} of terraces){
    k.box(x*s,y-3,0,w,6,100,ash);
    if(k.detail){
      for(let z=-48;z<50;z+=6)if(Math.abs(z-34)>3)k.box((x-w/2)*s,y-2,z,1,4,1.4,basalt);
      if(y===0)k.box(s*16,4.2,0,1.6,.6,12,ash);
      if(y>0){
        const count=k.near?15:5;
        for(let j=0;j<count;j++)
          k.box(s*(x-w/2-6+(j+.5)*6/count),y-4.5+3*(j+1)/count,34,6/count,3,5,ash);
      }
    }
  }
  for(const t of towers)tower(k,t.x,t.y,t.z,t.h);
  for(const {x,y,z,h,seed} of ruins){
    if(!k.detail){k.box(x,y+h/2,z,8,h,8,ash);continue;}
    const lean=sin(seed*7.31),fall=cos(seed*2.23);
    k.box(x,y+h/2,z-3.8,8,h,.54,ash,.065*lean);
    for(const s of sides){
      const top=h*(.72+s*.17*fall);
      k.box(x+s*3.8,y+top/2,z,.54,top,8,ash,0,.08*lean*s);
      k.box(x+s*2.75,y+2,z+3.8,2.5,4,.6,ash);
      if(sin(seed*5+s)>-.34)
        k.box(x+s*1.36,y+4+.32*fall,z+3.8,2+.5*lean,.55,.65,ash,-s*(.31+.47*lean));
      if(k.near)for(let i=0;i<7;i++){
        const l=1.4+sin(i*43+seed+s);
        k.box(x+s*3.8,y+top+l/2-.08*lean*s*(i-3),z+i-3,.56,l,1,ash);
        k.part("rock",x+4.6*s+.5*cos(i),y+.24,z+i-3,1.4,l*.48,1.2,basalt,i);
      }
    }
    if(seed%3){
      const side=lean>0?1:-1;
      k.part("shingle",x+side*1.85,y+h*(.67+.14*fall),z-1,5,.36,5+fall,
        seed%2?0x444b53:0x5c6166,-side*(.47+.39*fall),lean*.42,.21*fall);
    }
    if(k.near){
      k.box(x-1,y+h*.58,z,.34,.32,10,tar,.31*lean,.47*fall);
      for(let i=-2;i<=2;i++)k.box(x+i*1.5,y+h*.61,z-3.48,.67,1.6,.12,shade);
    }
    if(k.detail)k.nightLights.push({x,y:y+1.7,z:z+4.4,nx:0,nz:1,flame:true});
  }
  if(!k.detail)return;
  for(const z of bridges)crossing(k,0,z,false);
  for(let i=0;i<5;i++){
    k.part("shingle",35,3.8,5+i*3,4,.22,1.6,pine,.1*i);
    k.part("shingle",33,4.3,5+i*3,.22,2.6,.22,tar);
    k.part("shingle",35,5.5,5+i*3,4.6,.16,2.7,0x525861,.23);
  }
  if(k.near){
    const dust=new T.InstancedMesh(shapes.light,new T.MeshBasicMaterial({color:0xffb173}),64);
    dust.frustumCulled=false;k.group.add(dust);
    const m=new T.Matrix4();
    k.animate.push(t=>{
      for(let i=0;i<64;i++)dust.setMatrixAt(i,m.makeScale(.04,.07,.04)
        .setPosition(29+5*sin(i*6+t*.2),3+(i*.71+t*.38)%5,12+10*cos(i)));
      dust.instanceMatrix.needsUpdate=true;
    });
  }
}
function ravenhill(k:Kit){
  k.box(0,-3,0,32,6,30);
  k.box(0,1,0,20,2,18,jade);
  tower(k,-4,2,-3,17);
  if(!k.detail)return;
  for(let i=0;i<10;i++)k.box(0,1.3-i*.2,9.3+i*.6,6,1,.6,trim);
  for(const s of sides){
    k.box(s*15.5,.53,0,1,1.06,30,jade);
    for(let i=0;i<12;i++){
      k.box(s*(4+i),.52,14.5,1,1+.4*sin(i),1,ash);
      k.part("rock",s*(16+sin(i)),-3,i*2.5-14,5,9+4*sin(i),5,basalt,i*.04);
      if(k.near)k.part("rock",s*16,.3+2*sin(i),i*2.5-14,4,.45,4,0xd7d6cc);
    }
    k.box(s*8,6,5,1.4,.7,12,jade);
  }
  k.part("drum",6,3,-6,2,2,2,basalt);
  k.part("drum",6,4,-6,3,1,3,shade);
  k.lamp(6,5.4,-6,2);
}
function lakeTown(k:Kit){
  k.squareLights=true;
  const beam=(x:number,y:number,z:number,w:number,h:number,d:number,c=pine,rz=0,rx=0)=>
    k.part("pine",x,y,z,w,h,d,c,rz,rx);
  for(const x of [0,...quays]){
    const width=x?16:8,length=x?136:150;
    beam(x,2.69,0,width,.54,length);
    if(!k.detail)continue;
    if(k.near)for(let i=0;i<length;i++)beam(x,2.975,i+.5-length/2,width,.05,.985,i%3?pine:0x88715b);
    for(let z=-length/2+1;z<length/2;z+=k.near?4:10)for(const s of sides){
      beam(x+s*(width/2-.55),-.95,z,.51,7.8,.51,tar);
      if(k.near)beam(x+s*(width/2-.55),1,z,.27,5,.24,pine,.75*s);
    }
  }
  for(const s of sides){
    beam(0,2.7,s*68,90,.59,4);
    if(!k.detail)continue;
    for(let i=-68;i<=68;i+=k.near?1:3){
      if(!bridges.some(v=>Math.abs(i-v*1.6)<2.3))beam(s*46,0,i,.75,9.6+sin(i),.8,tar);
      if(i>4 && i<46)for(const a of sides)beam(i*a,0,s*70,.82,9+cos(i),.75,tar);
    }

    for(const z of bridges){
      crossing(k,25.5*s,z*1.6,true);
      beam(49*s,4.25,z*1.6+1.6,.24,2.6,.24,tar);
      k.lamp(49*s,5.68,z*1.6+1.6,.55);
      beam(49*s,6.16,z*1.6+1.6,.8,.15,.8,tar);
      beam(s*5,2.7,z*1.6,2,.6,4);
      beam(s*47,2.7,z*1.6,6,.6,4);
    }
    beam(s*5,6,69,2,6,3,tar);
  }
  beam(0,10,69,12,3,4);
  for(const {x,z,w,stories} of houses){
    const h=stories*2.72,s=Math.sign(x);
    beam(x,3+h/2,z,8,h,w,stories===3?0xb48b64:0x99765b);
    if(!k.detail){k.part("spike",x,5+h,z,12,5,11,slate);continue;}
    beam(x,1.6+h,z,9,2.8,w+.8,0xaa825e);
    // Both gable ends share the same infill, with an exposed ridge beam.
    const count=k.near?7:2;
    for(let i=0;i<count;i++)
      beam(x,3+h+5*(i+.5)/count,z,9,5/count,w*(1-i/count)*.92,tar);
    const ridge=h+5.6+w*.435*sin(.86);
    beam(x,ridge+.09,z,10.8,.36,.64,0xc2ced4);
    if(k.near)beam(x+4.55*s,3+h,z,.26,.21,w+1,tar);
    for(const a of sides){
      k.part("shingle",x,5.6+h,z+a*w*.31,10.6,.35,w*.87,slate,0,a*.86);
      const dust=.58+.24*sin(x+z*a);
      k.part("shingle",x,ridge+.13-dust*.38,z+a*(w*.026+.16+dust*.33),10.54,.08,dust,0x9daab5,0,a*.86);
      beam(x-5.3*s,5.6+h,z+a*w*.31,.26,.32,w*.91,pine,0,a*.86);
      // Use the lantern batch for inset amber panes on both waterfronts.
      if(sin(z*3+x+a)>.12){
        k.part("light",x+a*4.66,1.5+h,z+s*2,.18,1.24,1.03,0xffbd69);
        k.part("light",x+1.8,4.3,z+a*(w*.5+.51),1.1,1.29,.14,0xffbd69);
      }
      if(!k.near)continue;
      beam(x+4.55*s,1.5+h,z+a*w*.45,.25,2.9,.25,tar);

      beam(x+4.55*s,4+h,z+a*1.14,.25,1.48,1.1,shade);
      for(let j=0;j<stories;j++){
        const y=4.3+j*2.72;
        beam(x,y-1.32,z+a*(w*.5+.18),9.4,.24,.36,tar);
        beam(x+1.8,y,z+a*(w*.5+.38),1.25,1.47,.19,shade);
        beam(x-1.8,y,z+a*(w*.5+.38),1.25,1.47,.19,shade);
      }
      beam(x-4.1*s,3+h/2,z+a*(w*.5-.2),.36,h,.32,tar);
      for(let j=0;j<stories;j++){
        const y=4.45+j*2.72;
        beam(x-4.54*s,y,z+a*2,.14,1.44,1.25,shade);
        beam(x-4.64*s,y,z+a*2,.09,1.48,.12,pine);
        beam(x-4.6*s,y-1.37,z,.35,.21,w+.8,tar);
        beam(x-4.59*s,y,z+a*(w*.5-.85),.23,3,.17,tar,0,a*.4);
      }
    }
    if(k.near){
      beam(x+4.65*s,3.6+h,z,.36,8,.24,pine);
      beam(x+4.58*s,1.5+h,z,.23,1.55,1.22,shade);
      beam(x+4.6*s,h,z,.38,.33,w+1,tar);
    }
    if(k.near){
      // A projecting shop awning, brackets and a shuttered loft under the gable.
      beam(x-5.16*s,5.8,z,2.12,.18,3.62,tar,s*.23);
      beam(x-4.65*s,h+4.6,z,.33,1.58,1.26,shade);
      beam(x-4.92*s,h+3.76,z,.72,.18,1.72,pine);
      for(const a of sides){
        beam(x-4.7*s,5.23,z+a*1.55,.19,1.5,.2,pine,s*.73);
        beam(x-4.65*s,h+4.6,z+a*.94,.21,1.58,.56,pine);
      }
    }
    if(stories===4 && x*z>0){
      beam(x,9+h,z,2,3,2,tar);
      k.part("spike",x,12+h,z,4,4,4,slate);
    }
    beam(x-4.12*s,4.17,z,.25,2.34,1.66,tar);
    k.part("shingle",x+2,6+h,z+2,1,5,1,basalt);
    k.lamp(x-4.96*s,5.2,z+1,.46);
    if(k.near){
      beam(x-4.96*s,5.62,z+1,.56,.1,.56,tar);
      beam(x-4.96*s,4.78,z+1,.48,.11,.48,tar);
    }
  }
  beam(15,14,0,9,22,9,tar);
  k.part("spike",15,29,0,13,9,13,slate);
  if(!k.detail)return;
  for(const y of [10,17,23])beam(15,y,0,11,.6,11);
  for(const s of sides){
    beam(15+s*4,24,0,.7,5,8);
    k.lamp(15+s*4.6,21,0,1.1);
  }
  const boats=new Kit(k.near?0:1);
  for(const [x,z] of [[-24,-25],[27,32],[-51,40],[-51,-14],[51,-40],[51,14]]){
    boats.part("pine",x,.14,z,2.45,.42,6,pine);
    const dock=Math.abs(x)>40?Math.sign(x)*46:x<0?-22:29;
    const dx=dock-x;
    boats.part("pine",x+dx/2,2,z+4.6,.075,Math.hypot(dx,2),.075,tar,-Math.atan2(dx,2));
    for(const s of sides){
      boats.part("pine",x+s*1.2,.57,z,.24,1.05,6,0x966440,-s*.3);
      boats.part("pine",x,.91,z+s*1.7,2.5,.16,.55,0xc39360);
      for(const a of sides)
        boats.part("pine",x+a*.65,.72,z+s*3.99,.24,1.22,2.5,pine,-a*.18,-s*.14,-a*s*.56);
    }
  }
  k.group.add(boats.finish());
  k.animate.push(t=>{boats.group.position.y=.09*sin(t*1.7);boats.group.rotation.z=.003*cos(t);});
}

export function ereborModel(id:string){
  const root=new T.Group(),site=ereborSite(id)!,supports=ereborPosts(id);
  root.userData.rayRadius=site.radius;
  const posts=new T.InstancedMesh(shapes.stone,surface(id==="erebor-laketown"?"pine":"stone"),supports.length);
  posts.material.color.setHex(id==="erebor-laketown"?tar:jade);
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach(({x,y,z,width,height,depth},i)=>{
      if(!(mask&1<<i))posts.setMatrixAt(posts.count++,new T.Matrix4().makeScale(width,height,depth).setPosition(x,y,z));
    });
    posts.instanceMatrix.needsUpdate=true;posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  const kits:Kit[]=[];
  const select=tiers(root,ereborLod,level=>{
    if(level===3)return silhouette(id);
    const k=kits[level]=new Kit(level);
    switch(id){
      case "erebor-gate":gate(k);break;
      case "erebor-dale":dale(k);break;
      case "erebor-ravenhill":ravenhill(k);break;
      case "erebor-laketown":lakeTown(k);break;
    }
    return k.finish();
  });
  function tick(_dt:number,t:number,x:number,z:number){
    const level=select(Math.hypot(x-root.position.x,z-root.position.z),t);
    posts.visible=level>=0 && level<2;
    kits[level]?.animate.forEach(fn=>fn(t));
  }
  return {root,tick};
}

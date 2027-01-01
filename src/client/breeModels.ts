import * as T from "three";
import { breeHeight, breeHouses, breeLod, breePosts, breeSite, burrows, gates, hedgeEnd, hedgePoint, hedgeStart,
  hill, innWalls, roadZ, stairTop, town } from "../shared/bree.ts";
import { island } from "../shared/heightmap.ts";
import { foliage, glass, hearthGlow, masonry, ponySign, skyline, tiles, type Surface } from "./breeMaterials.ts";
import { softDisc, tiers } from "./ereborMaterials.ts";

const {sin,cos,PI,hypot,atan2,abs}=Math;
const oak=0x514131,dark=0x382a21,stone=0x777268,slate=0x4b4740,iron=0x282626,brick=0x805c4b;
const sides=[-1,1],box=new T.BoxGeometry(),drum=new T.CylinderGeometry(.5,.5,1,10),
  leaf=new T.IcosahedronGeometry(.62),ring=new T.TorusGeometry(.45,.05,4,12);
const crown=leaf.clone();
const normals=crown.attributes.normal;
for(let i=0;i<normals.count;i++){
  const v=new T.Vector3().fromBufferAttribute(crown.attributes.position,i).normalize();
  normals.setXYZ(i,v.x,v.y,v.z);
}
const ground=(x:number,z:number)=>island?.grid.elevation(x,z)??breeHeight(x,z,59);
const street=(x:number,z:number)=>ground(town.x+x,town.z+z)-town.y;
const slope=(x:number,z:number)=>ground(hill.x+x,hill.z+z)-hill.y;
type Instance={matrix:T.Matrix4,color:T.Color};

// One indexed masonry batch per site. Keep the repeated foliage, trunks,
// lights and breakable supports instanced, independent of the static shell.
class Kit{
  group=new T.Group();
  private pos:number[]=[];
  private normals:number[]=[];
  private colors:number[]=[];
  private uv:number[]=[];
  private index:number[]=[];
  private tile:number[]=[];
  private batches=new Map<string,Instance[]>();
  frame=new T.Matrix4();
  near:boolean;
  detail:boolean;
  animate:((t:number,d:number)=>void)[]=[];
  constructor(level:number){this.near=level===0;this.detail=level<2;}
  part(kind:Surface|"light"|"leaf"|"trunk",x:number,y:number,z:number,w:number,h:number,d:number,c:number,
    rz=0,rx=0,ry=0,geo:T.BufferGeometry=box){
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,"YXZ"))
      .scale(new T.Vector3(w,h,d)).setPosition(x,y,z).premultiply(this.frame);
    const color=new T.Color(c);
    if(kind==="leaf" || kind==="light" || kind==="trunk"){
      const batch=this.batches.get(kind)??[];
      batch.push({matrix,color});this.batches.set(kind,batch);
      return;
    }
    const start=this.pos.length/3,normal=new T.Matrix3().getNormalMatrix(matrix),v=new T.Vector3();
    const {position,normal:n}=geo.attributes;
    const scale=kind==="cobbles"?2.7:kind==="stone"?3.1:2.3;
    for(let j=0;j<position.count;j++){
      v.fromBufferAttribute(position,j);
      const a=v.x*w,b=v.y*h,f=v.z*d;
      v.applyMatrix4(matrix);
      this.pos.push(v.x,v.y,v.z);
      v.fromBufferAttribute(n,j);
      this.uv.push((abs(v.x)>.6?f:a)/scale,(abs(v.y)>.6?f:b)/scale);
      v.applyNormalMatrix(normal);
      this.normals.push(v.x,v.y,v.z);this.tile.push(tiles[kind]);
      const shade=1+.16*v.y;
      this.colors.push(color.r*shade,color.g*shade,color.b*shade);
    }
    for(let i=0;i<(geo.index?.count??position.count);i++)this.index.push(start+(geo.index?.getX(i)??i));
  }
  beam(x:number,y:number,z:number,w:number,h:number,d:number,c=oak,rz=0,rx=0,ry=0){
    this.part("oak",x,y,z,w,h,d,c,rz,rx,ry);
  }
  light(x:number,y:number,z:number,w=.27,h=.42,d=.27,c=0xffffff){
    this.part("light",x,y,z,w,h,d,c);
  }
  lamp(x:number,y:number,z:number){
    this.light(x,y,z);
    if(this.near)for(const s of sides)this.beam(x,y+s*.23,z,.36,.06,.36,iron);
  }
  // Sample both verges and the crown. Continuous world UVs prevent seams at bends.
  path(points:number[][],width:number,height:typeof street,kind:Surface,c:number,lift:number){
    const color=new T.Color(c),steps=Math.ceil(width/(this.near?.74:1.55)),stride=steps+1;
    for(let i=0;i<points.length;i++){
      const [a,b]=points[Math.max(0,i-1)],[u,v]=points[Math.min(i+1,points.length-1)];
      const len=hypot(u-a,v-b);
      for(let j=0;j<=steps;j++){
        const f=width*(j/steps-.5)/len,x=points[i][0]+f*(v-b),z=points[i][1]-f*(u-a);
        const n=this.pos.length/3;
        this.pos.push(x,height(x,z)+lift,z);
        this.normals.push(0,1,0);this.colors.push(color.r,color.g,color.b);
        this.tile.push(tiles[kind]);this.uv.push(x/2.7,z/2.7);
        if(i && j)this.index.push(n-stride-1,n-1,n,n,n-stride,n-stride-1);
      }
    }
  }
  finish(){
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [["position",this.pos,3],["normal",this.normals,3],["color",this.colors,3],
      ["uv",this.uv,2],["tile",this.tile,1]] as const)g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    g.setIndex(this.index);
    const shell=new T.Mesh(g,masonry(!this.detail));
    shell.receiveShadow=this.detail;shell.castShadow=this.near;
    this.group.add(shell);
    for(const [name,parts] of this.batches){
      const mesh=new T.InstancedMesh(name==="leaf"?crown:name==="trunk"?drum:box,
        name==="light"?glass():name==="leaf" && this.detail?foliage():new T.MeshLambertMaterial(),parts.length);
      parts.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
      mesh.name=name;this.group.add(mesh);
    }
    const lights=this.batches.get("light")??[];
    this.group.userData.nightLights=lights.map(({matrix})=>{
      const p=new T.Vector3().setFromMatrixPosition(matrix);
      const flame=matrix.elements[0]<.4;
      return {x:p.x,y:p.y,z:p.z,nx:0,nz:0,flame};
    });
    return this.group;
  }
}

const gable=new T.BoxGeometry();
const corners=gable.attributes.position;
for(let i=0;i<corners.count;i++)if(corners.getY(i)>0)corners.setX(i,0);
gable.computeVertexNormals();
// Gable ridge runs along local Z.
function roof(k:Kit,x:number,y:number,z:number,w:number,d:number,rise:number,paint=0x9a8e74){
  const angle=atan2(rise,w/2),length=hypot(rise,w/2);
  for(const s of sides){
    k.part("slate",x+s*w/4,y+rise/2,z,length+.62,.21,d+.7,slate,-s*angle);
    if(k.near){
      k.beam(x+s*w/4,y+rise/2-.07,z-d/2-.36,length+.64,.21,.16,dark,-s*angle);
      k.beam(x+s*w/2,y-.09,z,.18,.26,d+.65,dark);
    }
  }
  if(!k.detail)return;
  k.part("plaster",x,y+rise/2,z,w,rise,d,paint,0,0,0,gable);
  k.beam(x,y+rise,z,.21,.2,d+.82,dark);
  k.beam(x,y+rise*.48,z-d/2,.15,rise,.15,dark);
}
function barrel(k:Kit,x:number,y:number,z:number){
  k.part("oak",x,y+.44,z,.73,.89,.73,0x785138,0,0,0,drum);
  for(const h of [.17,.69])k.part("oak",x,y+h,z,.76,.065,.76,iron,0,0,0,drum);
}
function cart(k:Kit,x:number,y:number,z:number){
  k.beam(x,y+.61,z,1.52,.18,2.35);
  k.beam(x,y+.98,z+1.1,1.5,.71,.1);
  for(const s of sides){
    for(let i=0;i<3;i++)k.beam(x+s*.71,y+.8+i*.22,z,.08,.19,2.22,0x765238);
    k.beam(x+s*.55,y+.48,z-1.82,.12,.12,2.44,oak,0,-.25);
    k.part("oak",x+s*.91,y+.59,z,1.2,1.2,1.2,dark,0,0,PI/2,ring);
    for(let j=0;j<5;j++)k.beam(x+s*.91,y+.59,z,.07,1.1,.07,oak,0,j*PI/5);
  }
}
function gatehouses(k:Kit){
  for(const {x,z,y,s} of gates){
    const h=y-town.y;
    for(const a of sides){
      k.part("stone",x,h+1.57,z+a*3.24,2.6,5.06,1.46,stone);
      if(!k.detail)continue;
      const door=z+a*2.53;
      k.beam(x+s*1.32,h+1.96,door,2.56,3.92,.21);
      for(const dy of [.37,1.84,3.57])k.beam(x+s*1.32,h+dy,door,2.62,.15,.28,iron);
      const peephole=h+(a<0?1.54:1.02);
      k.beam(x+s*1.94,peephole,door,.43,.27,.29,iron);
      if(k.near){
        k.beam(x+s*1.94,peephole,door,.31,.14,.303,0x130e08);
        k.beam(x-s*1.46,h+3.34,z+a*3.22,.58,.1,.1,iron);
        k.beam(x-s*1.56,h+3.28,z+a*3.22,.07,.22,.07,iron);
      }
      k.lamp(x-s*1.56,h+3,z+a*3.22);
      k.part("stone",x-s*3.9,h-.38,z+a*2.57,5.4,1.43,.32,stone);
      if(k.near){
        for(let j=0;j<10;j++)k.beam(x+s*(.14+.26*j),h+1.93,door,.032,3.82,.24,dark);
        k.beam(x-s*3.9,h+.91,z+a*2.57,5.5,.13,.14);
        for(const u of [1.5,3.9,6.3])k.beam(x-s*u,h+.55,z+a*2.57,.18,1.1,.18);
      }
    }
    k.beam(x,h+4.25,z,3.5,.38,8.4,dark);
    roof(k,x,h+4.44,z,3.5,8.4,1.89);
    k.part("stone",x+s*6,h+.96,z-6,3.5,3.3,3,stone);
    roof(k,x+s*6,h+2.61,z-6,3.5,3,1.49);
    if(k.detail){
      k.light(x+s*6-.78,h+1.54,z-4.46,.83,1,.1);
      k.beam(x+s*6+.57,h+1,z-4.46,1.14,2,.17);
      k.beam(x+s*6,h+2.46,z-4.46,3.58,.24,.21);
      for(const a of sides)k.beam(x+s*6+a*1.62,h+1.27,z-4.46,.19,2.6,.2,dark);
      k.part("stone",x-s*3,h-.21,z,6.6,.54,5.07,stone);
      if(k.near)for(let j=0;j<19;j++)k.beam(x-s*j*.34,h+.04,z,.328,.055,4.95);
    }
  }
  const n=k.near?175:k.detail?103:50;
  for(let j=0;j<=n;j++){
    const {x,z}=hedgePoint(hedgeStart+(hedgeEnd-hedgeStart)*j/n);
    if(abs(z-roadZ(x))<4.55)continue;
    const y=street(x,z);
    k.part("leaf",x,y+1.07,z,k.near?3.3:k.detail?4.3:7,3.65+.49*sin(j),k.near?2.75:k.detail?3.8:6,j%3?0x3d4f32:0x4d603c,0,.12,j);
    if(!k.near)continue;
    for(const s of sides){
      k.part("trunk",x,y+.64,z,.16,2.76,.18,dark,s*.58,cos(j));
      k.part("leaf",x+s*.68,y+1.9+.43*sin(j*s),z+.59*cos(j),1.92,1.62,1.9,
        (j+s)%11===0?0x856337:j%3?0x5d6b43:0x4d603c,j,s,j*s);
    }
  }
}
function houses(k:Kit){
  breeHouses.forEach(({x,z,w,d,h,y,yaw,pitch},i)=>{
    k.frame.makeRotationY(yaw).setPosition(x,y-town.y,z);
    const paint=[0xa89b80,0x8b8170,0x9a8e74,0x917a60][i%4],front=-d/2;
    if(!k.detail)k.part("plaster",0,h/2-.5,0,w,h+1,d,paint);
    else{
      k.part("stone",0,.55,0,w-.45,3.9,d-.48,stone);
      k.part("plaster",0,h/2+1.23,0,w,h-2.46,d,paint);
      k.beam(0,2.48,0,w+.19,.29,d+.21,dark);
      k.beam(0,h,0,w+.24,.23,d+.26,dark);
      k.beam(0,1.08,front+.19,1.25,2.16,.22,dark);
      for(const s of sides){
        k.beam(s*w*.47,h/2+1.2,front,.18,h-2.36,.22,dark);
        k.light(s*w*.24,3.55,front-.06,.91,1.24,.11,i%3===1?0x99512c:0xffe2ba);
        if(!k.near)continue;
        k.beam(s*w*.24,3.55,front,.17,1.4,.3,dark);
        k.beam(s*w*.24,2.94,front,1.34,.12,.44);
        k.beam(s*w*.24+s*.69,3.57,front,.36,1.21,.21,0x554739);
        k.beam(s*w*.42,1.22,front+.21,.24,2.55,.25,dark);
        k.beam(s*w*.41,h-.81,front,.14,1.79,.2,dark,s*.48);
        k.beam(s*w*.5,h/2+1.2,0,.22,h-2.4,.19,dark);
        for(const a of sides){
          k.beam(s*w*.5,h/2+1.2,a*d*.47,.21,h-2.4,.21,dark);
          k.beam(s*w*.5,3.57,a*1.6,.18,2.55,.2,dark,0,a*.67);
          k.light(s*w*.5,3.66,a*.84,.09,1.08,.78,0xbc7951);
        }
        k.beam(s*w*.25,3.7,d/2,.17,2.6,.18);
        k.light(s*w*.29,1.38,front+.18,.91,.91,.12);
        k.light(s*w*.34,3.72,d/2,1,1,.1,0xe49d67);
      }
      k.part("stone",w*.31,h+.78,.9,.81,4.67,.88,i%2?brick:stone);
      if(k.near){
        k.beam(0,h/2+1.2,front,.2,h-2.4,.22,dark);
        k.lamp(.91,2.02,front-.18);
        if(h>5.65)k.light(0,5.26,front-.11,1.23,.88,.16);
        if(i%3===0){
          k.beam(-1.37,3.05,front-.7,.1,.12,1.6,iron);
          k.beam(-1.37,2.47,front-1,.13,.84,.92,0x4c503b);
          k.beam(-1.37,2.47,front-1,.15,.49,.49,0xc79f5c,0,.78);
        }
      }
    }
    if(i%4===2){
      k.frame.makeRotationY(yaw+PI/2).setPosition(x,y-town.y,z);
      roof(k,0,h,0,d,w,pitch,paint);
    }else roof(k,0,h,0,w,d,pitch,paint);
  });
  k.frame.identity();
}

function roads(k:Kit){
  const line=Array.from({length:200},(_,i)=>[i-98,roadZ(i-98)]);
  const inner=line.slice(36,164);
  for(const approach of [line.slice(0,37),line.slice(163)])k.path(approach,5,street,"mud",0x594935,.04);
  k.path(inner,5.76,street,"cobbles",0x535652,.068);
  k.path(inner,.21,street,"cobbles",0x313431,.077);
  for(const side of sides)k.path(inner.map(([x,z])=>[x,z+side*3.14]),.75,street,"mud",0x4b3f31,.047);
  for(const [x,end] of [[-50,24],[-12,-25],[-11,27],[23,21],[32,-23]]){
    const start=roadZ(x),n=Math.ceil(abs(start-end));
    k.path(Array.from({length:n+1},(_,i)=>[x+.72*sin(i*.22),start+(end-start)*i/n]),2.86,street,"cobbles",0x696155,.054);
  }
  k.path(Array.from({length:13},(_,i)=>[5,1+i]),16,street,"cobbles",0x565652,.06);
  if(!k.near)return;
  for(const [x,z] of [[-31,12],[41,4]]){
    cart(k,x,street(x,z),z);
    barrel(k,x+1.5,street(x+1.5,z),z);
  }
  const x=-7,z=6,y=street(x,z);
  for(let i=0;i<15;i++){
    const a=i*PI*2/15;
    k.part("stone",x+1.13*sin(a),y+.32,z+1.13*cos(a),.48,1.17,.32,stone,0,0,a);
  }
  for(const s of sides)k.beam(x+s,y+1.46,z,.18,2.91,.18);
  roof(k,x,y+2.78,z,2.6,2.21,1.15);
  k.beam(x,y+1.82,z,2.44,.18,.17);
  for(let j=0;j<19;j++){
    const a=-50+j,b=roadZ(a)+4;
    k.part("stone",a,street(a,b)+.17,b,1.08,.96,.48,0x66645b);
  }
  for(const p of breePosts("bree-town")){
    k.beam(p.x,p.y+p.height/2,p.z+.39,.15,.18,1.12,dark);
    k.beam(p.x,p.y+.99,p.z+.89,.035,.79,.035,iron);
    k.lamp(p.x,p.y+.55,p.z+.89);
  }
  const drops=new Float32Array(1100*6);
  for(let i=0;i<drops.length;i+=6){
    const x=59*sin(i*71),y=17*sin(i*13);
    let z=26*cos(i*29);
    if(x> -7 && x<27 && z>10)z=-z;
    drops.set([x,y,z,x+.042,y-.44,z+.017],i);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.BufferAttribute(drops,3));
  const material=new T.LineBasicMaterial({color:0xa2baca,transparent:true,opacity:.24,depthWrite:false});
  const fall={value:0};
  material.onBeforeCompile=s=>{
    s.uniforms.fall=fall;
    s.vertexShader="uniform float fall;\n"+s.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float head=position.y+float(gl_VertexID%2)*.44;
      transformed.y=mod(head-fall,17.)-3.-float(gl_VertexID%2)*.44;
    `);
  };
  k.group.add(new T.LineSegments(g,material));
  k.animate.push(t=>{fall.value=(t*12)%17;});
}

function commonRoom(k:Kit){
  k.beam(-3,-.14,5,14,.28,10,0x694a34);
  for(let i=0;i<3;i++)k.part("stone",0,-.25+i*.05,-1.25+i*.5,3.4,.3,.5,stone);
  if(!k.near)return;
  // Leave the west stairwell open through the ceiling.
  k.beam(-2,3.4,5,12,.4,10,dark);
  for(let j=0;j<6;j++){
    k.beam(-2,3.12,j*1.84+.4,12,.23,.23,oak);
    if(j%2)for(const a of [-4,2]){
      k.beam(a,2.91,j*1.84+.4,.04,.52,.04,iron);
      k.lamp(a,2.54,j*1.84+.4);
    }
  }
  for(let j=1;j<=18;j++){
    const h=stairTop(j);
    k.beam(-8.85,h-.1,2+(j-.5)/3,1.7,.2,.34,0x745135);
    if(j%3===0)k.beam(-8.11,h+.43,2+(j-.5)/3,.07,.91,.07);
  }
  k.beam(-8.85,3.5,8.9,1.7,.2,1.8);
  k.beam(-8.11,2.8,5,.12,.11,7,oak,0,-atan2(3.6,6));
  k.beam(-6.7,.5,5,.92,1,4.76);
  k.beam(-6.7,1.04,5,1.09,.12,5,0x815637);
  for(let j=0;j<5;j++){
    barrel(k,-7.59,0,3.25+j*.86);
    if(j<4)barrel(k,-7.59,.89,3.25+j*.86);
  }
  function table(x:number,z:number,length:number,h:number,bench:boolean){
    k.beam(x,h,z,.86,.12,length,0x755136);
    for(const s of sides){
      k.beam(x,h/2,z+s*length*.36,.68,h,.14);
      const a=x+s*.87;
      k.beam(a,h*.56,z,.36,.11,bench?length:.39);
      for(const side of sides)k.beam(a,h*.28,z+side*(bench?length*.38:.13),.27,h*.54,.09);
      k.part("oak",x+s*.24,h+.18,z+s*length*.21,.14,.23,.14,0xb08a5a,0,0,0,drum);
      k.beam(x+s*.34,h+.18,z+s*length*.21,.08,.11,.04,iron);
    }
    if(h>.6){k.beam(x,h+.19,z,.075,.27,.075,0xffcb89);k.light(x,h+.37,z,.052,.13,.052);}
  }
  table(-3.66,3,3.25,.78,true);table(2.22,4.52,3.46,.78,true);
  table(2.37,8.41,1.06,.72,false);table(-3.56,6.29,1.13,.45,false);
  for(const a of [-5.26,-2.34])k.part("stone",a,1.08,9.37,.67,2.16,1.21,stone);
  k.part("stone",-3.8,2.3,9.41,3.79,1.89,1.14,stone);
  k.beam(-3.8,1.76,8.77,3.82,.21,.41);
  k.part("stone",-3.8,.11,9,3.62,.22,1.39,0x555047);
  k.beam(-3.8,.92,9.68,2.29,1.54,.22,0x231811);
  for(let i=0;i<8;i++)k.beam(-3.8+.62*sin(i),.34,9+.23*cos(i),1.08,.18,.2,0x211711,0,0,i);
  const fire=new T.PointLight(0xff8f36,17,9,1.6),door=new T.PointLight(0xffac57,9,6,1.5);
  fire.position.set(-3.8,1,8.35);door.position.set(0,2.32,-.52);
  // One additive batch for the fire, low coals and drifting sparks.
  const flames=new T.InstancedMesh(new T.PlaneGeometry(),hearthGlow(),57);
  for(let j=0;j<flames.count;j++){
    const color=j<27?(j%3?0xffb453:0xfff1c4):j<45?0xff4410:0xff942d;
    flames.setColorAt(j,new T.Color(color));
  }
  fire.intensity=0;door.intensity=0;
  k.group.add(fire,door,flames);
  const existing=k.group.userData.nightLights??[];
  existing.push({x:-3.8,y:1,z:8.35,nx:0,nz:0,flame:true},{x:0,y:2.32,z:-.52,nx:0,nz:-1,flame:false});
  k.group.userData.nightLights=existing;
  const m=new T.Matrix4(),sway=new T.Matrix4(),scale=new T.Vector3();
  k.animate.push((t,d)=>{
    fire.visible=door.visible=false;
    flames.visible=d<35;
    if(d>=35)return;
    fire.intensity=0;
    door.intensity=0;
    for(let j=0;j<flames.count;j++){
      const x=-3.8+.78*sin(j*7),z=8.89+.23*cos(j*3);
      if(j<27){
        const phase=t*(3.2+.7*cos(j))+j*5;
        const h=.89+.19*sin(j*4)+.12*sin(phase)+.06*cos(phase*2);
        m.makeRotationY(.94*sin(j*2)).multiply(sway.makeRotationZ(.16*sin(phase*.78)));
        m.scale(scale.set(.45+.09*cos(j),h,1)).setPosition(x,.34+h*.5+.035*sin(phase),z);
      }else if(j<45){
        m.makeRotationX(-PI*.37).scale(scale.set(.62,.49+.07*sin(t*4+j),1)).setPosition(x,.29,z);
      }else{
        const rise=(t*.64+j*.31)%1,size=.055*sin(PI*rise);
        m.makeScale(size,size*1.8,1).setPosition(x+.06*sin(t*3+j),.55+rise,z);
      }
      flames.setMatrixAt(j,m);
    }
    flames.instanceMatrix.needsUpdate=true;
  });
}
function yard(k:Kit){
  k.part("cobbles",2,-.15,17,16,.3,14,0x555652);
  for(let j=0;j<6;j++)k.part("stone",10.5+j,j/6-.15,16.5,1,.3,5,stone);
  k.part("cobbles",19,.85,18,6,.3,10,0x635744);
  k.part("slate",19,4.43,18,6.5,.23,10.62,slate,.16);
  k.beam(21.91,2.74,18,.18,3.68,10);
  k.beam(-5.14,3.46,17,1.92,.28,14);
  k.part("slate",-5.12,6.16,17,2.34,.2,14,slate,-.21);
  for(const h of [3.92,4.56])k.beam(-4.28,h,17,.1,.12,14);
  for(let i=0;i<=5;i++)k.beam(-4.28,3,10+i*2.77,.18,6,.19);
  for(let i=0;i<=4;i++){
    k.beam(16.19,2.44,13+i*2.5,.21,3.19,.21);
    k.beam(19,1.61,13+i*2.5,6,1.28,.14);
    if(i<4)k.part("oak",20,.99,14.25+i*2.5,2.33,1.86,1.92,0xb68f49,0,.11,i,leaf);
  }
  k.part("stone",16.7,1.32,22,1.32,.65,.88,stone);
  k.part("cobbles",16.7,1.66,22,1.13,.03,.71,0x324446);
  // A back wicket opens onto the hill path at local X = 5.5.
  k.part("stone",-.83,.29,24,10.34,1.12,.42,stone);
  k.part("stone",8.35,.29,24,3.3,1.12,.42,stone);
  for(const x of [4.34,6.7])k.beam(x,.68,24,.18,1.42,.18);
  if(!k.near)return;
  cart(k,-2.8,0,19);
  for(let i=0;i<4;i++){
    barrel(k,9.46,0,14+i*.82);
    k.beam(-5,.42+.84*Math.floor(i/2),22+i%2,.84,.84,.84,oak,0,0,i*.11);
  }
  for(let j=0;j<30;j++)k.beam(-4.28,4,10+j*.47,.06,1,.06);
}
function inn(k:Kit){
  for(const [x,z,w,d] of innWalls)k.part("stone",x,1.34,z,w,4.52,d,stone);
  // Raise the floor above the passage so the curved soffit stays visible.
  k.part("plaster",-2,6.05,5,12,4.9,11.33,0xa89b80);
  k.part("plaster",12,6.05,5,8,4.9,11.33,0xa89b80);
  k.part("plaster",6,6.5,5,4,4,11.33,0xa89b80);
  if(k.detail)for(let j=-8;j<=8;j++){
    const a=j*.18,h=3.36+.94*cos(a);
    k.part("stone",6+2.07*sin(a),h,5,.43,.42,11.42,0x66645b,-atan2(.94*sin(a),2.07*cos(a)));
    k.part("stone",6+2.07*sin(a),(h+4.59)/2,5,.41,4.59-h,11.32,stone);
  }
  k.part("plaster",-9,7.33,5,2,2.34,11.33,0x91856e);
  for(const z of [-.18,10.18])k.part("plaster",-9,4.91,z,2,2.62,.97,0x91856e);
  k.part("plaster",-9.88,4.91,5,.24,2.62,10,0x91856e);

  for(const x of [-8,13]){
    const width=x<0?4.62:6.62;
    k.part("plaster",x,5.16,17,width,3.12,14.6,0x908471);
    roof(k,x,6.72,17,width,14.6,2.93);
  }
  k.frame.makeRotationY(PI/2).setPosition(3,8.49,5);
  roof(k,0,0,0,11.3,26.8,3.95);
  k.frame.identity();
  for(const x of [-5,11.5]){
    k.part("plaster",x,5.99,-.8,6.25,4.78,1.72,0xa39579);
    roof(k,x,8.38,1.67,6.25,6.66,3.61);
  }
  const stacks=[[-9.6,4],[-3.8,9],[15.6,5]];
  for(const [x,z] of stacks){
    k.part("stone",x,8.4,z,1.4,9.55,1.46,stone);
    k.part("stone",x,13.17,z,1.64,.37,1.69,brick);
  }
  if(!k.detail)return;
  commonRoom(k);yard(k);
  k.part("cobbles",6,-.14,5,4,.28,10,0x515251);
  for(const z of [0,10]){
    k.beam(0,3.16,z,2.42,.89,.49);
    for(const x of [-7,-3,2.76]){
      k.beam(x,1.73,z,1.36,1.52,.47,dark);
      k.light(x,1.73,z,1.09,1.27,.5);
    }
    for(const s of sides){
      k.beam(s*1.17,1.53,z,.21,3.06,.54,dark);
      k.lamp(s*1.61,2.08,z+(z?.44:-.44));
      k.part("stone",6+s*2.04,1.72,z+(z?.39:-.39),.38,3.44,1.12,0x898276);
      k.part("stone",6+s*2.04,3.35,z+(z?.38:-.38),.52,.25,1.28,stone);
      k.lamp(6+s*2.5,2.41,z+(z?.57:-.57));
    }
    for(let j=-8;j<=8;j++){
      const a=j*.18;
      k.part("stone",6+2.07*sin(a),3.36+.94*cos(a),z+(z?.5:-.5),.43,.42,1.15,0x898276,-atan2(.94*sin(a),2.07*cos(a)));
    }
    for(const x of [10,13.84])k.light(x,1.76,z,1.28,1.39,.23);
  }
  for(const x of [-5,11.5]){
    for(const h of [3.64,6.03,8.42])k.beam(x,h,-1.68,6.52,.24,.28,dark);
    for(const s of sides){
      k.beam(x+s*3,6,-1.72,.25,4.8,.27,dark);
      k.beam(x+s*2.47,7.2,-1.73,.17,2.64,.21,oak,-s*.45);
    }
    k.light(x,9.24,-1.74,1.34,1.22,.19);
  }
  for(const y of [3.63,6,8.43]){
    for(const z of [-.65,10.65]){
      if(y<4){
        k.beam(-3.14,y,z,14.27,.25,.31,dark);
        k.beam(12.14,y,z,8.27,.25,.31,dark);
      }else k.beam(3,y,z,26.55,.25,.31,dark);
    }
    for(const x of [-10,16])k.beam(x,y,5,.31,.25,11.61,dark);
  }
  for(let j=0;j<17;j++){
    const x=-9.78+j*1.61,z=abs(x+5)<3.13 || abs(x-11.5)<3.13?-1.7:-.73;
    const overArch=x>4 && x<8;
    k.beam(x,overArch?6.48:6,10.71,.18,overArch?3.95:4.91,.2,dark);
    if(j>2 && j<12)for(const h of [4.86,7.19]){
      if(h<5 && j>=8)continue;
      k.beam(x+.79,h,10.68,1.24,1.56,.21,dark);
      k.light(x+.79,h,10.8,.95,1.32,.12,j%3?0xffdeb1:0xb1733f);
    }
    k.beam(x,overArch?6.48:6,z,.18,overArch?3.95:4.9,.23,dark);
    if(j===16)continue;
    for(const h of [4.84,7.25])if((j+Math.floor(h))%3!==1){
      if(h<5 && j>=8 && j<=10)continue;
      k.beam(x+.8,h,z,1.18,1.6,.25,dark);
      k.light(x+.8,h,z-.14,.93,1.34,.14,j%4?0xffdfa9:0xc67e3c);
      k.beam(x+.8,h-.81,z-.16,1.38,.12,.42);
    }
  }
  for(const x of [-10,16]){
    for(let i=0;i<6;i++){
      k.beam(x,5.97,i*2,.27,4.89,.25,dark);
      k.light(x,4.85,i*2+.84,.14,1.32,1.11);
    }
  }
  for(const x of [-8,13]){
    for(let i=0;i<7;i++){
      const z=11+i*2;
      k.beam(x,5.18,z,x<0?4.85:6.89,3.17,.2,dark);
      k.light(x,5.18,z+.84,x<0?4.71:6.72,1.37,1.06);
    }
  }
  // Shield faces north. Keep the bracket above the foot traffic.
  k.beam(2.31,3.81,-1.61,.11,.12,2.18,iron);
  k.beam(2.31,3.49,-1.08,.09,.09,1.07,iron,0,.61);
  for(const s of sides)k.beam(2.31+s*.44,3.47,-2.31,.046,.72,.046,iron);
  k.beam(2.31,3.77,-2.31,1.31,.09,.1,iron);
  const sign=new T.Mesh(new T.PlaneGeometry(1.29,1.61),ponySign());
  sign.name="The Prancing Pony";sign.rotation.y=PI;sign.position.set(2.31,2.42,-2.31);
  k.group.add(sign);k.lamp(2.31,3.54,-2.44);
  if(!k.near)return;
  const smoke=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:softDisc(),transparent:true,
    depthWrite:false,side:T.DoubleSide,color:0xa9a8a4,opacity:.19}),18);
  smoke.material.forceSinglePass=true;
  k.group.add(smoke);
  const m=new T.Matrix4(),sway=new T.Matrix4(),scale=new T.Vector3();
  k.animate.push(t=>{
    for(let j=0;j<18;j++){
      const [x,z]=stacks[j%3],a=(t*.24+j*.17)%1;
      smoke.setMatrixAt(j,m.makeRotationY(j).scale(scale.set(1.4+2*a,2+a,1))
        .setPosition(x+a*a*2+.18*sin(t+j),13.51+4*a,z));
    }
    smoke.instanceMatrix.needsUpdate=true;
  });
}
function hillside(k:Kit){
  for(let i=0;i<(k.detail?41:13);i++){
    const r=8+(i*31%43),x=r*cos(i*2.4),z=r*sin(i*2.4),y=slope(x,z);
    if(z< -9 && abs(x)<31 || abs(x)<8 && z<10)continue;
    k.part("trunk",x,y+2.4,z,.84,7.37,.85,dark,.06*sin(i));
    for(let j=0;j<(k.near?6:k.detail?3:1);j++){
      const a=j*2.4+i;
      if(k.near)k.part("trunk",x+cos(a),y+4.68,z+sin(a),.38,4,.36,oak,-.7,0,-a);
      k.part("leaf",x+2*cos(a),y+6.9+1.45*sin(a*3),z+2*sin(a),5.9,5.11,5.8,
        [0x5d6b43,0x74603c,0x827442,0x4d603c][(i+j)%4],j,i,a);
    }
  }
  if(!k.detail)return;
  for(const [i,{x,z}] of burrows.entries()){
    const y=slope(x,z);
    k.part("stone",x,y+.69,z+2,6.84,4.27,4.08,0x686457);
    k.part("leaf",x,y+2.36,z+2.6,7.73,2.38,5.71,0x596044);
    k.part("stone",x+1.83,y+3.46,z+2,.68,2.33,.76,brick);
    k.part("oak",x,y+1.08,z-.13,2.07,.19,2.07,[0x614134,0x354932,0x38474f,0x7f5732,0x6c3324][i],0,PI/2,0,drum);
    k.part("stone",x,y+1.08,z-.22,2.51,2.51,2.51,stone,0,0,0,ring);
    k.part("oak",x,y+1.08,z-.28,.17,.14,.17,0xc19b51,0,0,0,leaf);
    for(const s of sides){
      k.light(x+s*2.12,y+1.42,z-.12,.67,.67,.11);
      k.part("oak",x+s*2.12,y+1.42,z-.22,1.01,1.01,1.01,dark,0,0,0,ring);
    }
  }
  // Pass between the central two doorways before turning onto the summit.
  const points=Array.from({length:52},(_,i)=>[-5.5+Math.max(0,i-32)*.29+Math.max(0,Math.abs(i-23)-9)*.39*sin(i*.36),-51+i]);
  k.path(points,1.98,slope,"mud",0x8b7551,.087);
  for(let i=0;i<27;i++){
    const x=i-13,z=9+2*sin(i*.23);
    k.part("stone",x,slope(x,z)+.12,z,1.11,1.17,.54,i%3?0x66645b:0x535b42);
  }
  k.beam(0,1.04,5,12.32,.15,.13);
}

export function breeModel(id:string){
  const root=new T.Group(),site=breeSite(id)!,supports=breePosts(id);
  root.userData.rayRadius=site.radius;
  const posts=new T.InstancedMesh(box,new T.MeshStandardMaterial({color:oak}),supports.length);
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach(({x,y,z,width,height,depth},i)=>{
      if(!(mask&1<<i))posts.setMatrixAt(posts.count++,new T.Matrix4().makeScale(width,height,depth).setPosition(x,y,z));
    });
    posts.instanceMatrix.needsUpdate=true;posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  const animations:Kit["animate"][]=[];
  const select=tiers(root,breeLod,level=>{
    if(level===3)return skyline(id);
    const k=new Kit(level);
    animations[level]=k.animate;
    switch(id){
      case "bree-gates":gatehouses(k);break;
      case "bree-pony":inn(k);break;
      case "bree-town":houses(k);if(k.detail)roads(k);break;
      case "bree-hill":hillside(k);break;
    }
    return k.finish();
  });
  function tick(_dt:number,t:number,x:number,z:number){
    const distance=hypot(x-root.position.x,z-root.position.z),level=select(distance,t);
    posts.visible=level>=0 && level<2;
    animations[level]?.forEach(fn=>fn(t,distance));
  }
  return {root,tick};
}

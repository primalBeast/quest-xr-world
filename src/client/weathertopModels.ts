import * as T from "three";
import { arcade, flights, grade, pathDistance, pathLength, pathPoint, ramparts, steps, summit, tread,
  weathertopHeight, weathertopLod, weathertopPosts, weathertopSite } from "../shared/weathertop.ts";
import { island } from "../shared/heightmap.ts";
import { hearthGlow } from "./breeMaterials.ts";
import { softDisc, tiers } from "./ereborMaterials.ts";
import { finish, ruinSilhouette } from "./weathertopMaterials.ts";

const {sin,cos,PI,hypot,abs}=Math;
const ashlar=[0x888781,0x969488,0x787b77,0x85857b,0x887f75];
const basalt=[0x62635d,0x555753,0x747166,0x484b49];
const turf=[0x6d684a,0x7c7253,0x555b40,0x8a7c5c];
const ground=(x:number,z:number)=>(island?.grid.elevation(x+summit.x,z+summit.z)??
  weathertopHeight(x+summit.x,z+summit.z,17))-summit.y;

// Loft horizontal rings. Duplicate the seam so the bed lines wrap continuously.
function loft(n:number,profile:number[][],flutes=false){
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  for(const [j,[y,r]] of profile.entries())for(let i=0;i<=n;i++){
    const a=i*2*PI/n,k=pos.length/3;
    const ridge=flutes?(i%2?.94:1):1+.09*sin(3*a+j*.35)+.046*cos(5*a-j*.6);
    pos.push(r*ridge*sin(a),y+(flutes?0:.018*sin(a*3+j)),r*ridge*cos(a));
    uv.push(i/n*3,(y+.5)*(flutes?4:1));
    if(i && j)idx.push(k-n-2,k-n-1,k,k,k-1,k-n-2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  return g;
}

// Split corners, irregular arrises and a narrow weathered bevel on top.
function chipped(broken=false){
  const rim=broken?[[-.51,-.23],[-.39,.48],[.17,.51],[.49,.18],[.44,-.42],[-.19,-.51]]:[[-.5,-.38],[-.5,.5],[.36,.5],[.5,.37],[.5,-.5],[-.33,-.5]];
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  for(const [j,y] of [-.5,.28,.5].entries())rim.forEach(([x,z],i)=>{
    const r=j===2? .87+.09*sin(i*4):1;
    pos.push(x*r,y+(j===1?.14*cos(i*5):j===2?(broken?.17:.054)*sin(i*7):0),z*r);
    const a=i+j*6,b=(i+1)%6+j*6;
    if(j)idx.push(a-6,b-6,b,b,a,a-6);
    if(i>=2 && j===2)idx.push(12,a-1,a,0,i,i-1);
  });
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
  const flat=g.toNonIndexed();flat.computeVertexNormals();
  const {position:p,normal:v}=flat.attributes;
  for(let i=0;i<p.count;i++)uv.push(abs(v.getX(i))>.6?p.getZ(i):p.getX(i),abs(v.getY(i))>.6?p.getZ(i):p.getY(i)*.52);
  flat.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  return flat;
}
function tussock(){
  const vertices:number[]=[];
  for(let i=0;i<7;i++){
    const x=.43*cos(i*2.4),z=.45*sin(i*2.4);
    vertices.push(x*.45-.05,0,z*.45,x*.45+.05,0,z*.45,x+.29,.68+.3*sin(i*7),z);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));g.computeVertexNormals();
  return g;
}
// A fissured rock face with a sloping, grass-covered lip. The upper
// ledges shear sideways relative to the deeply buried foot.
function outcrop(n:number){
  const g=loft(n,[[-.55,0],[-.52,.47],[-.16,.49],[-.14,.44],[.17,.53],[.4,.49],[.48,.36],[.51,0]]);
  const p=g.attributes.position,colors:number[]=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=i*2*PI/n;
    const joint=1-.24*Math.max(0,cos(4*a+y))**6;
    p.setXYZ(i,x*joint+.19*y,y+.15*x-.08*z+.037*sin(3*a),z*joint);
    g.attributes.uv.setY(i,3.7*y+.16*x);
    const cap=y>.43;
    const shade=joint*(.87+.19*sin(7*a+y));
    colors.push(shade,shade,shade*(cap?.57:1));
  }
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}
const shapes={
  block:chipped(),shard:chipped(true),plain:new T.BoxGeometry(),stone:new T.IcosahedronGeometry(.56),
  drum:new T.CylinderGeometry(.48,.5,1,10),grass:tussock(),
  cliff:outcrop(10),ridge:outcrop(6),
  coal:new T.IcosahedronGeometry(.5)
};
type Shape=keyof typeof shapes;
class Kit{
  root=new T.Group();
  batches=new Map<Shape,{matrix:T.Matrix4,color:T.Color}[]>();
  near:boolean;
  detail:boolean;
  constructor(level:number){this.near=level===0;this.detail=level<2;}
  put(kind:Shape,x:number,y:number,z:number,w:number,h:number,d:number,tint:number,yaw=0,roll=0,pitch=0){
    if((kind==="block" || kind==="shard") && !this.near)kind="plain";
    const batch=this.batches.get(kind)??[];
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll,"YXZ"))
      .scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    batch.push({matrix,color:new T.Color(tint)});this.batches.set(kind,batch);
  }
  finish(){
    for(const [kind,batch] of this.batches){
      const mat=kind==="coal"?new T.MeshBasicMaterial({toneMapped:false}):
        kind==="grass"?new T.MeshLambertMaterial({side:T.DoubleSide}):
        this.detail?finish(kind==="stone"||kind==="cliff"||kind==="ridge"?"crag":"stone"):new T.MeshLambertMaterial();
      mat.vertexColors=kind==="cliff"||kind==="ridge";
      mat.forceSinglePass=true;
      const mesh=new T.InstancedMesh(shapes[kind],mat,batch.length);
      batch.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
      mesh.name=kind;mesh.receiveShadow=this.detail;mesh.castShadow=this.near && kind!=="grass";
      this.root.add(mesh);
    }
    return this.root;
  }
}

function ruins(k:Kit){
  for(const [i,p] of ramparts.entries()){
    // The southern breach cuts back into the last few courses on each side.
    const breach=p.z>21, east=p.x>0;
    const rows=k.near?Math.ceil(p.height/.65):k.detail?Math.ceil(p.height/1.8):1;
    // Vary the bed joints while keeping adjacent stones in contact.
    const bed=(j:number)=>j*p.height/rows+(j && j<rows?.115*sin(i*11+j*4):0);
    for(let j=0;j<rows;j++){
      const top=j===rows-1,base=bed(j);
      const cut=.5+.19*sin(i*13+j*3.7);
      const lost=breach && k.detail ? Math.max(0,base/p.height-.63)*(east?2.1:1.65) : 0;
      const left=east?lost:0,right=east?1:1-lost;
      const split=k.near && (top || (i+j)%3) && right-left>.63;
      const ends=split?[left,left+(right-left)*cut,right]:[left,right];
      for(let b=0;b<ends.length-1;b++){
        const u=(ends[b]+ends[b+1]-1)/2,a=p.yaw+u*PI/32;
        const t=i*37+j*13+b*2.7,h=bed(j+1)-base+(top?.24*sin(t):0);
        const radius=22+.086*cos(t);
        k.put(top || cos(t*7)>.63?"shard":"block",radius*sin(a),base+h/2-.025,radius*cos(a),
          2.34*(ends[b+1]-ends[b]),h+.085,p.depth+.21*sin(t),ashlar[(i*3+j+b)%5],
          a+.047*sin(t*5),(top?.27:.061)*cos(t),.057*sin(t));
        if(top && k.detail){
          k.put("stone",radius*sin(a),base+h,radius*cos(a),1.16,.49+.32*cos(t),1.31,
            i%3?0x77766c:0x61643e,t,j);
        }
      }
    }
    if(k.detail && p.height>4){
      k.put("block",p.x,2.76,p.z,2.32,.21,p.depth+.28,0x8c8b73,p.yaw);
      if(i%3===0){
        const courses=k.near?Math.ceil(p.height*.86):3,h=p.height*.68/courses;
        for(let j=0;j<courses;j++){
          const r=23.47-.84*j/courses;
          k.put("block",r*sin(p.yaw),(j+.5)*h,r*cos(p.yaw),1.54-.38*j/courses,h+.07,
            1.73+.15*cos(j),ashlar[(i+j)%5],p.yaw,.06*sin(j),-.09);
        }
      }
    }
  }
  // Fallen ashlar on both faces of the breach, clear of the paved approach.
  if(k.detail)for(const [i,[x,y,z,w,yaw,roll]] of [
    [-5.4,.32,23.1,1.85,.44,-.27],[-4.3,.19,23.8,1.16,-.69,.19],
    [-6.1,.67,22.73,1.53,-.21,.74],[-7.38,.2,23.33,1.19,.81,-.12],
    [-4.76,.25,19.14,1.64,.35,.28],
    [4.55,.23,23.51,1.54,-.48,.14],[5.87,.42,23.35,1.81,.73,-.42],
    [6.67,.25,22.66,1.27,.08,.31],[5.76,.21,24.62,.97,-.28,.12],
    [5.1,.34,19.24,1.87,-.66,-.33]
  ].entries()){
    k.put("shard",x,y,z,w,.68,1.13,ashlar[i%5],yaw,roll,.24*sin(i*4));
  }
  for(const [i,p] of arcade.entries()){
    const n=p.h>5 && k.detail?(k.near?12:4):1;
    for(let j=0;j<n;j++)k.put("block",p.x,p.y+p.h*((j+.5)/n-.5),-21,p.w,p.h/n+.025,
      2.44+.17*sin(i+j),ashlar[(i+j)%5],0,p.roll);
    if(n>1)for(const y of [.32,5.76,6.08])k.put("block",p.x,y,-21,2.54,.32,2.9,0x8c8b73);
  }
  if(!k.detail)return;
  // Each run has its own gauge and offset. Leave islands of flags,
  // with the low corners disappearing into the soil between them.
  let seed=629;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let z=-17;z<27;){
    const depth=.72+rand()*.86;
    for(let edge=-11-rand();edge<11;){
      const width=.72+rand()*1.59,x=edge+width/2;
      edge+=width;
      const lane=abs(x)<2.1+.74*sin(z*1.3);
      if(!lane && (!k.near || hypot(x,z)>8+2.2*cos(x*.8+z*.6)))continue;
      const wear=sin(x*1.4+z*.7)+cos(.82*z-x*.38);
      const missing=rand()<(lane?.22:.52)+wear*.17;
      const y=rand()*.048-.105-.021*wear;
      if(!missing)k.put(rand()<.56?"shard":"block",x,y,z,width*.96,.22,depth*.93,
        [0x928271,0x867e71,0x777568,0x756c5f][Math.floor(4*rand())],
        rand()*.32-.16,.08*sin(edge*7),.063*cos(x*5));
      const u=x+width*.48;
      if(!k.near || hypot(u-2.9,z-1.3)<2 || hypot(u,z-8)<1.5 || hypot(u,z)<1.6)continue;
      if(rand()<(missing?.86:.34)){
        for(let i=0;i<4;i++)k.put("grass",u+rand()*.42,-.02,z+rand()*.47,
          .38,.13+rand()*.23,.35,turf[i],i*2+z);
        k.put("stone",u,.012,z,.18+rand()*.35,.13,.24,basalt[1],z);
      }
    }
    z+=depth;
  }
  for(let j=0;j<8;j++){
    const w=1.24-j*.13;
    k.put("stone",-5+.07*sin(j),.13+j*.2,3,w,.35,w*.91,basalt[j%4],j);
  }
}

function approach(k:Kit){
  if(!k.detail)return;
  const pos:number[]=[],uv:number[]=[],idx:number[]=[],colors:number[]=[];
  const n=Math.ceil(pathLength/(k.near?.72:1.7));
  for(let i=0;i<=n;i++){
    const s=pathLength*i/n,p=pathPoint(s);
    const stairs=flights.some(a=>s>a-4 && s<a+steps*tread+4);
    const w=stairs ? 1.82 : 1.77+.16*sin(s*.58)+.09*cos(s*1.3);
    // Darken the ragged shoulders into the heath and wear through the
    // lighter centre as the trail meets the first surviving flags.
    for(const [j,side] of [-w-.32,-w+.51,w-.51,w+.35].entries()){
      const edge=j===0 || j===3;
      const offset=side+(edge ? .14*sin(s*2+j) : .09*cos(s+j));
      pos.push(p.x+offset*cos(p.yaw),p.y-summit.y+(edge?.016:.038),p.z-offset*sin(p.yaw));
      uv.push(offset/2,s/2);
      const shade=edge?.21:.91+.09*sin(s*1.7+j)-.63*T.MathUtils.smoothstep(s,pathLength-4,pathLength);
      colors.push(shade,shade,shade);
      const v=4*i+j;
      if(i && j)idx.push(v-5,v-1,v,v,v-4,v-5);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  const gravel=finish("gravel");gravel.color.setHex(0xd7bc8d);gravel.vertexColors=true;
  const path=new T.Mesh(g,gravel);path.receiveShadow=true;k.root.add(path);
  for(const a of flights)for(let i=0;i<steps;i++){
    const s=a+i*tread,p=pathPoint(s+tread/2);
    k.put("block",p.x,grade(s)+.2-summit.y-.145,p.z,3.55+.16*sin(i*7),.34,.9,ashlar[i%5],p.yaw);
  }
}

function slopes(k:Kit){
  // Group exposed beds into broad fans with deep vertical joints. Reserve
  // the largest footprint at each centre at every tier for trail clearance.
  for(let i=0;i<89;i++){
    const a=i*2.4,r=36+36*(.5+.5*sin(i*17)),x=r*sin(a),z=r*cos(a);
    if(pathDistance(x,z).d<6 || !k.detail && i%2)continue;
    const h=12+5*cos(i*7),w=7.3+1.3*cos(i*5);
    const y=Math.min(-h*.61,ground(x,z)-h*.12);
    k.put(k.near?"cliff":k.detail?"ridge":"stone",x,y,z,w,h,6.6,ashlar[i%5],a,.16*sin(i),-.14);
  }
  if(!k.detail)return;
  // Interlocking spurs on the road-facing slope. Give each buttress a
  // different exposed height, with deep grassy clefts between groups.
  for(const [x,z,w,h,lean,yaw,buried] of [
    [-45,68,16,12,-.13,-.54,.31],[-35,72,15,18,.17,.17,.22],[-30,78,9,11,.09,-.31,.37],
    [-15,76,14,14,-.16,-.78,.28],[-9,77,10,19,.13,.29,.19],[-7,82,10,9,.09,.64,.32],
    [6,74,14,19,-.14,-.27,.24],[13,77,11,14,-.21,.45,.26],[28,83,13,8,.11,-.69,.32],
    [31,72,12,13,.18,.53,.29]
  ]){
    k.put("cliff",x,ground(x,z)-h*buried,z,w,h,8,0x83837e,yaw,lean,-.21);
  }
  for(let i=0;i<32;i++){
    const a=i*2.4,r=26+12*(1+cos(i*9)),x=r*sin(a),z=r*cos(a);
    if(pathDistance(x,z).d<4)continue;
    k.put(i%3?"block":"drum",x,ground(x,z)+.21,z,1.43,1.15,1.47,ashlar[i%5],a,1.47,.32);
  }
  let seed=179;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<44;i++){
    const x=rand()*93-47,z=94+rand()*49;
    for(let j=0;j<(k.near?10:6);j++){
      const u=x+j*.48,v=z+.8*sin(j)+rand();
      if(pathDistance(u,v).d<2.7)continue;
      k.put("grass",u,ground(u,v)-.08,v,1.28,.42+rand()*.63,1.18,turf[j%4],j);
    }
  }
  for(let i=0;i<(k.near?437:125);i++){
    const a=rand()*2*PI,r=i%3?18+rand()*6:31+rand()*84;
    const x=r*sin(a),z=r*cos(a);
    if(pathDistance(x,z).d<3.4 || abs(x)<3 && r<27)continue;
    const w=(r<27?1.35:2.9)*rand()**2+.12;
    k.put("stone",x,ground(x,z)+w*.11,z,w,w*.84,w*1.27,basalt[i%4],i,i*.5);
    if(k.near)for(let j=0;j<3;j++){
      const u=x+rand()*1.6-.8,v=z+rand()*1.6-.8;
      k.put("grass",u,ground(u,v)-.06,v,.75,.27+.55*rand(),.69,turf[(i+j)%4],i+j);
    }
  }
}

function fire(k:Kit){
  const x=2.9,z=1.3;
  const ash=new T.Mesh(new T.PlaneGeometry(5.8,5.1),new T.MeshBasicMaterial({
    map:softDisc(),color:0x181514,opacity:.84,transparent:true,depthWrite:false}));
  ash.rotation.x=-PI/2;ash.position.set(x,.105,z);k.root.add(ash);
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    k.put("stone",x+.85*sin(a),.16,z+.85*cos(a),.38,.28,.31,basalt[i%4],a);
    k.put("coal",x+.45*sin(i*7),.21,z+.41*cos(i*3),.16,.14,.24,i%3?0xff6421:0xffb451,i);
    if(i<6)k.put("drum",x+.29*sin(a),.245,z+.27*cos(a),.17,1.04,.17,0x302d29,a,1.34);
  }
  const flames=new T.InstancedMesh(new T.PlaneGeometry(),hearthGlow(),12);
  const light=new T.PointLight(0xffae54,4,7);
  light.position.set(x,.84,z);light.intensity=0;k.root.add(flames,light);
  k.root.userData.nightLights=[{x,y:.84,z,nx:0,nz:0,flame:true}];
  const matrix=new T.Matrix4(),scale=new T.Vector3();
  return (t:number,d:number)=>{
    light.visible=false;
    light.intensity=0;
    for(let i=0;i<12;i++){
      const h=.74+.22*sin(t*8+i)+.19*cos(t*13+i*7);
      flames.setMatrixAt(i,matrix.makeRotationY(i*2.4).scale(scale.set(.56,h,1))
        .setPosition(x+.27*sin(i)+.07*sin(t*4+i),.19+h*.47,z+.27*cos(i)));
    }
    flames.instanceMatrix.needsUpdate=true;
  };
}

export function weathertopModel(id:string){
  const root=new T.Group(),supports=weathertopPosts();
  root.userData.rayRadius=weathertopSite(id)!.radius;
  const shaft=loft(16,[[-.5,0],[-.5,.59],[-.43,.59],[-.4,.48],[-.36,.46],[-.33,.49],[-.31,.43],[-.05,.46],[-.04,.42],[-.03,.46],[.29,.4],
    [.32,.47],[.35,.47],[.36,.42],[.39,.42],
    [.42,.43],[.49,.41],[.5,0]],true);
  const capitals=new T.InstancedMesh(shapes.block,finish("stone"),supports.length*3);

  const piers=[shaft,shapes.drum,shapes.drum].map((shape,i)=>{
    const posts=new T.InstancedMesh(shape,i===0?finish("stone"):new T.MeshLambertMaterial(),supports.length);
    posts.name="Amon Sûl piers";
    return posts;
  });
  root.userData.syncPosts=(mask:number)=>{
    for(const mesh of [...piers,capitals])mesh.count=0;
    supports.forEach(({x,y,z,width,height,depth},i)=>{
      if(mask&1<<i)return;
      // Short piers end in a fractured drum. Surviving capitals flare in courses.
      for(let j=0;j<(height>4?3:1);j++){
        const size=height>4?1.49+j*.23:1.08;
        const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(.08*sin(i+j),i*PI/6+j*.13,height>4?.091*sin(i+j):.3*sin(i)))
          .scale(new T.Vector3(size,.27,size)).setPosition(x,height+(height>4?j*.235-.54:0),z);
        capitals.setColorAt(capitals.count,new T.Color(ashlar[(i+j)%5]));
        capitals.setMatrixAt(capitals.count++,m);
      }
      const matrix=new T.Matrix4().makeScale(width,height,depth).setPosition(x,y,z);
      for(const posts of piers){
        posts.setColorAt(posts.count,new T.Color(ashlar[i%5]));
        posts.setMatrixAt(posts.count++,matrix);
      }
    });
    for(const mesh of [...piers,capitals]){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.boundingSphere=null;
    }
  };
  root.userData.syncPosts(0);
  let animate:ReturnType<typeof fire>|undefined;
  const select=tiers(root,weathertopLod,level=>{
    if(level===3)return ruinSilhouette();
    const k=new Kit(level);
    k.root.add(piers[level]);
    ruins(k);slopes(k);approach(k);
    if(k.near){k.root.add(capitals);animate=fire(k);}
    return k.finish();
  });
  function tick(_dt:number,t:number,x:number,z:number){
    const distance=hypot(x-root.position.x,z-root.position.z),level=select(distance,t);
    if(level===0)animate?.(t,distance);
  }
  return {root,tick};
}

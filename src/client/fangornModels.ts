import * as T from "three";
import { entLod, fangornLod, forestCover, grove, trailDistance, treeLod, woodland, type Timber } from "../shared/fangorn.ts";
import { island } from "../shared/heightmap.ts";
import { lodChoice, stableRangeLod } from "../shared/lod.ts";
import { softDisc, tiers } from "./ereborMaterials.ts";
import { forestMist, woodMaterial } from "./fangornMaterials.ts";

const {sin,cos,PI,hypot,max,min}=Math;
const bark=0x65594e,moss=0x647044,leaf=0x51623b;
type Ring=[number,number,number,number];

// Sweep irregular cross sections along the grain. Transport the first radial
// vector around bends so the furrows follow each elbow without flipping.
class Wood {
  pos:number[]=[];uv:number[]=[];color:number[]=[];leaf:number[]=[];index:number[]=[];
  point(x:number,y:number,z:number,c:T.Color,u:number,v:number,leaf=false){
    this.pos.push(x,y,z);this.color.push(c.r,c.g,c.b);this.uv.push(u,v);this.leaf.push(+leaf);
  }
  limb(path:Ring[],sides=7,tint=bark,green=0,horizontal=false){
    let axis=new T.Vector3(0,0,1),v=0;
    const points=path.map(([x,y,z])=>new T.Vector3(x,y,z));
    const base=new T.Color(tint),velvet=new T.Color(moss);
    for(const [j,p] of points.entries()){
      const tangent=points[min(j+1,path.length-1)].clone().sub(points[max(j-1,0)]).normalize();
      if(horizontal)tangent.set(1,0,0);
      if(Math.abs(axis.dot(tangent))>.98)axis=Math.abs(tangent.y)<.9?new T.Vector3(0,1,0):new T.Vector3(1,0,0);
      const b=new T.Vector3().crossVectors(tangent,axis).normalize();
      axis.crossVectors(b,tangent);
      if(j)v+=horizontal?(p.x-points[j-1].x)*3.4:p.distanceTo(points[j-1])*.43;
      for(let i=0;i<=sides;i++){
        const k=this.leaf.length,a=i*2*PI/sides+.14*sin(j*.85);
        const dir=axis.clone().multiplyScalar(cos(a)).addScaledVector(b,sin(a));
        const flute=sin(5*a+j*.34)+.52*sin(9*a-j*.5);
        const q=p.clone().addScaledVector(dir,path[j][3]*(1+.093*flute));
        const c=base.clone().lerp(velvet,min(1,max(0,green*(dir.y+.26*flute+.23)))).multiplyScalar(.87+.21*flute);
        this.point(q.x,q.y,q.z,c,i/sides*max(1,Math.round(path[0][3]*4)),v);
        if(i && j)this.index.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1);
      }
    }
  }
  // Tilt each spray across a different plane so the crown has depth from below.
  spray(x:number,y:number,z:number,w:number,h:number,a:number,tilt:number,tint:number){
    const k=this.leaf.length,c=new T.Color(tint);
    for(const u of [-1,1])for(const v of [-1,1]){
      const r=h*v*cos(tilt);
      this.point(x+w*u*cos(a)-r*sin(a),y+h*v*sin(tilt),z+w*u*sin(a)+r*cos(a),
        c.clone().multiplyScalar(1+.23*v),.5+.5*u,.5+.5*v,true);
    }
    this.index.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  clump(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,n=7,foliage=false,green=false){
    if(foliage){
      const phase=x*4+z*3+y;
      for(let j=0;j<3;j++)this.spray(x,y+(j-1)*h*.42,z,w*1.12,d,phase+j*2.1,
        (j-1)*.73+.25*sin(phase),tint);
      return;
    }
    const k=this.leaf.length,c=new T.Color(tint);
    this.point(x,y-h,z,c.clone().multiplyScalar(.45),.5,.5,foliage);
    this.point(x+.16*w,y+h,z,c.clone().lerp(new T.Color(moss),green?.95:0),.5,.5,foliage);
    for(let i=0;i<n;i++){
      const a=i*2*PI/n,r=1+.16*sin(13*a+x*5);
      const u=r*cos(a),v=r*sin(a),j=k+i+2,l=k+2+(i+1)%n;
      this.point(x+w*u,y+.32*h*sin(a*3+x),z+d*v,c.clone().multiplyScalar(.78+.28*cos(5*a+z)),u*w,v*d);
      this.index.push(k,j,l,k+1,l,j);
    }
  }
  strand(x:number,y:number,z:number,w:number,h:number,a:number,tint:number){
    const k=this.leaf.length,c=new T.Color(tint);
    this.point(x-w*cos(a),y,z-w*sin(a),c,0,0,true);
    this.point(x+w*cos(a),y,z+w*sin(a),c,1,0,true);
    this.point(x+.12*sin(a),y-h,z+.11*cos(a),c.multiplyScalar(.6),.5,1,true);
    this.index.push(k,k+1,k+2);
    this.leaf.fill(2,k);
  }
  geometry(){
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [["position",this.pos,3],["color",this.color,3],["uv",this.uv,2],["leaf",this.leaf,1]] as const)
      g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    g.setIndex(this.index);g.computeVertexNormals();
    return g;
  }
}

function ancient(kind:number,near:boolean){
  const w=new Wood(),lean=[4.6,-1,1.8,-2.6,0,2][kind],dead=kind===4;
  const tint=[0x51483a,0x423b32,0x625848,0x463e32,0x696459,0x433b34][kind];
  const bend=(y:number)=>lean*max(0,y-2)/18+(kind===3?1.46:.48)*sin(y*.49)*min(1,y/6);
  const spine:Ring[]=[[-.04,-1.9,0,1.36],[0,.18,0,1.59],[bend(2),2,0,1.14],
    [bend(5),5,.19,1.02],[bend(8),8,-.28,.93],[bend(12),12,.2,.87],
    [bend(16),16,.04,.66],[bend(21),21,0,.48],[bend(25),25,.38,.12]];
  w.limb(spine,near?16:6,tint,.94);
  if(kind===1 || kind===5 || kind===0)w.limb([[bend(5),5,0,.86],[-2.1,7,.9,.8],[-3.9,12,2,.77],[-3.5,17,1,.54],[-5,23,0,.19]],near?11:5,tint,.54);
  if(kind===2){
    w.clump(.05,2.52,1.02,.65,1.79,.17,0x100e0b,10);
    for(const s of [-1,1])w.limb([[s*.92,-.3,1,.51],[s*.73,2,1,.36],[s*.55,3.6,.96,.28],[0,4.6,.8,.21]],near?9:4,tint,.8);
  }
  if(near)for(let i=0;i<7;i++){
    const a=i*.898,b=a+.34;
    w.limb([[1.42*cos(a),-.7,1.42*sin(a),.41],[1.18*cos(a),1,1.18*sin(a),.29],
      [bend(3)+cos(b),3,sin(b),.17],[bend(5)+.85*cos(b),5,.19+.78*sin(b),.04]],6,tint,.96);
    w.clump(bend(i+2)+cos(a)*.94,i+2,sin(a)*.97,.29,.52,.36,tint);
  }
  if(kind%2===1){
    // A second leader rising from the same root plate.
    w.limb([[0,.3,0,.83],[1.9,3,1,.61],[2.8,8,1.6,.47],[3.7,16,1,.16]],near?7:4,tint,.7);
  }
  // Low shoots on the forked trunk, including the overhang at the Entwash.
  if(near && kind===5)for(let i=0;i<4;i++){
    const a=i*1.57+.38,y=2.23+i*.36;
    const x=1.72+.98*cos(a),z=.93+1.02*sin(a);
    w.limb([[1.64,y-.42,.87,.12],[x,y,z,.074],[x+.49*cos(a),y+.37,z+.32*sin(a),.018]],4,tint,.74);
    for(let j=0;j<10;j++){
      const b=j*2.4+a;
      w.spray(x+.48*cos(b),y+.14+.37*sin(3*b),z+.53*sin(b),
        .47+.13*cos(j),.44,.69*sin(b),1.17+.45*sin(j),[leaf,0x394b2a,0x65743d][j%3]);
    }
  }
  const count=near?10:7;
  for(let i=0;i<count;i++){
    const a=i*2.4+kind*.86,y=(dead?13+i*.97:7+i*1.47)+.9*sin(kind+i),x=bend(y);
    const reach=7.2+1.55*sin(a*4),lift=2.2+2*cos(i+kind);
    const at=(f:number,dy:number,r:number,side=0):Ring=>[x+reach*f*cos(a)-side*sin(a),y+dy,reach*f*sin(a)+side*cos(a),r];
    const end=at(1,lift+2,.08);
    const fork=at(.61,lift,.37,-.7);
    w.limb(near?[at(0,0,.66),at(.24,1.33,.51,.46),fork,at(.82,lift+.28,.24,.36),end]:
      [at(0,0,.6),fork,end],near?8:4,tint,.92);
    if(near){
      w.limb([fork,at(.73,lift+1,.21,-2),at(.83,lift+3,.11,-2.74),at(.94,lift+3.44,.025,-3.7)],5,tint,.65);
    }
    if(near || i<2){
      const start=near?at(.24,1.33,.51,.46):at(0,0,.6);
      const strands=near?15:7;
      for(let j=0;j<strands;j++){
        const u=.31+.68*j/strands,drop=.86+3.45*sin(i*3+kind+u*4)**2+.53*sin(j*7);
        w.strand(start[0]+(fork[0]-start[0])*u,start[1]+(fork[1]-start[1])*u,
          start[2]+(fork[2]-start[2])*u,.046+.061*cos(j*4)**2,drop,a+j*2.4,j%3?0xa4af91:0x778561);
      }
    }
    if(dead && i%4!==1)continue;
    w.clump(end[0],end[1],end[2],near?3.9:5,2.45,4.43,i%3?leaf:0x73743e,near?9:7,true);
    if(near)for(let j=0;j<9;j++){
      const b=j*2.4+a;
      w.clump(end[0]+3.65*cos(b),end[1]-.7+1.65*sin(4*b),end[2]+3.7*sin(b),2.27,1.44,2.1,[0x647442,0x485931,0x777144,0x384d34][j%4],6,true);
    }
  }
  if(!dead)w.clump(bend(24),24,0,7,4,7,leaf,near?11:6,true);
  return w.geometry();
}

function timber(root:boolean,near:boolean){
  const w=new Wood();
  if(root){
    w.limb([[0,1.7,0,1.22],[.24,1,.32,.88],[.48,1.21,.02,.68],[.77,.32,-.32,.49],[1,-.52,0,.16]],near?8:4,bark,1.2,true);
    if(near)w.limb([[.26,.94,.58,.42],[.4,1.12,.83,.36],[.68,.52,1.27,.21],[.79,-.46,1.62,.08]],5,bark,1,true);
  }
  else {
    w.limb([[0,.62,0,.95],[.32,.68,.09,1],[.78,.61,-.08,.82],[1,.5,0,.76]],9,bark,1.2,true);
    w.limb([[.36,.75,0,.044],[.4,1.8,.4,.028],[.44,2.1,.7,.012]],5);
    for(const u of [0,1])w.clump(u,.6,0,.012,.73,.72,0x786044,9);
  }
  return w.geometry();
}
function undergrowth(){
  const w=new Wood();
  for(let i=0;i<6;i++){
    const a=i*2.4,h=.61+.22*sin(a*3);
    for(let j=1;j<=6;j++){
      const f=j/6,x=f*.68*cos(a),z=f*.68*sin(a);
      const c=new T.Color(i%2?0x566c2f:0x465728),y=h*sin(f*2);
      for(const side of [-1,1]){
        const k=w.leaf.length,b=a+side*1.15,l=.28-.18*f;
        w.point(x,y,z,c,0,0);w.point(x-.16*cos(a),h*sin((f-.17)*2),z-.16*sin(a),c,1,0);
        w.point(x+l*cos(b),y+.05,z+l*sin(b),c,.5,.3);w.index.push(k,k+1,k+2);
      }
    }
  }
  for(let i=0;i<2;i++){
    const x=.73+.13*sin(i*3),z=.15*i,h=.12+.06*cos(i);
    w.limb([[x,0,z,.026],[x,h,z,.017]],4,0xb4a37c);
    w.clump(x,h,z,.079,.046,.079,0x9a6940,6);
  }
  return w.geometry();
}

function litter(){
  const w=new Wood();
  // Two narrow drifts. Sink the spine into the soil and turn up the torn edges.
  for(let i=0;i<21;i++){
    const a=i*2.4,x=.56*sin(7*a)*cos(i*.71),z=(i%3?.11:-.23)+.16*x+.11*sin(i*4);
    const l=.028+.024*sin(4*a)**2,y=.009+.008*cos(i*3);
    const c=new T.Color([0x51402c,0x695030,0x413427,0x454329,0x58422d][i%5]),k=w.leaf.length;
    const edge=(u:number,v:number,h:number,tone:number)=>{
      w.point(x+l*(u*cos(a)-v*sin(a)),y+l*h,z+l*(u*sin(a)+v*cos(a)),
        c.clone().multiplyScalar(tone),.5+u*.39,.5+v);
    };
    edge(0,0,-.12,.42);
    edge(-1,0,.09,.65);
    edge(-.39,.38,.17,1);
    edge(.42,.32+.11*sin(i),.32,.85);
    edge(1,.17*cos(i),.25+.29*sin(i),.76);
    edge(.21,-.36,.15,.88);
    edge(-.56,-.29,.25+.17*cos(i),.72);
    w.leaf.fill(-1,k); // Dry leaf surface, without the bark texture.
    for(let j=0;j<6;j++)w.index.push(k,k+1+j,k+1+(j+1)%6);
  }
  w.limb([[-.55,.035,0,.016],[-.2,.05,.14,.013],[.24,.03,.15,.006]],3,0x90704f);
  w.limb([[-.2,.05,.14,.012],[.09,.06,.32,.004]],3);
  return w.geometry();
}

function distantTree(level:number){
  const w=new Wood();
  if(level===2){
    w.limb([[0,-2,0,1.56],[0,6,0,1],[1,18,0,.72],[0,24,0,.14]],5);
    for(let j=0;j<3;j++){
      const a=j*2.4,y=10+j*4;
      w.limb([[0,y,0,.56],[4*cos(a),y+2,4*sin(a),.38],[7*cos(a),y+4,7*sin(a),.15]],3);
      w.clump(6*cos(a),y+4,6*sin(a),6,4,6,leaf,5,true);
    }
    w.clump(0,23,0,8,5,8,leaf,5,true);
  }else{
    // Intersecting tapered trunks and a solid crown, also visible from above.
    for(const a of [0,PI/2])w.strand(0,-2,0,1.75,-24,a,0x322d24);
    w.clump(0,19,0,12,9,12,0x304026,4);
  }
  return w.geometry();
}
const matrix=new T.Matrix4(),color=new T.Color();
function place(x:number,y:number,z:number,a:number,w:number,h:number,d:number,rise=0){
  const c=cos(a),s=sin(a);
  return matrix.set(c*w,0,-s*d,x-grove.x, rise,h,0,y-grove.y, s*w,0,c*d,z-grove.z, 0,0,0,1);
}

function detailedGrove(mist:T.Uniform<number>){
  const group=new T.Group(),fine=woodMaterial(mist),coarse=woodMaterial(mist,false);
  const {trees,rocks,logs}=woodland();
  const batches:T.InstancedMesh[]=[];
  function batch(g:T.BufferGeometry,n:number,mat:T.Material=fine){
    const mesh=new T.InstancedMesh(g,mat,n);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count=0;
    group.add(mesh);batches.push(mesh);
    return mesh;
  }
  // The two forked forms share their middle-distance mesh to cap batch count.
  const crowns=[true,false].map(near=>Array.from({length:near?6:5},(_,i)=>batch(ancient(i,near),near?32:128)));
  const distant=[batch(distantTree(2),480,fine),batch(distantTree(3),trees.length,coarse)];
  const roots=[batch(timber(true,true),256),batch(timber(true,false),900)];
  const fallen=batch(timber(false,true),logs.length),ferns=batch(undergrowth(),220);
  // Low sprays on the margins of root fans break up the line of the forest floor.
  const spray=new Wood();
  for(let j=0;j<4;j++){
    const a=j*2.4;
    spray.clump(.56*cos(a),.16+.11*cos(j),.54*sin(a),.73,.33,.56,j%2?0x546233:0x37472a,5,true);
  }
  spray.clump(0,.05,0,.62,.32,.56,0x647342,6,false,true);
  const scrub=batch(spray.geometry(),450),leaves=batch(litter(),100);
  // Follow both offsets of the baked bend. These small shoreline accents
  // share the ground-cover batches and leave the water surface untouched.
  const banks:{x:number;y:number;z:number;r:number;shrub:boolean}[]=[];
  for(const line of island?.water.rivers??[])for(let i=1;i<line.length;i++){
    const p=line[i-1],q=line[i],dx=q.x-p.x,dz=q.z-p.z,len=hypot(dx,dz);
    if(!len || hypot(p.x+581,p.z-1304)>146)continue;
    for(const sign of [-1,1])for(let j=0;j<len;j+=1.35){
      const shrub=j%5<(sign>0?2.6:1.36),r=sign*(p.width*.5+(shrub?5:1.4)+3.6*sin(j*7+p.x));
      const x=p.x+(j*dx-r*dz)/len,z=p.z+(j*dz+r*dx)/len;
      const y=island!.grid.elevation(x,z);
      if(y<p.y-.6 || trailDistance(x,z)<2.6)continue;
      banks.push({x,y,z,r:(shrub?(sign>0?3.1:1.85):1.21)*(.8+.53*cos(z*3)),shrub});
    }
  }
  const rock=new Wood();
  rock.clump(0,.16,0,1,.87,.91,0x55534a,10,false,true);
  rock.clump(.14,.54,.11,.85,.5,.77,0x404833,8,false,true);
  const stones=batch(rock.geometry(),rocks.length+banks.length);
  const previous=new Int8Array(trees.length).fill(-2);
  const bands=[treeLod.near,treeLod.mid,treeLod.far,treeLod.hide];
  const add=(mesh:T.InstancedMesh,low:number,high:number,tint=1)=>{
    if(low>=high)return;
    mesh.setMatrixAt(mesh.count,matrix);
    mesh.setColorAt(mesh.count++,color.setRGB(low,high,tint));
  };
  function wood(p:Timber,mesh:T.InstancedMesh,low:number,high:number){
    place(p.x,p.y,p.z,p.angle,p.length,p.r,p.r,p.rise);
    add(mesh,low,high);
  }
  let lastX=Infinity,lastZ=Infinity;
  function update(x:number,z:number){
    if(hypot(x-lastX,z-lastZ)<.18)return;
    lastX=x;lastZ=z;
    for(const mesh of batches)mesh.count=0;
    for(let i=0;i<trees.length;i++){
      const p=trees[i],dx=p.x-x,dz=p.z-z,d2=dx*dx+dz*dz;
      if(d2>treeLod.far**2){
        const size=min(1.25,p.r);
        place(p.x,p.y,p.z,p.angle,size,p.height/28,size);
        add(distant[1],0,1,.94+.2*cos(p.x));
        previous[i]=3;
        continue;
      }
      const d=Math.sqrt(d2);
      const tier=previous[i]=stableRangeLod(d,bands,previous[i],treeLod.hysteresis);
      const {level,next,mix}=lodChoice(d,treeLod);
      function show(l:number,low:number,high:number){
        const size=l<2?p.r:min(1.25,p.r);
        place(p.x,p.y,p.z,p.angle,size,p.height/28,size);
        add(l<2?crowns[l][l===1 && p.kind===5?1:p.kind]:distant[l-2],low,high,.94+.2*cos(p.x));
        if(l<2)for(const r of p.roots)wood(r,roots[l],low,high);
      }
      show(level,mix,1);
      if(mix>0)show(next,0,mix);
      if(tier<=1 && d<26)for(let j=0;j<13;j++){
        const a=p.angle+2.4*j,u=p.x+(2+j*.49)*cos(a),v=p.z+(2+j*.49)*sin(a);
        if(trailDistance(u,v)<2.6 || (d>21 && j>=5))continue;
        const size=1.07+.52*sin(p.z+j);
        place(u,island?.grid.elevation(u,v)??p.y,v,a,size,size,size);
        add(j<5?ferns:scrub,0,min(1,((j<5?26:21)-d)/5));
      }
    }
    for(const p of banks){
      const fade=min(1,(152-hypot(x-p.x,z-p.z))/24);
      if(fade<=0)continue;
      place(p.x,p.y,p.z,p.x,p.r,p.r*(p.shrub?1.04:.69),p.r);
      add(p.shrub?scrub:stones,0,fade);
    }
    // Anchor scatter to world cells so walking never drags it along.
    for(let i=Math.floor(x/2)-5;i<=Math.floor(x/2)+5;i++)
      for(let j=Math.floor(z/2)-5;j<=Math.floor(z/2)+5;j++){
        const a=57*sin(i*73+j*19),u=i*2+cos(a),v=j*2+sin(a);
        const fade=min(1,(10-hypot(x-u,z-v))/2)*min(1,forestCover(u,v)*4);
        if(fade<=0)continue;
        const y=island?.grid.elevation(u,v)??grove.y;
        place(u,y,v,a,1.38,1,1.38);
        // Shear the scatter patch to the local slope on both axes.
        if(island){
          const {grid}=island;
          const dx=(grid.elevation(u+.5,v)-grid.elevation(u-.5,v));
          const dz=(grid.elevation(u,v+.5)-grid.elevation(u,v-.5));
          matrix.elements[1]=1.38*(cos(a)*dx+sin(a)*dz);
          matrix.elements[9]=1.38*(cos(a)*dz-sin(a)*dx);
        }
        add(leaves,0,fade);
        if(trailDistance(u,v)>1.74){
          const r=.65+.34*sin(a);
          place(u,y-.04,v,a,r,r,r);
          add(a>31?ferns:scrub,0,fade);
        }
      }
    for(const p of logs)wood(p,fallen,0,min(1,(70-hypot(x-p.x,z-p.z))/9));
    for(const p of rocks){
      const d=hypot(x-p.x,z-p.z);
      if(d>=62)continue;
      place(p.x,p.y,p.z,p.x,p.r,p.r,p.r);
      add(stones,0,min(1,(62-d)/8));
    }
    for(const mesh of batches){
      mesh.visible=mesh.count>0;
      if(!mesh.visible)continue;
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;
      mesh.boundingSphere=null;
    }
  }
  return {group,update};
}

// Merge stands into progressively wider crowns beyond the whole forest.
function skyline(level:number){
  const cell=[0,24,48,96][level],stands=new Map<number,{x:number;y:number;z:number;n:number}>();
  for(const {x,y,z,height} of woodland().trees){
    const key=Math.floor(x/cell)*1000+Math.floor(z/cell);
    const s=stands.get(key)??{x:0,y:0,z:0,n:0};
    s.x+=x;s.z+=z;s.n++;s.y=max(s.y,y+height);
    stands.set(key,s);
  }
  const w=new Wood();
  w.clump(0,0,0,1,1,1,0x314027,level===1?7:4);
  const mesh=new T.InstancedMesh(w.geometry(),woodMaterial(new T.Uniform(0),false),stands.size);
  let i=0;
  for(const s of stands.values()){
    const r=cell*.86,h=13+cell*.16;
    mesh.setMatrixAt(i++,place(s.x/s.n,s.y-h,s.z/s.n,s.x,r,h,r));
  }
  return mesh;
}

function forestModel(){
  const root=new T.Group(),mist=new T.Uniform(0);
  root.userData.nightLights=[
    {x:-307-grove.x,y:2.2,z:833-grove.z,nx:0,nz:0,flame:true},
    {x:-333-grove.x,y:2.2,z:786-grove.z,nx:0,nz:0,flame:true},
    {x:-170-grove.x,y:2.2,z:720-grove.z,nx:0,nz:0,flame:true},
  ];
  let local:ReturnType<typeof detailedGrove>|undefined;
  const select=tiers(root,fangornLod,level=>{
    if(level)return skyline(level);
    local=detailedGrove(mist);
    return local.group;
  });
  const shafts=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:softDisc(),transparent:true,depthWrite:false,opacity:.39,color:0xffebb1,side:T.DoubleSide,blending:T.AdditiveBlending
  }),6);
  shafts.material.forceSinglePass=true;
  const openings=[[-307,833],[-333,786],[-170,720],[-545,1250],[-580,970],[-343,903]];
  root.add(shafts);
  function tick(_dt:number,t:number,x:number,z:number){
    const u=x-root.position.x,v=z-root.position.z;
    const level=select(hypot(u,v),t);
    shafts.visible=false;
    if(!root.visible || !local?.group.parent)return;
    x=u+grove.x;z=v+grove.z;
    local.update(x,z);
    mist.value=forestCover(x,z);
    if(level!==0)return;
    shafts.count=0;
    for(const [a,b] of openings){
      const d=hypot(x-a,z-b);
      if(d>36)continue;
      const yaw=Math.atan2(x-a,z-b),height=island?.grid.elevation(a,b)??grove.y;
      for(let j=0;j<2;j++){
        matrix.makeRotationFromEuler(new T.Euler(0,yaw,-.31,"YXZ"))
          .scale(new T.Vector3(j?4.6:12,31,1)).setPosition(a-grove.x+1+j*2,height-grove.y+6,b-grove.z-3);
        shafts.setMatrixAt(shafts.count,matrix);
        shafts.setColorAt(shafts.count++,color.setScalar(min(1,(36-d)/12)));
      }
    }
    shafts.visible=shafts.count>0;shafts.instanceMatrix.needsUpdate=true;shafts.boundingSphere=null;
    if(shafts.instanceColor)shafts.instanceColor.needsUpdate=true;
  }
  return {root,tick};
}

export function treebeardPose(t:number){
  const phase=(t+1.2)%8.7;
  return {rise:.058*sin(t*.81),sway:.021*sin(t*.51+.7),blink:1-.98*max(0,1-Math.abs(phase-.24)/.19)};
}

// Split the larger Ent limbs into uneven growth rings. Bark cords wander
// around the heartwood, swelling and separating where the grain turns.
class Heartwood extends Wood {
  constructor(private detailed:boolean){super();}
  override limb(path:Ring[],sides=7,tint=bark,green=0){
    const radius=path[0][3],phase=this.pos.length*.37;
    if(!this.detailed || radius<.24){
      super.limb(path,sides,tint,green*.29);
      return;
    }
    const rings:Ring[]=[];
    for(const [i,p] of path.entries()){
      if(i){
        const q=path[i-1],r=(q[3]+p[3])*.5;
        rings.push([(p[0]+q[0])*.5+.19*r*sin(phase+i),(p[1]+q[1])*.5,
          (p[2]+q[2])*.5+.17*r*cos(phase+i),r*(.87+.14*sin(i*4+phase))]);
      }
      rings.push(p);
    }
    super.limb(rings,sides,tint,green*.22);
    if(radius<.49)return;
    for(let j=0;j<8;j++){
      const a=j*2.4+phase;
      const cord=rings.map(([x,y,z,r],i):Ring=>{
        const b=a+.88*sin(i*.71+a)+i*.31;
        const swell=.94+.23*sin(a*3+i*1.7);
        return [x+r*cos(b)*swell,y,z+r*sin(b)*swell,r*(.21+.15*cos(i*1.9+a))];
      });
      super.limb(cord,5,[0x78695b,0x544940,0x847968,0x483d36][j%4],.34);
      const [x,y,z,r]=cord[1+j%(cord.length-2)];
      const size=max(r,.12);
      this.clump(x,y,z,size*1.52,size*2.1,size*1.48,j%3?0x695d4f:moss);
      // Split the ridge around a dark knot, rejoining the grain below it.
      const dx=cos(a),dz=sin(a);
      this.clump(x+dx*size,y,z+dz*size,size*.66,size*1.2,size*.61,0x30271f,6);
      super.limb([[x,y+size*1.95,z,size*.28],[x+size*dz,y,z-size*dx,size*.56],
        [x+size*dx,y-size*1.52,z+size*dz,size*.34],[x,y-size*2.72,z,size*.04]],4,0x71604d,.62);
    }
  }
}

function shepherd(level:number){
  const near=level===0,mid=level<2,n=[13,8,5,3][level];
  const group=new T.Group(),chest=new T.Group(),feet=new Heartwood(near),body=new Heartwood(near),eyes=new Wood();
  const mat=woodMaterial(forestMist,mid);
  mat.color.setScalar(1.17);
  const mesh=(wood:Wood)=>new T.Mesh(wood.geometry(),mat);
  if(level===3){
    for(const s of [-1,1]){
      body.limb([[s*1.2,0,0,.9],[s*.7,7,0,.65]],4);
      body.limb([[s*1.22,10,0,.68],[s*2.71,7,.6,.48],[s*2.5,3.6,1.54,.29]],3);
    }
    body.limb([[0,6,0,1],[0,10,0,1.64],[0,13.4,.3,.73]],5);
    group.add(mesh(body));
    return {group,update:(_t:number)=>{}};
  }
  const arms:T.Mesh[]=[];
  group.add(chest);
  chest.name="Treebeard shoulders";
  for(const s of [-1,1]){
    const z=s*.27;
    feet.limb([[s*1.23,-.61,z,.91],[s*1.19,.62,z,.75],[s*1.08,2.2,z-.16,.5],
      [s*.92,3.83,z+.18,.52],[s*.96,4.22,z+.24,.63],[s*.68,6.64,0,.69],[s*.46,7.44,0,.61]],n,bark,.95);
    if(mid)for(let i=0;i<(near?7:4);i++){
      const a=i*2.4,dx=cos(a),dz=sin(a);
      feet.limb([[s*1.1+.34*dx,1.64,z+.34*dz,.32],[s*1.21+.66*dx,.49,z+.61*dz,.27],
        [s*1.21+1.29*dx,.17,z+1.47*dz+.35,.23],[s*1.21+1.55*dx,-.24,z+1.87*dz+.39,.1]],near?7:4,bark,1);
    }
    if(near){
      const h=s>0?4.6:2.72;
      feet.limb([[s,h-.72,z,.33],[s*1.64,h,z+.13,.19],[s*1.83,h+.44,z,.06]],7);
      for(let i=0;i<12;i++){
        const a=i*2.4;
        feet.clump(s*1.38+.23*cos(a),h+.52*sin(a),z+.4,.18,.26,.16,i%2?moss:leaf,5,true);
      }
    }
    const arm=new Heartwood(near),lift=s>0?1.42:0;
    arm.limb([[0,0,0,.64],[s*.75,-.83,.04,.56],[s*1.23,-2.42,.27,.42],
      [s*1.39,-3.04,.52,.5],[s*1.44,-4.31+lift*.4,1.1+lift,.36],
      [s*1.19,-5.68+lift,1.43+lift,.27],[s*1.09,-6.14+lift,1.61+lift,.38]],n,bark,.82);
    if(mid){
      for(let i=0;i<5;i++){
        const x=s*(.58+i*.27),y=-6.04+lift,b=1.51+lift+.1*sin(i);
        arm.limb([[s*1.09,y+.28,b,.14],[x,y-.3,b+.12,.11],[x+s*.15*sin(i*4),y-.87+.24*cos(i),b+.29,.094],
          [x-s*.31,y-1.35+.38*cos(i),b+.49,.035]],near?7:4,0x706154);
        if(near && i%2===0)arm.limb([[x,y-.3,b+.12,.072],[x+.22*s,y-.58,b+.25,.041],
          [x+.36*s,y-.62,b+.38,.009]],4);
      }
      arm.limb([[s*1.37,-3,.52,.27],[s*1.98,-2.6,.63,.18],[s*2.12,-2.11,.88,.055]],6);
      if(near)for(let j=0;j<6;j++){
        const a=j*1.047,dx=.39*cos(a),dz=.39*sin(a);
        arm.limb([[s*.33+dx,-.42,dz,.15],[s*1.25+dz,-2.41,.32-dx,.13],[s*1.39+dx,-3.1,.5+dz,.16],
          [s*1.35+dx,-4.46+lift*.4,1.25+lift+dz,.11],[s*1.15+dx*.74,-5.99+lift,1.69+lift+dz*.75,.075]],6,0x665846,.8);
      }
    }
    // Fold one branch across the trunk, leaving the other hand low.
    if(s>0)for(let i=0;i<arm.pos.length;i+=3){
      const down=-arm.pos[i+1]-3;
      if(down<=0)continue;
      const angle=1.43*min(1,down/.66),dx=arm.pos[i]-1.39;
      arm.pos[i]=1.39+dx*cos(angle)-down*sin(angle);
      arm.pos[i+1]=-3-dx*sin(angle)-down*cos(angle);
      arm.pos[i+2]+=.38*min(1,down);
    }
    const limb=mesh(arm);limb.position.set(1.26*s,9.8+s*.23,0);
    chest.add(limb);arms.push(limb);
    if(near){
      for(let i=0;i<9;i++){
        const u=i/9,x=s*(.62+.63*u);
        body.limb([[x*.7,7,.61,.11],[x+.28*sin(i),8.5,.99-.55*u,.14],[x*1.12+.22*cos(i),9.76,1.37-.61*u,.18],
          [x*.86,10.57,.64,.045]],6,i%3?0x564635:0x686338,.74);
      }
      for(let i=0;i<5;i++){
        const a=i*2.4,h=12.3+.46*sin(a)+.18*s,x=s*(.85+.29*i),z=.63*cos(a);
        body.limb([[s*.36,11.9,.16,.21],[s*.78,12.12,z*.5,.16],[x,h,z,.096],
          [x+s*.24,h+.46,z-.26,.041],[x+s*.18,h+.74,z-.31,.008]],6);
        body.limb([[x,h,z,.063],[x+s*.47,h+.13,z+.13,.042],[x+s*.72,h+.41,z+.17,.012]],4);
        if(i%2===0)for(let j=0;j<6;j++)
          body.clump(x+s*.29+.35*cos(j*4),h+.53+.25*sin(j*4),z+.34*sin(j),.39,.17,.3,j%2?leaf:moss,5,true);
      }
      body.limb([[s*.24,12.2,.91,.26],[s*.72,12.45,.59,.17],[s*1.05,12.36,.56,.085],[s*1.31,12.61,.46,.018]],7,0x675540,.65);
      for(let i=0;i<7;i++)body.clump(s*(1.16+.24*cos(i*4)),12.65+.16*sin(i*4),.42+.14*cos(i),.24,.13,.23,leaf,6,true);
    }
    // Torn shoulder spurs and uneven crown.
    body.limb([[s*.55,9.2,0,.58],[s*1.52,10.1,-.25,.42],[s*1.73,11.5-s*.57,-.21,.22],
      [s*2.22,11.91-s*.58,-.37,.078]],n,bark,.8);
    body.limb([[s*.38,11.66,0,.37],[s*.67,12.79,-.14,.28],[s*1.09,13.2+s*.42,.05,.13],
      [s*1.19,13.76+s*.37,.08,.04]],n,bark,.8);
    if(mid){
      body.limb([[s*1.5,10.18,-.22,.29],[s*2.2,10.54,0,.18],[s*2.88,10.4,.15,.08],[s*3.16,10.82,.11,.024]],6);
      for(let i=0;i<(near?12:4);i++){
        const a=i*2.4;
        body.clump(s*2.76+.52*cos(a),10.72+.22*sin(3*a),.48*sin(a),.48,.22,.44,i%2?leaf:moss,5,true);
      }
    }
  }
  body.limb([[0,6.42,0,.7],[0,7.45,-.1,1.14],[-.12,8.5,-.21,1.27],[0,9.76,0,1.55],
    [-.12,10.51,.13,1.07],[0,11.32,.36,.96],[.02,12.25,.27,.87],[-.21,13,.06,.38]],n+3,bark,.54);
  const faceStart=body.pos.length;
  body.limb([[0,12,1.1,.29],[-.11,11.49,1.58,.23],[.07,11.04,1.94,.24],
    [-.08,10.79,2.18,.29],[.025,10.52,2.14,.14]],n,0x806b51);
  if(mid){
    body.clump(0,10.21,2.08,.59,.172,.24,0x100c08,10);
    body.limb([[-.54,10.18,2.02,.059],[0,10.36,2.19,.067],[.54,10.18,2.02,.058]],6,0x624d38);
    body.limb([[-.58,10.16,2.02,.055],[0,9.99,2.16,.112],[.58,10.16,2.02,.052]],7,0x806b50);
    body.clump(.17,10.79,2.09,.2,.2,.24,0x796147);
    for(const s of [-1,1]){
      body.limb([[s*.84,11.43,1,.29],[s*.62,10.86,1.46,.34],[s*.35,10.37,1.74,.24],[0,10,1.72,.22]],n);
      body.clump(s*.48,11.44,1.35,.433,.32,.22,0x120f09,10);
      eyes.clump(s*.48,0,0,.195,.15,.14,0xab8957,12);
      eyes.clump(s*.48,.002,.106,.105,.12,.056,0x130f08,10);
      eyes.clump(s*.48-.045,.05,.15,.039,.039,.029,0xffedbd);
      body.limb([[0,11.76,1.49,.24],[s*.4,11.79,1.7,.267],[s*.85,11.73,1.52,.28],[s*1.16,12.08,.73,.087]],n,0x79664e,.3);
      body.limb([[s*.19,11.4,1.54,.054],[s*.46,11.25,1.62,.093],[s*.81,11.39,1.41,.087],[s*1.01,11.51,.96,.04]],n);
      for(let j=0;j<3;j++){
        body.limb([[s*.09,11.85+j*.095,1.69,.068],[s*.48,11.97+j*.095,1.82-j*.14,.096],
          [s*.94,11.91+j*.1,1.5,.076],[s*1.16,12.2,.68,.021]],6);
        body.limb([[s*.25,11.16-j*.11,1.58,.06],[s*.64,11.14-j*.13,1.65,.095],[s*.97,11.42-j*.12,.89,.04]],6);
      }
    }
  }
  const faceEnd=body.pos.length;
  if(mid){
    // Moss tussocks trail off the cheeks in broken, forked tufts.
    for(let i=0;i<(near?26:12);i++){
      const a=i*2.4,f=sin(a),side=f<0?-1:1,x=.92*f,z=1.85-.46*f*f+.22*cos(i*4);
      const end=7.32+.91*Math.abs(f)+.82*sin(i*7);
      const lock:Ring[]=[[x*.78,10.07+.82*f*f,z-.42,.18],[x+.18*side,9.44+.65*f*f,z,.17],
        [x+.27*cos(a),9.16,z+.19,.16],[x*.83+.24*sin(i),9.16+(end-9.16)*.52,z+.34,.13],
        [x*.91+.28*cos(i),end+.14,z+.15,.087],[x*.71+.26*sin(i*3),end,z+.28,.018]];
      body.limb(lock,near?5:3,[0x474632,0x393927,0x565538,0x40362b][i%4],.61);
      if(near)for(let j=1;j<5;j++){
        const [u,v,b,r]=lock[j],tone=[0x535633,0x414827,0x616139,0x343922][(i+j)%4];
        body.clump(u,v,b+r,r*1.47,r*1.83,r*1.43,tone,5);
        body.clump(u,v,b+r*2,r*2.17,r*2.4,r*2,tone,5,true);
        for(let k=0;k<3;k++)body.strand(u+.13*sin(k+a),v,b+r*2.3,.062,
          .13+.55*cos(i+j+k)**2,a+k,i%4?0x555733:0x757755);
      }
    }
  }
  // Tilt the whole face about the mouth so the nose stays clear of the lips.
  const incline=new T.Matrix4().makeTranslation(0,10.29,2.05)
    .multiply(new T.Matrix4().makeRotationX(.46)).multiply(new T.Matrix4().makeTranslation(0,-10.29,-2.05));
  const crown=new T.Matrix4().makeTranslation(0,10.5,.4)
    .multiply(new T.Matrix4().makeRotationX(.36)).multiply(new T.Matrix4().makeTranslation(0,-10.5,-.4));
  for(let i=0;i<body.pos.length;i+=3){
    const p=new T.Vector3().fromArray(body.pos,i);
    if(i>=faceStart && i<faceEnd)p.applyMatrix4(incline).toArray(body.pos,i);
    else if(p.y>10.5)p.lerp(p.clone().applyMatrix4(crown),min(1,(p.y-10.5)*2)).toArray(body.pos,i);
  }
  const gaze=mesh(eyes);
  gaze.name="Treebeard eyes";gaze.position.set(0,11.44,1.56).applyMatrix4(incline);gaze.rotation.x=.46;
  if(mid)chest.add(gaze);
  group.add(mesh(feet));chest.add(mesh(body));
  return {group,update(t:number){
    const p=treebeardPose(t);
    chest.position.y=p.rise;chest.rotation.y=p.sway;
    arms[0].rotation.x=p.sway*1.8;arms[1].rotation.z=-p.sway;
    gaze.scale.y=p.blink;
  }};
}

export function fangornModel(id:string){
  if(id!=="fangorn-treebeard")return forestModel();
  const root=new T.Group(),models:ReturnType<typeof shepherd>[]=[];
  const select=tiers(root,entLod,l=>(models[l]=shepherd(l)).group);
  function tick(_dt:number,t:number,x:number,z:number){
    select(hypot(x-root.position.x,z-root.position.z),t);
    if(root.visible)for(const model of models)if(model?.group.parent)model.update(t);
  }
  return {root,tick};
}

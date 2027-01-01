import * as T from "three";
import { cave, cirithFlights, cirithPosts, cirithUngolLod, cirithUngolSite, flightPoint, pass, saddleWidth, stairs,
  tower, tunnelSection, watcherZ, watchers, type Flight } from "../shared/cirithUngol.ts";
import { tiers } from "./ereborMaterials.ts";
import { stone, webs } from "./cirithUngolMaterials.ts";

const {sin,cos,abs,PI,hypot,min,max}=Math;
const sides=[-1,1],V=T.Vector3,up=new V(0,1,0);
const box=new T.BoxGeometry(),chip=new T.IcosahedronGeometry(.5),plane=new T.PlaneGeometry();
// Paired flares at the ends of a long bone.
const longBone=new T.LatheGeometry([[-.5,.54],[-.3,.29],[.32,.27],[.5,.54]]
  .map(([z,r])=>new T.Vector2(r,z)),3).rotateX(PI/2);
const gravel=new T.OctahedronGeometry(.5);
const basalt=0x414951,shadow=0x24272b,ash=0x555453,bone=0xa89e86,iron=0x513829;
const color=(c:number,f=1)=>new T.Color(c).multiplyScalar(f);
type Tint=number|T.Color;
type Instance={matrix:T.Matrix4,tint:T.Color};
type Site=NonNullable<ReturnType<typeof cirithUngolSite>>;

// Author in the same world metres as collision. Rebase once per batch.
// Irregular pieces share one indexed mesh, repeated pieces one draw per shape.
class Batch{
  group=new T.Group();
  pos:number[]=[];uv:number[]=[];rgb:number[]=[];index:number[]=[];
  instances=new Map<T.BufferGeometry,Instance[]>();
  origin:T.Vector3;
  constructor(public site:Site,public level:number){
    this.origin=new V(site.x,site.y,site.z);
  }
  vertex(p:T.Vector3,c:Tint,u:number,v:number){
    const tint=typeof c==="number"?color(c):c;
    this.pos.push(p.x-this.origin.x,p.y-this.origin.y,p.z-this.origin.z);
    this.rgb.push(tint.r,tint.g,tint.b);this.uv.push(u,v);
    return this.pos.length/3-1;
  }
  quad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,tint:Tint){
    const w=a.distanceTo(b)/4,h=b.distanceTo(c)/4;
    const i=this.vertex(a,tint,0,0);
    this.vertex(b,tint,w,0);this.vertex(c,tint,w,h);this.vertex(d,tint,0,h);
    this.index.push(i,i+1,i+2,i,i+2,i+3);
  }
  instance(g:T.BufferGeometry,p:T.Vector3,w:number,h:number,d:number,c:Tint,yaw=0,tilt=0){
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(0,yaw,tilt,"YXZ"))
      .scale(new V(w,h,d)).setPosition(p.clone().sub(this.origin));
    const list=this.instances.get(g)??[];
    list.push({matrix,tint:typeof c==="number"?color(c):c});this.instances.set(g,list);
  }
  // Tapered rods, claws and spires with a separate normal at each end.
  rod(a:T.Vector3,b:T.Vector3,r:number,s:number,c:Tint,n=6){
    const dir=b.clone().sub(a).normalize();
    const u=new V().crossVectors(dir,abs(dir.y)>.95?new V(0,0,1):up).normalize(),v=new V().crossVectors(dir,u);
    const h=a.distanceTo(b),k=this.pos.length/3;
    for(let i=0;i<=n;i++){
      const t=i/n*2*PI,q=u.clone().multiplyScalar(cos(t)).addScaledVector(v,sin(t));
      this.vertex(a.clone().addScaledVector(q,r),c,t*r/4,0);
      this.vertex(b.clone().addScaledVector(q,s),c,t*s/4,h/4);
      const j=k+i*2;
      if(i)this.index.push(j-2,j,j+1,j-2,j+1,j-1);
    }
  }
  oval(p:T.Vector3,w:number,h:number,d:number,c:number,n=10){
    const k=this.pos.length/3,m=Math.ceil(n*.65);
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const a=i*2*PI/n,b=j*PI/m,t=1+(.037*sin(a*4+b*6)+(w>3?.052*cos(a*3-b*4)+.022*sin(9*a+b*13):0))*sin(b);
      const q=new V(w*cos(a)*sin(b)*t,h*cos(b),d*sin(a)*sin(b)*t);
      const l=this.vertex(q.add(p),color(c,.84+.17*sin(a*3+b*4)+.16*cos(b)),i/n*w*2,j/m*h*1.6);
      if(i && j){
        if(j>1)this.index.push(l-n-2,l-n-1,l);
        if(j<m)this.index.push(l-n-2,l,l-1);
      }
    }
  }
  finish(material?:T.Material){
    const inside=this.site.id===cave;
    if(this.pos.length){
      const g=new T.BufferGeometry();
      for(const [key,data,n] of [["position",this.pos,3],["uv",this.uv,2],["color",this.rgb,3]] as const)
        g.setAttribute(key,new T.Float32BufferAttribute(data,n));
      g.setIndex(this.index);g.computeVertexNormals();
      this.group.add(new T.Mesh(g,material??stone(this.site.id===tower?"stone":"granite",inside)));
    }
    for(const [g,list] of this.instances){
      const m=g===plane?webs():stone(g===box?"stone":"granite",inside,g===tread);
      const mesh=new T.InstancedMesh(g,m,list.length);
      list.forEach(({matrix,tint},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint);});
      this.group.add(mesh);
    }
    return this.group;
  }
}

// Trim two corners off the nosing and chip the lip. A deeper back
// overlaps the uphill stone, so small variations never open a crack.
function wornTread(){
  // The front edge faces local -Z. Share its chipped profile with
  // the riser, but split the normals and darken the recess below it.
  const pos:number[]=[],uv:number[]=[],rgb:number[]=[],idx:number[]=[];
  for(const [x,z] of [[-.5,-.38],[-.29,-.5],[.32,-.46],[.5,-.33]]){
    const k=pos.length/3;
    for(const [y,d,c] of [[.5,.5,.76],[.5,z,1],[.5,z,.69],[-.5,z,.26]]){
      pos.push(x,y,d);uv.push(x*.87,y*.16+d*.18);rgb.push(c,c,c);
    }
    if(k)for(const i of [k,k+2])idx.push(i-4,i-3,i,i-3,i+1,i);
  }
  for(const i of [0,12])idx.push(i,i+1,i+3);
  const g=new T.BufferGeometry();
  for(const [name,data,n] of [["position",pos,3],["uv",uv,2],["color",rgb,3]] as const)
    g.setAttribute(name,new T.Float32BufferAttribute(data,n));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}
const tread=wornTread();
const along=(f:Flight,s:number,side=0,h=0)=>{
  const p=flightPoint(f,s,side);
  return new V(p.x,p.y+h,p.z);
};
// A jointed outcrop has a buried foot, a broken shoulder and a broad
// slanted cap. Adjacent masses overlap, with independent fracture planes.
function cliffs(k:Batch,f:Flight,side:number){
  const east=f.id===pass,winding=!east && f.i>=8;
  const spacing=k.level>=2?8:winding?3.7:4.15;
  const count=Math.ceil(f.length/spacing),step=f.length/count;
  if(k.level===3){
    if(east && (side<0 || f.i))return;
    const a=along(f,0,side*4,-4),b=along(f,f.length,side*4,-4);
    k.quad(a,b,b.clone().addScaledVector(up,15),a.clone().addScaledVector(up,15),basalt);
    return;
  }
  for(let i=0;i<count;i++){
    const s=(i+.5)*step,seed=f.a.x*3+side*527+i*37.4;
    const distance=min(s,f.length-s);
    const base=along(f,s);
    // The south bank recedes before the overlook. Leave the entire fan
    // from the saddle to the south curtain wall open on the north.
    if(east && (side<0?base.x>3785:abs(base.x-3801)<24))continue;
    if(winding && distance<6)continue;
    const depth=winding?min(6,distance*.64-1):7+2*sin(seed);
    const relief=sin(seed*.3)+cos(base.x*.23+side);
    const crest=winding?3.4+1.62*relief:(east?14:15)+3*relief;
    const height=east && f.i?crest*min(1,max(.08,(base.x-3826)/14)):crest;
    const edge=f.width/2+.24+.57*(1+sin(seed*2));
    const n=k.level===2?5:7,rows=k.level===2?1:winding?3:5;
    let prev:T.Vector3[]=[];
    for(let j=0;j<=rows;j++){
      const t=rows===5?[0,.34,.54,.58,.81,1][j]:j/rows,ring:T.Vector3[]=[];
      for(let l=0;l<n;l++){
        const a=(l+.23*sin(seed+l))*2*PI/n;
        const u=cos(a)*step*(.95+.19*sin(seed+l*32+j))+.72*t*sin(seed);
        const talus=winding?0:(1-t)**2*(9+4*sin(seed*.82));
        const setback=rows===5 && j>=3?1.65:0;
        const d=edge+setback+(depth+talus)*(.5+.49*sin(a))*(1-.23*t)+t*(.68+.65*cos(seed))+.81*sin(seed+j*3+l);
        const h=-7+(height+7)*t+(winding?.48:1)*(2.18*sin(seed+l*.73+j*.65)+u*.45*cos(seed));
        ring.push(along(f,s+u,side*max(f.width/2+.11,winding?min(d,(distance-abs(u))*.72):d),h));
      }
      if(j)for(let l=0;l<n;l++){
        const m=(l+1)%n;
        const c=color(0x484e51,.71+.25*t+.24*sin(seed+l*7)+.2*cos(seed+j*4));
        if(east)c.lerp(color(0x704536),.13*t*t);
        // Split the face on a fault. Project in metres to keep the
        // fracture pattern continuous where the ledge folds back.
        const points=[prev[l],prev[m],ring[m],ring[l]];
        for(const tri of [[0,1,2],[0,2,3]]){
          const tint=tri[1]===1?c:c.clone().multiplyScalar(.81+.27*cos(seed+l));
          const normal=new T.Triangle(...tri.map(i=>points[i])).getNormal(new V());
          for(const index of tri){
            const p=points[index];
            k.index.push(k.vertex(p,tint,(abs(normal.x)>abs(normal.z)?p.z:p.x)/6,
              (abs(normal.y)>.82?(abs(normal.x)>abs(normal.z)?p.x:p.z):p.y+.21*p.x)/6));
          }
        }
      }
      prev=ring;
    }
    for(let j=1;j<n-1;j++){
      const ids=[prev[0],prev[j],prev[j+1]].map(p=>k.vertex(p,0x62615e,p.x/4,p.z/4));
      k.index.push(...ids);
    }
    if(k.level)continue;
    // Smaller shelves and angular scree break up the foot of the wall.
    const yaw=Math.atan2(f.dx,f.dz);
    for(let j=0;j<2;j++){
      const r=.13+.68*sin(seed+j*3.7)**4;
      k.instance(gravel,along(f,s+(j-1)*.87,side*(f.width/2+r*.5),-.06),r*1.4,r,r*1.85,ash,seed+j);
    }
    if(!winding && i%2===0 && (!east || base.x>3830 || base.x<3785)){
      const shelf=5.3+2.4*cos(seed);
      k.instance(chip,along(f,s,side*(edge+depth+.93),-1.8),shelf*1.7,shelf*2.8,step*2.24,
        color(basalt,.91+.21*sin(seed)),yaw,.28*cos(seed));
    }
    const size=1.6+1.2*cos(seed*5);
    k.instance(chip,along(f,s,side*(edge+size*.42),size*.36),size*1.4,size*2.3,step*1.36,basalt,yaw,.19*sin(seed));
  }
}
function path(k:Batch){
  for(const f of cirithFlights.filter(f=>f.id===k.site.id)){
    const yaw=Math.atan2(f.dx,f.dz),w=f.width;
    if(k.level<3){
      const start=f.pad,end=start+f.run;
      for(const [a,b] of [[0,start],[start,end],[end,f.length]]){
        if(b<=a)continue;
        const h=a===start && f.count?-.17:0;
        const l=along(f,a,-w/2,h),r=along(f,a,w/2,h),u=along(f,b,-w/2,h),v=along(f,b,w/2,h);
        if(f.id===pass && !f.i){
          // Broken, dusty floor of the cleft before the gate stairs.
          const n=Math.ceil((b-a)/1.25);
          for(let j=0;j<=n;j++){
            const s=a+(b-a)*j/n;
            for(let col=-2;col<=2;col++){
              const t=s*3.4+col*26;
              const p=along(f,s,col>0?col*saddleWidth(s,f.length)/2:col*w/4,.042*sin(t)*abs(col));
              const m=k.vertex(p,color(ash,.74+.19*cos(t)+.14*sin(t*6)),col*.5,s/4);
              if(j && col>-2)k.index.push(m-6,m-1,m,m-6,m,m-5);
            }
          }
        }else k.quad(l,r,v,u,ash);
        // Flare the retaining bed into the cut, including the exposed
        // downhill edge of each switchback.
        for(const sign of sides){
          const foot=(s:number)=>along(f,s,sign*(w/2+1.35),-5);
          k.quad(along(f,a,sign*w/2,h),along(f,b,sign*w/2,h),foot(b),foot(a),basalt);
        }
      }
      if(f.id===stairs && f.i>=8 && f.count){
        // A stone foundation below each turning platform and
        // continuous kerbs that stop before the adjoining flight.
        const pad=2.23;
        for(const side of sides){
          for(const axis of [true,false]){
            const corner=(u:number,y:number)=>along(f,(axis?u:side)*pad,(axis?side:u)*pad).setY(f.a.y+y);
            k.quad(corner(-1,-.91),corner(1,-.91),corner(1,-6),corner(-1,-6),basalt);
          }
          const count=Math.ceil(f.run/2.4);
          for(let i=0;i<count;i++){
            const a=start+i*f.run/count,b=start+(i+1)*f.run/count;
            const lip=(s:number,d:number,h:number)=>along(f,s,side*(w/2+d),h);
            const h=.32+.086*sin(i*52+f.i);
            for(const s of [a,b]){
              if(s===a && i>0)continue;
              const low=(i===count-1 && s===b) || s===start?-.24:h;
              const high=s===b && i<count-1?.32+.086*sin((i+1)*52+f.i):h;
              k.quad(lip(s,-.04,low),lip(s,.44,low),lip(s,.44,high),lip(s,-.04,high),basalt);
            }
            k.quad(lip(a,-.04,-.24),lip(b,-.04,-.24),lip(b,-.04,h),lip(a,-.04,h),shadow);
            k.quad(lip(a,-.04,h),lip(b,-.04,h),lip(b,.44,h),lip(a,.44,h),color(ash,.88+.19*sin(i)));
            k.quad(lip(a,.44,h),lip(b,.44,h),lip(b,1.3,-6),lip(a,1.3,-6),basalt);
          }
        }
      }
      if(k.level<2){
        if(f.count)k.instance(box,along(f,0,0,-.47),f.i<8 && f.id===stairs?3.25:4.46,.92,f.i<8 && f.id===stairs?2.64:4.46,basalt,yaw);
        for(let i=0;i<f.count;i++){
          const a=i*71.31+f.a.x,depth=f.run/f.count;
          const p=along(f,start+(i+.5)*depth,.034*sin(a),f.rise/f.count*.5-.214);
          k.instance(k.level?box:tread,p,w+.21*cos(7*a),.43,depth*1.35,color(0x575b5b,.91+.23*sin(a)),yaw,.018*sin(a));
        }
      }
    }
    if(f.id===pass ? f.i>1 : !f.count)continue;
    if(f.id===stairs && f.i>=8)cliffs(k,f,-Math.sign(f.dz));
    else for(const s of sides)cliffs(k,f,s);
  }
}

// Feather the packed path into debris banks. Pin the edges to the
// springing line and keep relief on the central strip below a shoe sole.
function floorLift(x:number,offset:number,radius:number){
  const bank=min(1,max(0,abs(offset)-1.5),max(0,radius-abs(offset)));
  return .023*sin(x*3+offset*2)*min(1,radius-abs(offset))+
    bank*(.19+.15*sin(x*1.4+offset)+.13*cos(x*4-offset*1.7));
}

// A closed loop, including the uneven chord underfoot. Share the springing
// line with the portal face to hide the terrain cut behind the lip.
function tunnel(k:Batch){
  const n=[20,12,8,6][k.level],step=[.8,2,6,240][k.level];
  const count=240/step;
  let previous=0;
  for(let i=0;i<=count;i++){
    const x=3520+i*step,t=tunnelSection(x);
    const ring:T.Vector3[]=[],start=k.pos.length/3;
    for(let j=0;j<=n;j++){
      const a=j*PI/n,b=x*.97+j*13.1,rough=(sin(b)+.64*cos(j*26+x*2.7)+.4*sin(j*7-x*4))*sin(a);
      const h=t.height*sin(a)**.56+.74*rough;
      const z=t.z+(cos(a)>0?t.south:t.north)*cos(a)+.48*rough;
      const p=new V(x,t.y+h,z);
      ring.push(p);
      const c=color(0x384045,max(.08,.54+.36*cos(b)+.24*sin(b*5)+.25*cos(x*.2)));
      if(x>3740)c.lerp(color(0x9b5135),.56*(x-3740)/20);
      const l=k.vertex(p,c,x/4,a*t.height/6);
      if(i && j && k.level<3)k.index.push(previous+j-1,l-1,l,previous+j-1,l,previous+j);
    }
    previous=start;
    if(i && k.level<3){
      const a=tunnelSection(x-step);
      // Continuous metre UVs and a cooler worn strip through the dark banks.
      const floor=k.pos.length/3;
      for(const q of [a,t]){
        const bank=(r:number,u:number)=>1.5+u*(r-1.5);
        const offsets=k.level?[-q.north,-1.5,1.5,q.south]:
          [-q.north,-bank(q.north,.58),-bank(q.north,.21),-1.5,0,1.5,bank(q.south,.21),bank(q.south,.58),q.south];
        for(const offset of offsets){
          const shade=abs(offset)>1.5?.44+.17*cos(q.x*6+offset):.74+.16*sin(q.x*.74+offset);
          k.vertex(new V(q.x,q.y+floorLift(q.x,offset,offset<0?q.north:q.south),q.z+offset),color(0x575958,shade).lerp(color(0x614b36),.54*sin(q.x*.52+offset)**4),q.x/2,(q.z+offset)/2);
        }
      }
      const stride=k.level?4:9;
      for(let j=floor;j<floor+stride-1;j++)k.index.push(j,j+1,j+stride,j+1,j+1+stride,j+stride);
    }
    if(!i || i===count){
      const outer=ring.map((p,j)=>new V(x+(i?1:-1)*sin(j*32)*.6,t.y+(p.y-t.y)*2.76,t.z+4*(p.z-t.z)));
      for(let j=1;j<=n;j++){
        // Bury the portal rim in the ridge behind the opening.
        const back=(p:T.Vector3)=>new V(x+(i?-9:9),t.y+(p.y-t.y)*.45,p.z);
        if(k.level<3)k.quad(outer[j-1],outer[j],back(outer[j]),back(outer[j-1]),basalt);
        k.quad(ring[j-1],ring[j],outer[j],outer[j-1],color(basalt,.74+.34*sin(j*2)));
        if(k.level<2){
          const p=ring[j].clone().lerp(outer[j],.19);
          k.instance(chip,p,5,3.7,3.3,basalt,j,.35*sin(j));
          const rock=ring[j].clone().lerp(outer[j],.65);
          k.instance(chip,rock,6,6.6,5,color(basalt,.94+.37*sin(j)),j,.21*cos(j));
        }
      }
    }
  }
  if(k.level>=2)return;
  for(let i=0;i<(k.level?65:168);i++){
    const x=3522+236*(i+.4)/(k.level?65:168),t=tunnelSection(x),s=i%2?-1:1;
    const z=t.z+s*(s>0?t.south:t.north),r=.53+.34*sin(i*42);
    if(t.height>11){
      const size=2.6+1.65*sin(i*7);
      k.instance(chip,new V(x,t.y+size*.31,z-s*.6),size*2,size*2.4,size*1.45,basalt,i,.27*sin(i));
    }
    k.instance(chip,new V(x,t.y+r*.16,z-s*.37),r*2,r,r*1.3,basalt,i);
    if(!k.level){
      const u=t.z+s*(2.15+.44*cos(i)**2+max(0,min(t.north,t.south)-4)*(.15+.52*sin(i)**2)),p=new V(x,t.y+.044+floorLift(x,u-t.z,s<0?t.north:t.south),u);
      const pebble=.14+.32*sin(i*52)**2;
      if(t.height>11){
        for(let j=0;j<4;j++){
          const a=i*73+j*5.2,r=.14+.47*cos(a)**6;
          const offset=s*(2.6+9*sin(a)**2);
          k.instance(j%2?gravel:chip,new V(x,t.y-.045+floorLift(x,offset,s<0?t.north:t.south),t.z+offset),
            2.5*r,r*1.36,1.8*r,color(j%2?0x534942:basalt,.84+.32*sin(a)),a,.23*cos(a));
        }
      }
      k.instance(gravel,p.clone().add(new V(.21,-.081,s*.42)),pebble*1.6,pebble,pebble*2,ash,i);
      if(t.height>11){
        for(let j=0;j<4;j++){
          const q=p.clone().add(new V(.39*sin(j*4+i),0,s*.25*j));
          k.instance(longBone,q,.087,.091,.62+.17*cos(j),bone,i+1.23*j);
        }
      }
      k.instance(longBone,p,.084,.096,.54+.2*sin(i*3),bone,i);
      if(i%5===0 || t.height>11 && i%2===0){
        const skull=p.clone().add(new V(.33,.1,0));
        k.oval(skull,.14,.16,.135,bone,7);
        for(const sign of sides)k.oval(skull.clone().add(new V(.056*sign,.02,-s*.118)),.037,.048,.029,0x201c19,4);
        for(let j=0;j<5;j++){
          const a=new V(x-.15-j*.073,p.y-.03,u+.13);
          const b=a.clone().add(new V(0,.14,-.12));
          k.rod(a,b,.018,.016,bone,3);k.rod(b,b.clone().add(new V(0,-.032,-.11)),.016,.008,bone,3);
        }
      }
      if(i%11===2 || t.height>11 && i%6===1){
        k.oval(p,.21,.18,.21,iron,7);
        k.instance(box,p.clone().add(new V(.49,.01,0)),.096,.047,1.28,iron,.21);
        k.instance(box,p.clone().add(new V(.58,.02,.42)),.38,.06,.06,iron,.21);
      }
    }
    if(i%5===0 || x>3690 || t.height>11){
      const h=t.height*(.57+.11*sin(i)),w=t.height>11?6+1.5*sin(i):min(5,(x-3510)/39);
      const anchor=new V(x,t.y+h,z-s*(t.height>11?2.15:.73));
      k.instance(plane,anchor,w,t.height*(.68+.16*cos(i)),1,color(0xa5abad,.48+.29*sin(i)),.53*sin(i*6.7),.36*sin(i));
      if(!k.level){
        const end=new V(x-1.5,t.y+t.height*.91,t.z-.9*s);
        const r=(.012+(x-3520)/7400)*(.77+.4*cos(i*7));
        let last=anchor;
        for(let j=1;j<=5;j++){
          const u=j/5,sag=4*u*(1-u)*(1.13+.64*sin(i));
          const next=anchor.clone().lerp(end,u).addScaledVector(up,-sag);
          k.rod(last,next,r,r,0x8a9295,3);
          if(j===3 && (x>3710 || t.height>11 && i%3===0)){
            const drop=t.height*(.26+.12*cos(i));
            k.instance(plane,next.clone().addScaledVector(up,-drop*.47),w*.7,drop,1,0x777f83,1.35+.52*cos(i),.34*sin(i));
          }
          last=next;
        }
        if(i%19===0 || t.height>11 && i%4===1){
          const cocoon=anchor.clone().add(new V(0,-.8,-s*.26));
          k.oval(cocoon,.39,1.18,.41,0xada58f);
          k.rod(cocoon,end,.051,.018,bone);
          for(let j=-2;j<=2;j++){
            const p=cocoon.clone().addScaledVector(up,j*.29);
            k.rod(p,p.clone().addScaledVector(up,.065),.43-.019*j*j,.41-.018*j*j,0xc5bcad,8);
          }
          k.instance(plane,cocoon,1.13,2.63,1,0x888379,i);
        }
      }
    }
  }
  for(let j=0;j<8;j++)k.instance(plane,new V(3759-sin(j),723,3507.3+.78*j),1.54,4.5+sin(j),1,0x9aa2a4,PI/2+.32*sin(j),.2*cos(j));
}

export function shelobPose(t:number){
  return {breath:1+.028*sin(t*1.24),sway:.068*sin(t*.68),shift:.027*sin(t*.87+.6)};
}
function spider(k:Batch){
  const part=()=>new Batch(k.site,k.level),body=part(),belly=part(),eyes=part(),legs=[part(),part()];
  const n=k.level?9:20,hide=0x39302e;
  const at=(x:number,y:number,z:number)=>new V(3620+x,685+y,3441+z);
  belly.oval(at(0,4.72,-3),4.07,3.97,4.28,hide,n+6);
  body.oval(at(0,3.26,1.16),2.21,1.87,2.7,0x342f2c,n);
  body.oval(at(0,2.86,3.11),1.62,1.32,1.51,hide,n);
  for(const s of sides){
    for(let i=0;i<4;i++){
      // Overlapping lateral scutes on the smaller cephalothorax.
      body.oval(at(s*1.37,3.77,2.65-i*.91),.88,1.04,.72,0x313034,k.level?5:8);
    }
    for(let i=0;i<4;i++){
      const x=.18+i*.265;
      const p=at(s*x,3.29+.29*sin(i*2.4),4.53-.33*x*x);
      eyes.oval(p,.17-i*.017,.18-i*.017,.15,0x151319,8);
      eyes.oval(p.add(new V(.034,.059,.121)),.041,.041,.035,0xadc4d3,4);
    }
    // Scabbed ridges around the eye clusters and hooked palps.
    for(let i=0;i<6;i++){
      const u=.22+.17*i;
      body.oval(at(s*u,3.62+.12*sin(i*3),4.32-.32*u*u),.23,.19,.18,0x503634,6);
    }
    body.rod(at(s*1.12,2.66,3.88),at(s*1.48,2.19,4.62),.22,.14,0x382d29);
    body.rod(at(s*1.48,2.19,4.62),at(s*1.26,1.85,4.84),.147,0,0x211c19);
    body.oval(at(s*.64,2.27,4.13),.57,.82,.61,0x49352f,n);
    const claw=at(.61*s,1.44,4.95);
    body.rod(at(.64*s,2.34,4.4),claw,.45,.28,0x19191c,9);
    body.rod(claw,at(.21*s,.87,4.41),.29,.012,0x352823,8);
    for(let i=0;i<4;i++){
      const leg=legs[(i+(s>0?1:0))%2];
      const z=3.4-2.15*i;
      const joints=[at(1.5*s,2.84,z*.54),at(3*s,3.33,z),at(s*(6+sin(i)*1.65),6.57+.72*cos(i),z*1.46),
        at(s*(8.8+sin(i)),5.4+.82*cos(i),z*1.74),at(s*(10.3+sin(i)),1.34,z*1.95),
        at(s*(10.67+sin(i)),.02,z*2.04)];
      const radii=[.79,.63,.51,.39,.21,.027];
      for(let j=1;j<joints.length;j++){
        const a=joints[j-1],b=joints[j],r=radii[j-1],q=radii[j];
        const bend=a.clone().lerp(b,.56).add(new V(.09*s,.11,.08*cos(i)));
        if(k.level)leg.rod(a,b,r,q,0x38322e,5);
        else{
          const collar=a.clone().lerp(bend,.24);
          leg.rod(a,collar,r*.63,r*1.13,0x29272a,8);
          leg.rod(collar,bend,r*1.13,(r+q)*.49,0x393536,8);
          leg.rod(bend,b,(r+q)*.49,q*.71,0x302b29,8);
          leg.rod(collar,collar.clone().lerp(bend,.12),r*1.17,r*1.09,0x514945,8);
        }
        if(j<5)leg.oval(b,q*.91,q*.93,q*.91,0x241f20,k.level?5:6);
        if(!k.level)for(let l=0;l<52;l++){
          const t=l/52,p=t<.56?a.clone().lerp(bend,t/.56):bend.clone().lerp(b,(t-.56)/.44),h=l*74+i;
          const axis=b.clone().sub(a).normalize();
          const dir=new V(sin(h),cos(h*4),sin(h*3));
          dir.addScaledVector(axis,-axis.dot(dir)).normalize();
          p.addScaledVector(dir,(r+(q-r)*t)*(.78+.16*sin(t*PI)));
          const tip=p.clone().addScaledVector(dir,.39+.23*sin(h)).addScaledVector(axis,.31);
          const edge=axis.clone().cross(dir).multiplyScalar(.088);
          const hair=leg.vertex(p,0x211c19,0,0);
          leg.vertex(p.add(edge),0x211c19,1,0);
          leg.vertex(tip,0x817974,.5,1);
          leg.index.push(hair,hair+1,hair+2);
        }
      }
    }
  }
  const pivot=(batch:Batch,p:T.Vector3,gloss=false)=>{
    const g=new T.Group(),m=stone("leather",true);
    if(gloss){m.roughness=.1;m.bumpMap=m.roughnessMap=null;}
    g.position.copy(p.sub(k.origin));
    const child=batch.finish(m);child.position.copy(g.position).negate();g.add(child);k.group.add(g);
    return g;
  };
  const abdomen=pivot(belly,at(0,4,-2)),head=pivot(body,at(0,3,0)),gaze=pivot(eyes,at(0,3,0),true);
  const pairs=legs.map(l=>pivot(l,at(0,0,0)));
  abdomen.name="Shelob abdomen";
  return (t:number)=>{
    const p=shelobPose(t);
    abdomen.scale.set(1,p.breath,p.breath);
    gaze.position.x=head.position.x=abdomen.position.x=-20+p.sway;
    pairs[0].scale.y=1+p.shift;pairs[1].scale.y=1-p.shift;
  };
}

function watcher(k:Batch,x:number,s:number){
  const at=(u:number,h:number,v:number)=>new V(x+s*u,758+h,watcherZ[s<0?0:1]+v);
  k.instance(box,at(0,-2.51,0),2.24,7.38,2.1,0x31353a);
  k.instance(box,at(0,2.2,-.46),1.84,3.6,1.02,0x292c30);
  k.instance(box,at(0,1.05,0),2.48,.36,2.46,0x41454a);
  for(const a of [0,PI,-PI/2]){
    const p=(r:number,h:number,u=0)=>at(sin(a)*r+cos(a)*u,h,cos(a)*r-sin(a)*u);
    const bird=0x353940;
    k.rod(p(.32,1),p(.41,4.26),.8,.64,bird,8);
    k.rod(p(.41,4.1),p(1.05,5.22),.63,.43,bird);
    k.oval(p(1.05,5.22),.55,.53,.61,bird);
    k.rod(p(1.24,5.22),p(1.88,5.06),.39,.21,0x484c50);
    k.rod(p(1.88,5.06),p(1.68,4.52),.215,0,0x43474c);
    for(const sign of sides){
      k.oval(p(1.3,5.31,sign*.45),.165,.153,.156,0x090809,5);
      k.rod(p(.88,5.58,sign*.33),p(1.54,5.42,sign*.36),.19,.105,bird);
      if(k.level)continue;
      for(let i=0;i<6;i++){
        const h=4.16-i*.23;
        k.rod(p(1.14,h-.22),p(.68,h,sign*.74),.107,.13,0x45484b,4);
        k.rod(p(.61,3.2,sign*.57),p(.55+i*.09,1,sign*(.71-i*.064)),.24,.104,bird,4);
      }
      k.rod(p(.55,3.91,sign*.54),p(.87,1.5,sign*.58),.34,.26,bird);
      for(let j=0;j<3;j++){
        const u=sign*(.33+j*.22),knuckle=p(1.37,1.32,u);
        k.rod(p(.84,1.48,sign*.57),knuckle,.195,.154,0x484b50,5);
        k.rod(knuckle,p(1.26,.65,u),.16,.011,0x56595e,5);
      }
    }
  }
}
function keep(k:Batch){
  const at=(r:number,y:number,a:number)=>new V(3850+r*cos(a),765+y,3490+r*sin(a));
  const detail=k.level<2,lights=new Batch(k.site,k.level);
  // Align the courses, corbels and corner piers to the same octagon.
  // A continuous upper shaft carries the crown above the two terraces.
  const n=8,angle=PI/4;
  for(const [h,top,r] of [[-26,22,16],[22,45,11.8],[45,79,7.85]]){
    if(k.level===3){
      k.rod(at(0,h,0),at(0,top,0),r,r*.94,basalt,n);
      continue;
    }
    for(let j=0;j<n;j++){
      const a=j*angle,b=a+angle/2;
      const face=color(0x393d40,.92+.12*sin(j*8+top));
      const edge=(y:number)=>r*(.94+.06*(top-y)/(top-h));
      const p=(u:number,y:number,inset=0)=>at(edge(y)*cos(angle/2)-inset,y,b)
        .add(new V(-sin(b)*u*edge(y)*sin(angle/2),0,cos(b)*u*edge(y)*sin(angle/2)));
      const panel=(l:number,right:number,low:number,high:number,c:Tint,inset=0)=>
        k.quad(p(l,low,inset),p(right,low,inset),p(right,high,inset),p(l,high,inset),c);
      const high=top-3.4,low=high-(top===79?6:4);
      if(detail){
        const w=1.95/r;
        panel(-1,1,h,low,face);panel(-1,1,high,top,face);
        for(const sign of sides){
          panel(sign,sign*w,low,high,face);
          k.quad(p(sign*w,low),p(sign*w,high),p(sign*w*.55,high,.62),p(sign*w*.55,low,.62),ash);
        }
        for(const y of [low,high])k.quad(p(-w,y),p(w,y),p(w*.55,y,.62),p(-w*.55,y,.62),basalt);
        panel(-w*.55,w*.55,low,high,0x191b1d,.62);
        if((j+top)%3===0 || top===79)
          lights.instance(box,p(0,(low+high)/2,.54),.12,high-low-.25,.62,top===79?0xffac52:0xec7432,-b);
        const bays=top===79?2:3;
        for(let i=0;i<bays;i++)
          k.instance(box,p((2*i+1)/bays-1,top+.68,-.19),1.12,1.6,r*.42/bays,basalt,-b);
      }else panel(-1,1,h,top,face);
      const cap=(t:number,y:number)=>at(edge(y)+t,y,a);
      const next=(t:number,y:number)=>at(edge(y)+t,y,a+angle);
      k.quad(cap(0,top-2),next(0,top-2),next(.84,top-1),cap(.84,top-1),shadow);
      k.quad(cap(.84,top-1),next(.84,top-1),next(.84,top),cap(.84,top),ash);
      for(const v of [cap(.84,top),next(.84,top),at(0,top,0)])
        k.index.push(k.vertex(v,basalt,v.x/4,v.z/4));
      // Battered rectangular buttress with a flat sloping coping.
      const rib=(u:number,y:number,d:number)=>cap(d,y).add(new V(-sin(a)*u,0,cos(a)*u));
      const w=r*.083;
      for(const [y,z,d,e] of [[h,top-3,1.6,.86],[top-3,top-1,.86,.04]]){
        k.quad(rib(-w,y,d),rib(w,y,d),rib(w,z,e),rib(-w,z,e),0x505256);
        for(const u of [-w,w])k.quad(rib(u,y,-.68),rib(u,y,d),rib(u,z,e),rib(u,z,-.68),basalt);
      }
    }
  }
  // Two pairs of bevelled stone blades, open to the sky.
  for(let j=0;j<4;j++){
    const a=j*PI/2;
    const ring=(y:number,r:number,w:number,d:number)=>sides.flatMap(sign=>
      sides.map(t=>at(r+sign*d,y,a).add(new V(-sin(a)*t*sign*w,0,cos(a)*t*sign*w))));
    const base=ring(69,7.1,1.25,.76),knee=ring(81,7.85,1.84,1.66);
    const tip=ring(92,9.35,.07,.07);
    for(let i=0;i<4;i++){
      const m=(i+1)%4;
      k.quad(base[i],base[m],knee[m],knee[i],basalt);
      k.quad(knee[i],knee[m],tip[m],tip[i],0x53575b);
    }
  }
  if(k.level===3)return;
  function wall(x:number,z:number,length:number,yaw=0,rise=0){
    const p=(u:number,h:number)=>new V(x+u*cos(yaw),h+rise,z-u*sin(yaw));
    k.instance(box,p(0,752),length,30,2.1,basalt,yaw);
    k.instance(box,p(0,766.37),length,1.48,3,ash,yaw);
    if(detail)for(let i=1;i<length;i+=2.65){
      k.instance(box,p(i-length/2,767.45),1.57,1.34,2.8,ash,yaw);
      if(i+3<length)k.instance(box,p(i-length/2,765.18),.92,1.37,2.77,basalt,yaw);
      if(i+4<length && sin(i*4)>.3)k.instance(box,p(i-length/2,754.5),1.37,20,3.46,ash,yaw);
    }
  }
  wall(3853,3468,43,0,7);wall(3848.85,3512,33.7);wall(3872.15,3512,3.7);
  for(const x of [3832,3874]){
    wall(x,3485,34,PI/2,7);
    wall(x,3504.5,5,PI/2,3.5);
    wall(x,3509.5,5,PI/2);
  }
  const gateStart=k.pos.length;
  // Wedge stones share radial joints. The arch projects farther out
  // on the eastern jamb so its face turns toward the pass.
  const arch=(a:number,r:number,front:boolean)=>{
    const u=r*cos(a);
    return new V(3868+u,763.2+r*sin(a),front?3514.85+.48*u:3510.88);
  };
  for(let i=0;i<17;i++){
    const a=i*PI/17,b=(i+1)*PI/17,r=i===8?3.84:3.48;
    const c=color(0x807c72,.86+.16*sin(i*23));
    for(const front of [true,false]){
      k.quad(arch(a,2.3,front),arch(b,2.3,front),arch(b,r,front),arch(a,r,front),c);
    }
    for(const radius of [2.3,r])k.quad(arch(a,radius,true),arch(b,radius,true),
      arch(b,radius,false),arch(a,radius,false),radius===r?ash:0x494744);
    for(const angle of [a,b])k.quad(arch(angle,2.3,true),arch(angle,r,true),
      arch(angle,r,false),arch(angle,2.3,false),c);
  }
  for(const s of sides){
    const z=3514.85+s*1.38;
    for(let j=0;j<6;j++)k.instance(box,new V(3868+s*2.91,758.42+j*.87,(3511+z)/2),
      1.22,.87,z-3511,color(0x716d63,.93+.15*cos(j*5)));
    if(detail){
      const torch=new V(3868+s*2.1,761.5,z-.25);
      k.rod(torch.clone().add(new V(s*.36,-.83,0)),torch,.085,.19,iron);
      lights.instance(box,torch.addScaledVector(up,.29),.19,.64,.19,0xffae52);
    }
  }
  k.instance(box,new V(3868,766.5,3512),5,1.98,2.2,ash);
  if(detail){
    const statueStart=k.pos.length;
    watchers.forEach((x,i)=>watcher(k,x,sides[i]));
    // Bake the two torch pools into the carved faces. Keep this
    // local to the arch and figures, even during an LOD crossfade.
    for(let i=gateStart;i<k.pos.length;i+=3){
      const x=k.pos[i]+k.origin.x-3868,y=k.pos[i+1]+k.origin.y-761.79;
      const z=k.pos[i+2]+k.origin.z-3514.6-Math.sign(x)*1.38;
      const light=1/(1+.36*((abs(x)-2.1)**2+y*y+z*z));
      if(i>=statueStart){
        const edge=abs(abs(x)-3.6);
        const rim=1.06+.65*min(1,edge*edge)+.43*max(0,sin(y*5)+.36*cos(x*8));
        k.rgb[i]*=rim+light*.7;k.rgb[i+1]*=rim*1.12+light*.41;k.rgb[i+2]*=rim*1.24;
        continue;
      }
      k.rgb[i]*=1+3.2*light;
      k.rgb[i+1]*=1+1.35*light;
      k.rgb[i+2]*=1+.43*light;
    }
    const group=lights.finish();
    for(const child of group.children)if(child instanceof T.Mesh)child.material=new T.MeshBasicMaterial();
    k.group.add(group);
  }
}
export function cirithUngolModel(id:string){
  const root=new T.Group();
  const animated:{group:T.Group,update:(t:number)=>void}[]=[];
  const piers:T.InstancedMesh[]=[];
  let broken=0;
  function sync(mask:number){
    broken=mask;
    for(const mesh of piers){
      mesh.count=0;
      cirithPosts.forEach((p,i)=>{
        if(!(mask&1<<i))mesh.setMatrixAt(mesh.count++,new T.Matrix4().makeScale(p.width,p.height,p.depth).setPosition(p.x,p.y,p.z));
      });
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  root.userData.syncPosts=sync;
  const select=tiers(root,cirithUngolLod,level=>{
    // placeMesh attaches the durable object ID before the first tick.
    const site=cirithUngolSite(id,root.userData.objectId)!;
    const k=new Batch(site,level);
    if(site.id===tower){
      keep(k);
      if(level<2){
        const mesh=new T.InstancedMesh(box,stone("stone",false,false),cirithPosts.length);
        mesh.material.color.set(basalt);mesh.name="Cirith Ungol piers";
        piers.push(mesh);sync(broken);k.group.add(mesh);
      }
    }else if(site.id===cave){
      tunnel(k);
      if(level<2)animated.push({group:k.group,update:spider(k)});
    }else path(k);
    const levelGroup=k.finish();
    const lights:{x:number;y:number;z:number;nx:number;nz:number;flame:boolean}[]=[];
    if(site.id===tower){
      for(const s of sides)lights.push({x:3868+s*2.1-site.x,y:761.8-site.y,z:3514.6-site.z,nx:0,nz:-1,flame:true});
    }
    if(site.id===cave){
      lights.push({x:3620-site.x,y:687.2-site.y,z:3441-site.z,nx:0,nz:0,flame:true});
    }
    if(lights.length)levelGroup.userData.nightLights=lights;
    return levelGroup;
  });
  return {root,tick(_dt:number,t:number,x:number,z:number){
    select(hypot(x-root.position.x,z-root.position.z),t);
    if(root.visible)for(const a of animated)if(a.group.parent)a.update(t);
  }};
}

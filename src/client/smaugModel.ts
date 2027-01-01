import * as T from "three";
import { sides, smaugAnchor, smaugLod, smaugPose } from "../shared/erebor.ts";
import { silhouette, softDisc, surface, tiers } from "./ereborMaterials.ts";

const {sin,cos,PI,abs}=Math;
const crimson=0x7a3020,oxblood=0x5a211a,horn=0x442923,ochre=0xc9954e;
type Point=[number,number,number];
type Pose=ReturnType<typeof smaugPose>;

function dragon(level:number){
  const near=level===0,detail=level<2;
  const vertices:number[]=[],colors:number[]=[],uv:number[]=[],indices:number[]=[],weights:number[]=[];
  const faces:number[]=[],regions:number[]=[],bones:T.Bone[]=[];
  function joint(name:string,x:number,y:number,z:number,parent=-1){
    const bone=new T.Bone();
    bone.name=name;bone.position.set(x,y,z);
    if(parent>=0)bones[parent].add(bone);
    return bones.push(bone)-1;
  }
  const core=joint("Thorax",0,0,0);
  function vertex(p:Point,c:number,u:number,v:number,b:number,b2=b,f=0,region=0){
    regions.push(region===1?1:0,region===2?1:0,region===3?1:0);
    vertices.push(...p);colors.push(...new T.Color(c).toArray());uv.push(u,v);
    indices.push(b,b2,0,0);weights.push(1-f,f,0,0);
    return vertices.length/3-1;
  }
  function quad(a:number,b:number,c:number,d:number){
    faces.push(a,b,c,a,c,d);
  }
  // Tapered cross sections perpendicular to the segment, with optional skin blending.
  function limb(a:Point,b:Point,r:number,end:number,c:number,bone:number,tip=bone,mat=0){
    const axis=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
    const right=new T.Vector3(abs(axis.y)>.95?1:0,abs(axis.y)>.95?0:1,0).cross(axis).normalize();
    const up=axis.clone().cross(right),n=near?6:detail?4:3;
    const first=vertices.length/3;
    for(let i=0;i<=n;i++){
      const angle=i*2*PI/n,offset=right.clone().multiplyScalar(cos(angle)).addScaledVector(up,sin(angle));
      const j=vertex(new T.Vector3(...a).addScaledVector(offset,r).toArray(),c,i/n,0,bone,bone,0,mat);
      vertex(new T.Vector3(...b).addScaledVector(offset,end).toArray(),c,i/n,.6,tip,tip,0,mat);
      if(i)quad(j-2,j,j+1,j-1);
    }
    // Fill the exposed ends at bent joints with a low, rounded cap.
    if(end>.14){
      const center=vertex(new T.Vector3(...b).addScaledVector(axis,end*.54).toArray(),c,.5,.65,tip,tip,0,mat);
      for(let i=0;i<n;i++)faces.push(first+2*i+1,first+2*i+3,center);
    }
  }
  const neck=[joint("Neck",0,0,-4,core)];
  for(let i=1;i<=3;i++)neck.push(joint(i===3?"Skull":"Cervical",0,0,-4,neck[i-1]));
  const head=neck[3],jaw=joint("Jaw",0,0,-1,head);
  const tail=[joint("Pelvis",0,0,6,core)];
  for(let i=1;i<=7;i++)tail.push(joint("Tail",0,0,4.5,tail[i-1]));
  // z, height of spine axis, transverse radius, vertical radius
  const profile=[
    [-23,.52,.04,.04],[-22.72,.55,.64,.38],[-22.1,.65,.86,.53],[-21,.59,.97,.47],
    [-19.6,.72,1.22,.65],[-18.5,.94,1.55,1.04],
    [-17,.9,1.9,1.47],[-15,.55,1.5,1.39],[-12,-.24,1.22,1.32],[-9,-.7,1.55,1.8],
    [-6,-.15,2.32,2.6],[-3,.1,3.65,3.5],[1,.2,3.85,3.6],[5,0,3.17,2.97],
    [8,-.14,2.62,2.54],[11,.12,2.05,1.87],[16,.5,1.42,1.36],[23,.7,1,.91],
    [28,.37,.72,.66],[33,.02,.47,.43],[38,-.18,.23,.24],[43,.26,.012,.012]
  ];
  const segments=near?20:detail?12:8;
  let previousRing=-1;
  for(let row=0;row<profile.length-1;row++){
    const a=profile[row],b=profile[row+1],steps=near?2:1;
    for(let j=0;j<steps || row===profile.length-2 && j===steps;j++){
      const [z,y,w,h]=a.map((v,i)=>v+(b[i]-v)*j/steps);
      const chain=z<0?neck:tail,d=Math.max(0,Math.min(chain.length-1,z<0?(-z-2)/4:(z-4)/4.5));
      const index=Math.floor(d),bone=z> -2 && z<4?core:chain[index],tip=chain[index+1]??bone;
      const ring=vertices.length/3;
      for(let i=0;i<=segments;i++){
        const angle=2*PI*i/segments,v=cos(angle),u=sin(angle);
        const belly=v<-.35 && z> -17 && z<17;
        const color=belly?(v<-.7?ochre:0xa96a32):v>.55?oxblood:0x8e3b22;
        const r=1+(near?.025*sin(7*angle+z*3):0);
        // Flatten the palate and flare the cheekbones above the mouth.
        const muzzle=z< -18.5;
        const height=muzzle && v<0?Math.max(.12,y+h*v*1.55):y+h*v*r;
        const p=vertex([u*w*r,height,z],color,i/segments*3,z*.15,bone,tip,d-index,belly && z<1?1:0);
        if(i && previousRing>=0)quad(previousRing+i-1,p-1,p,previousRing+i);
      }
      previousRing=ring;
      if(detail && (near || row%2===0) && z> -17 && z<39){
        const size=(.32+h*.35)*Math.min(1,(43-z)/22);
        limb([0,y+h*.86,z],[0,y+h+size,z+size*1.3],.29*size,.01,horn,bone);
      }
    }
  }
  // A separate hinged mandible with a broad hinge and narrow chin.
  let last=-1;
  for(const [z,y,w,h] of [[-17,.14,1.37,.8],[-19,-.08,1.16,.45],[-21.7,-.14,.77,.32],[-22.48,-.14,.6,.28],[-22.73,-.07,.03,.04]]){
    const ring=vertices.length/3;
    for(let i=0;i<=segments;i++){
      const a=2*PI*i/segments;
      const p=vertex([w*sin(a),y+h*cos(a),z],cos(a)>.55?0x632624:0xbc7647,i/segments,z*.15,jaw);
      if(last>=0 && i)quad(last+i,p,p-1,last+i-1);
    }
    last=ring;
  }
  const wings:{s:number;arm:number;wrist:number;fingers:number[]}[]=[];
  for(const s of sides){
    const crown:Point=[s*2.03,2.65,-15.6],bend:Point=[s*2.41,2.86,-13.8];
    limb([s,1.65,-17.65],crown,.64,.4,horn,head);
    limb(crown,bend,.41,.23,horn,head);
    limb(bend,[s*2.55,3.51,-12.55],.24,.008,0x815236,head);
    limb([s*1.3,.83,-18],[s*2.73,1.31,-14],.64,.02,crimson,head);
    if(detail){
      limb([1.05*s,1.16,-19.76],[1.72*s,1.84,-17.6],.21,.43,oxblood,head);
      limb([1.68*s,1.77,-17.8],[2.24*s,2.15,-16],.4,.01,horn,head);
      const iris:Point=[s*1.49,1.17,-18.86];
      limb([s*1.22,1.01,-19.34],iris,.018,.195,0xffaa24,head,head,3);
      limb(iris,[s*1.58,1.38,-18.34],.195,.012,0xffaa24,head,head,3);
      limb([s*1.67,.99,-18.86],[s*1.67,1.35,-18.86],.051,.032,0x180d06,head);
      limb([s*.58,.91,-22.36],[s*.77,1.04,-21.97],.115,.065,0x261515,head);
      for(let i=0;i<(near?9:5);i++){
        const z=-22.37+i*(near?.41:.78)+.065*sin(17*i+s),x=s*(.55+.151*(z+22.37));
        const fang=i===1 || i===4;
        limb([x,.21,z],[x*.91,fang?-.28:-.045-.12*cos(i*2+s)**2,z+.12],
          fang?.126:.082,.006,0xc8ad7d,head);
        if(i%2===0)limb([x*.91,-.09,z+.19],[x*.85,.19+.09*sin(i),z+.27],.085,.005,0xc5a77a,jaw);
      }
      for(let j=0;j<3;j++)limb([s*1.46,.25+j*.46,-17.6],[s*(2.56+.24*j),-.38+j*.77,-15+j*.44],.34,.01,horn,head);
    }
    // Fold the shins aft of the knees, with the hocks below the inner wing.
    const knee:Point=[s*3.15,-4.25,5.23+s*.4],hock:Point=[s*2.82,-5.07,10.5+s*.4];
    limb([s*1.78,-.45,7.1],knee,2.05,1.32,crimson,tail[0]);
    limb(knee,hock,1.35,.62,oxblood,tail[0]);
    limb(hock,[s*2.86,-6.3,11.52],.69,.54,crimson,tail[0]);
    for(let j=-1;j<=1;j++){
      const toe:Point=[s*2.86+j*.68,-6.54,13.25-.36*abs(j)];
      limb([s*2.86,-6.18,11.37],toe,.33,.22,crimson,tail[0]);
      limb(toe,[toe[0],-7.08,toe[2]+.44],.24,.008,0x926b47,tail[0]);
    }
    const arm=joint("Wing shoulder",s*2,0,-3,core),wrist=joint("Carpus",s*11,2,-5,arm);
    const palm:Point=[13*s,2,-8],elbow:Point=[7*s,.4,-.8];
    limb([s*2,0,-3],elbow,2.3,1.3,crimson,arm);
    limb(elbow,palm,1.4,.78,oxblood,arm);
    limb(palm,[14*s,3,-10],.52,.01,horn,wrist);
    const tips:Point[]=[[27.5*s,.2,-3],[24*s,-.7,5],[20*s,-.8,10],[14*s,-1,14],[8*s,-1,15],[1.4*s,0,11],elbow];
    const fingers=tips.map((p,i)=>{
      if(i>=5)return i===5?tail[0]:arm;
      const finger=joint("Wing digit",0,0,0,wrist);
      limb(palm,p,.51-i*.047,.068,oxblood,wrist,finger);
      if(detail)limb(p,[p[0]+s*.52,p[1]-.34,p[2]+.55],.16,.008,horn,finger);
      return finger;
    });
    wings.push({arm,wrist,fingers:fingers.slice(0,5),s});
    const n=near?6:detail?4:2;
    for(let i=0;i<tips.length-1;i++)for(let j=0;j<=n;j++)for(let l=0;l<=n;l++){
      const t=j/n,f=l/n;
      const p=palm.map((v,a)=>v+t*((1-f)*tips[i][a]+f*tips[i+1][a]-v)) as Point;
      p[1]+=.72*sin(f*PI)*sin(t*PI);
      p[2]-=sin(f*PI)*t*t*(1.45+.19*sin(f*29));
      const index=vertex(p,i%2?0x7c3a2a:0x914b30,(i+f)*.5,t*2,wrist,fingers[i],t,2);
      // Barycentric weights keep the membrane attached to both moving digits.
      indices[index*4+2]=fingers[i+1];
      weights[index*4+1]=t*(1-f);
      weights[index*4+2]=t*f;
      if(l && j)quad(index-n-2,index-n-1,index,index-1);
    }
    // Inner web from elbow to flank.
    const a=vertex(elbow,oxblood,0,0,arm);
    vertex([s*2,0,-3],oxblood,1,0,core);
    vertex([s*2,0,6],crimson,1,1,core);
    vertex(tips[5],crimson,0,1,tail[0]);
    quad(a,a+1,a+2,a+3);
  }
  if(detail)limb([-2.42,-2.08,-3],[-1.7,-3.12,-1],.64,.53,0xba7253,core);
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setAttribute("skinIndex",new T.Uint16BufferAttribute(indices,4));
  geo.setAttribute("skinWeight",new T.Float32BufferAttribute(weights,4));
  geo.setAttribute("region",new T.Float32BufferAttribute(regions,3));
  geo.setIndex(faces);geo.computeVertexNormals();
  // One skin submission. The region channels mask throat, membrane and iris.
  const skin=surface("scale"),heat={value:0};
  skin.vertexColors=true;
  const leather=surface("leather").map;
  skin.onBeforeCompile=shader=>{
    shader.uniforms.heat=heat;
    shader.uniforms.leather={value:leather};
    shader.vertexShader="attribute vec3 region; varying vec3 vRegion;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\n vRegion=region;");
    shader.fragmentShader="uniform float heat; uniform sampler2D leather; varying vec3 vRegion;\n"+shader.fragmentShader
      .replace("#include <map_fragment>",`
        diffuseColor *= mix(texture2D(map,vMapUv),texture2D(leather,vMapUv),vRegion.y);
      `).replace("#include <emissivemap_fragment>",`
        float spread = smoothstep(-.12,.12,heat+vEmissiveMapUv.y/2.7);
        vec3 fireColor = mix(vec3(1.,.25,.01),vec3(1.,.66,.14),heat);
        totalEmissiveRadiance = fireColor * (4.*heat*spread*vRegion.x*texture2D(emissiveMap,vEmissiveMapUv).r)
          + vec3(2.6,.72,.045)*vRegion.z;
        #if NUM_DIR_LIGHTS > 0
          float transmission = max(0.,-dot(normal,directionalLights[0].direction));
          totalEmissiveRadiance += vec3(.24,.043,.009)*transmission*diffuseColor.r*vRegion.y;
        #endif
      `);
  };
  const mesh=new T.SkinnedMesh(geo,skin);
  mesh.add(bones[0]);mesh.bind(new T.Skeleton(bones));
  mesh.boundingSphere=new T.Sphere(new T.Vector3(),50);
  const fire=breath(near?100:detail?55:24);
  bones[head].add(fire.mesh);
  return {mesh,update(t:number,p:Pose){
    const wave=(delay:number)=>p.amplitude*sin(p.wingPhase-delay);
    for(const {s,arm,wrist,fingers} of wings){
      bones[arm].rotation.z=s*(.07+.48*wave(0));
      bones[wrist].rotation.z=s*(-.16+.43*wave(.81));
      fingers.forEach((b,i)=>{bones[b].rotation.z=s*.24*wave(1.35+i*.09);});
    }
    neck.forEach((b,i)=>{
      bones[b].rotation.x=.028*wave(.4*i)-p.glow*.042;
      bones[b].rotation.y=.094*cos(i*1.55+t*.48);
    });
    tail.forEach((b,i)=>{
      bones[b].rotation.y=.145*sin(t*.81-i*1.04);
      bones[b].rotation.x=.055*wave(.4+i*.42)+.095*cos(t*.81-i*1.04);
    });
    bones[jaw].rotation.x=-.057-.42*p.glow;
    heat.value=p.glow;
    fire.update(t,p.jet);
  }};
}

function breath(count:number){
  const mat=new T.MeshBasicMaterial({map:softDisc(),transparent:true,depthWrite:false,side:T.DoubleSide});
  mat.forceSinglePass=true;
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,count);
  mesh.frustumCulled=false;
  const m=new T.Matrix4(),color=new T.Color();
  return {mesh,update(t:number,jet:number){
    mesh.visible=jet>0;
    if(!mesh.visible)return;
    for(let i=0;i<count;i++){
      const f=(i*.618+t*.96)%1,r=(1.7+f*6)*jet,ember=i%6===1;
      const size=ember?.35:r*2;
      m.makeRotationY(i*1.3).scale(new T.Vector3(size,size,1))
        .setPosition(sin(i*73)*f*r,-.7-f*jet*11+cos(i*5)*f*r,-6-f*jet*42);
      mesh.setMatrixAt(i,m);
      mesh.setColorAt(i,color.setHex(ember?0xffb536:f<.26?0xfff0a8:f<.5?0xffb536:f<.83?0xf05a16:0x453631));
    }
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;
  }};
}

export function smaugModel(){
  const root=new T.Group(),flight=new T.Group(),models:ReturnType<typeof dragon>[]=[];
  root.add(flight);
  const select=tiers(flight,smaugLod,level=>{
    if(level===3)return silhouette(smaugAnchor.id);
    const model=models[level]=dragon(level);
    return model.mesh;
  });
  function tick(_dt:number,t:number,x:number,z:number){
    const p=smaugPose(t);
    flight.position.set(p.x-smaugAnchor.x,p.y-smaugAnchor.y,p.z-smaugAnchor.z);
    flight.rotation.set(0,p.heading,p.bank,"YXZ");
    const distance=Math.hypot(x-root.position.x-flight.position.x,z-root.position.z-flight.position.z);
    select(distance,t);
    if(flight.visible)for(const model of models)if(model?.mesh.parent)model.update(t,p);
  }
  return {root,tick};
}


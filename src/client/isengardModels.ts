import { night, mouths, hearths } from "./isengardLighting.ts";
import * as T from "three";
import { stableRangeLod } from "../shared/lod.ts";
import { isengardChimneys, isengardForges, isengardGate, isengardMachinery, isengardPits,
  isengardHeight, isengardPlain, isengardWorld, isengardPosts, isengardRanges, isengardRing, isengardSite, orthanc, orthancBalcony,
  orthancHorns, orthancStair } from "../shared/isengard.ts";
import { buildingMaterial, project } from "./shireMaterials.ts";
import { Kit, type Finish } from "./shireModels.ts";

const pi=Math.PI,tau=2*pi;
const black=0x242933,edge=0x414956,voidColor=0x08090b,basalt=0x77797b,iron=0x494440,oak=0xd7a579;
const noise=(i:number)=>.5+.5*Math.sin(i*77.9+17*Math.sin(i*97));
const distant=new T.MeshStandardMaterial({vertexColors:true,roughness:.79});
const ember=new T.MeshStandardMaterial({vertexColors:true,emissive:0xff4809,emissiveIntensity:1.7});
ember.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n totalEmissiveRadiance*=vColor.r;");
};
// Start the shared map loads before the first near tier is assembled.
const timberFinish=buildingMaterial("wood").clone(),rockFinish=buildingMaterial("moss").clone();
const masonry=buildingMaterial("stone").clone();
masonry.normalScale.setScalar(.39);
masonry.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
    #ifdef USE_MAP
      vec2 m=(vMapUv-.5)*2.8;
      vec2 block=m/vec2(2.35,1.05);
      block.x+=.5*mod(floor(block.y),2.);
      vec2 border=(.5-abs(fract(block)-.5))*vec2(2.35,1.05);
      float bed=min(border.x,border.y);
      float grain=texture2D(map,vMapUv*.73).g;
      float streak=texture2D(map,m*vec2(.21,.035)).g;
      float tint=fract(dot(floor(block),vec2(.618,.321)));
      float detail=1.-smoothstep(.12,.51,length(fwidth(m)));
      float seam=1.-smoothstep(.013,.072,bed+grain*.024);
      diffuseColor.rgb*=(.64+.39*tint+1.2*grain+.67*streak)*(1.-.74*seam*detail);
      diffuseColor.rgb*=mix(vec3(.83,.85,.88),vec3(1.),smoothstep(.04,.21,streak));
    #endif
  `);
};
const volcanic=buildingMaterial("slate").clone();
volcanic.roughness=.53;
volcanic.metalness=.13;
volcanic.normalScale.setScalar(.19);
volcanic.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
    #ifdef USE_MAP
      vec2 p=vMapUv;
      float grain=texture2D(map,p).g;
      float wash=texture2D(map,p*vec2(.13,.53)).g;
      float fault=abs(fract(p.x*.35+p.y*.81+wash*.55+grain*.07)-.5);
      float crack=(1.-smoothstep(.001,.009,fault))*(1.-smoothstep(.006,.04,fwidth(fault)));
      diffuseColor.rgb*=(.68+1.42*grain+1.28*wash)*(1.-.71*crack);
    #endif
  `);
};

// Keep all shader changes local to Isengard. Bake the nearest hearth or
// mine mouth into vertex data once instead of adding scene point lights.
for(const mat of [timberFinish,rockFinish,masonry,volcanic,distant]){
  const compile=mat.onBeforeCompile;
  const key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>"isengard-"+key;
  mat.onBeforeCompile=(shader,renderer)=>{
    compile.call(mat,shader,renderer);
    shader.uniforms.night=night;
    shader.vertexShader="attribute float warmth; varying float spill;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\n spill=warmth;");
    shader.fragmentShader="varying float spill; uniform float night;\n"+shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      float rim=1.-abs(dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance+=night*vec3(.065,.104,.19)*(diffuseColor.rgb+.043*rim*rim);
      ${mat===volcanic?`totalEmissiveRadiance+=night*vec3(.061,.105,.146)*(.038+diffuseColor.rgb+.12*rim*rim);`:""}
      totalEmissiveRadiance+=vec3(1.,.216,.031)*spill*(.12+.88*night)*(.09+diffuseColor.rgb*1.83);
    `);
  };
}
function bakeHeat(g:T.BufferGeometry,sources:typeof hearths){
  const p=g.attributes.position,values=new Float32Array(p.count);
  for(let i=0;i<p.count;i++)for(const {x,y,z} of sources){
    const d=(p.getX(i)-x)**2+(p.getY(i)-y)**2+(p.getZ(i)-z)**2;
    values[i]=Math.max(values[i],Math.exp(-d*.033));
  }
  g.setAttribute("warmth",new T.BufferAttribute(values,1));
}

type Point=[number,number,number];
class Foundry extends Kit {
  override material(k:Finish){
    if(k==="wood")return timberFinish;
    if(k==="moss")return rockFinish;
    if(k==="stone")return masonry;
    if(k==="slate")return volcanic;
    if(k==="produce")return distant;
    if(k==="cloth")return ember;
    return super.material(k);
  }
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    super.add(g,this.detail && k!=="metal"?k:"produce",c,x,y,z,rz,rx,ry);
  }
  beam(k:Finish,c:number,a:Point,b:Point,w:number,d=w){
    const v=new T.Vector3(...b).sub(new T.Vector3(...a));
    const g=new T.BoxGeometry(w,v.length(),d);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()));
    this.add(g,k,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
  }
  rubble(x:number,y:number,z:number,r:number,i:number){
    const g=new T.IcosahedronGeometry(1,this.near && r>1.3?1:0);
    const p=g.attributes.position;
    for(let j=0;j<p.count;j++){
      const a=p.getX(j),b=p.getY(j),c=p.getZ(j);
      const scale=r*(.84+.27*noise(i+a+2*b+4*c));
      p.setXYZ(j,(a+.24*b)*scale,b*scale*(.42+.53*noise(i)),(c-.11*a)*scale*(.6+.5*noise(i+1)));
    }
    g.computeVertexNormals();
    this.add(g,"moss",i%3?0xb5aaa1:0x928e7b,x,y,z,.28*noise(i),0,i*4);
  }
}

// Connect arbitrary horizontal sections with hard edges. Running UVs keep
// mortar continuous around the ring, including on the sloped outer face.
function skin(rows:Point[][],metres?:number){
  const xyz:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let j=1;j<rows.length;j++)for(let i=1;i<rows[j].length;i++){
    const n=xyz.length/3;
    xyz.push(...rows[j-1][i-1],...rows[j-1][i],...rows[j][i],...rows[j][i-1]);
    indices.push(n,n+1,n+2);
    // The last row of a blade collapses to a single apex.
    if(rows[j][i].some((value,axis)=>value!==rows[j][i-1][axis]))indices.push(n,n+2,n+3);
    for(let v=0;v<4;v++)uv.push(.5+(i-(v===0||v===3?1:0))*(metres??1)/2.8,.5+xyz[3*(n+v)+1]/2.8);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function circle(x:number,y:number,z:number,r:number,n:number,yaw=0,gap=0):Point[]{
  return Array.from({length:n+1},(_,i)=>{
    const a=yaw+gap+(tau-2*gap)*i/n;
    return [x+r*Math.sin(a),y,z+r*Math.cos(a)];
  });
}
function prism(points:number[][],depth:number){
  return new T.ExtrudeGeometry(new T.Shape(points.map(([x,y])=>new T.Vector2(x,y))),{depth,bevelEnabled:false})
    .translate(0,0,-depth/2);
}

function tower(k:Foundry){
  const n=k.detail?8:6;
  const crown=orthanc.crown;
  k.add(new T.CylinderGeometry(4.6,6.9,crown,8),"slate",0x10131a,0,crown/2,0);
  for(const {x,z,height} of orthancHorns){
    const sx=Math.sign(x),sz=Math.sign(z);
    const section=(y:number,lip=0)=>{
      const offset=5.55-1.75*y/crown;
      const row=circle(sx*offset,y,sz*offset,offset+.16+lip,n,-pi/n);
      // Cut back the inward faces at the south landing for the door and jambs.
      if(sz>0 && y<=13)for(const p of row)p[0]=sx*Math.max(2.36,Math.abs(p[0]));
      return row;
    };
    const levels=k.detail?[0,12,27,44,61,71,crown]:[0,12,44,crown];
    const shell=skin(levels.map(y=>section(y)));
    k.add(shell,"slate",black,0,0,0);
    const tint=shell.attributes.color;
    for(let i=0;i<tint.count;i++){
      // Shade the recessed flanks even when ribs drop out at distance.
      const face=Math.floor(i/4)%n,angle=face*tau/n;
      const outward=sx*Math.sin(angle)+sz*Math.cos(angle);
      const f=outward<.1?.48:1.15+.58*noise(face+x+z);
      tint.setXYZ(i,tint.getX(i)*f,tint.getY(i)*f,tint.getZ(i)*f);
    }
    // The inside of each horn peels away first. Curl the outer ridge
    // back towards the centre above the broadest part of the blade.
    const sweep=k.detail?[[0,3.8,3.96],[.18,4.34,4.12],[.31,5.35,3.78],
      [.47,6.65,2.94],[.66,7.92,2.04],[.84,8.53,1.13],[1,8.38,0]]:
      [[0,3.8,3.96],[.3,5.35,3.78],[.63,7.92,2.18],[1,8.38,0]];
    const blade=sweep.map(([t,offset,r])=>circle(sx*offset,crown+t*height,sz*offset,r,n,-pi/n));
    k.add(skin(blade),"slate",black,0,0,0);
    if(!k.detail)continue;
    for(const y of [12,27,61,71,76]){
      k.add(skin([section(y-.78),section(y-.18,.45),section(y+.12,.45),section(y+.24)]),"slate",0x343c49,0,0,0);
    }
    for(let i=0;i<n;i++){
      const a=(i-.5)*tau/n;
      if(sx*Math.sin(a)+sz*Math.cos(a)<0)continue;
      const at=(y:number,u:number,out:number):Point=>{
        const row=section(y,out),a=row[i],b=row[i+1];
        return [a[0]+u*(b[0]-a[0]),y,a[2]+u*(b[2]-a[2])];
      };
      // Projecting buttress feet run into long bevelled arrises and finials.
      const rib=[[0,1.85,1.08],[5,1.36,.96],[14,.45,.56],[60,.21,.36],
        [71,.42,.54],[76,.94,.39],[80,1.47,0]];
      k.add(skin(rib.map(([y,d,r])=>{
        const [px,,pz]=at(y,0,d);
        const row=circle(px,y,pz,r,5,a);
        // Bury the two back corners into the pier along the whole shaft.
        for(const j of [2,3]){
          row[j][0]-=Math.sin(a)*d;
          row[j][2]-=Math.cos(a)*d;
        }
        return row;
      })),"slate",0x3d4755,0,0,0);
      if(k.near)for(const u of [.09,.91]){
        k.beam("slate",edge,at(14,u,.11),at(60,u,.11),.145);
        for(const y of [15,63])for(let j=1;j<=3;j++)
          k.beam("slate",edge,at(y,u+(u<.5?1:-1)*j*.103,.12),
            at(y+(y===15?10:6),u+(u<.5?1:-1)*j*.103,.12),.115);
      }
      // One slit on each outward diagonal, framed by a tall folded hood.
      if(sx*Math.sin(i*tau/n)+sz*Math.cos(i*tau/n)<1.3)continue;
      k.beam("produce",voidColor,at(44,.5,.08),at(56,.5,.08),.68);
      for(const side of [-1,1]){
        const u=.5+side*.19;
        k.beam("slate",edge,at(43,u,.24),at(56,u,.24),.25);
        k.beam("slate",edge,at(56,u,.24),at(59,.5,.24),.28);
        k.beam("slate",edge,at(30,.5,.15),at(42,.5+side*.48,.19),.29);
      }
    }
  }
  for(let i=0;i<3;i++){
    const r=orthanc.baseRadius-i*.62;
    k.add(new T.CylinderGeometry(r-.36,r,1.25,16),"slate",black,0,.55+i*1.15,0);
  }
  if(k.detail)for(let i=0;i<54;i++){
    const a=.45+(tau-.9)*i/53;
    k.rubble(12.5*Math.sin(a),.21,12.5*Math.cos(a),.55+noise(i)*1.45,i);
  }
  const s=orthancStair;
  k.box("slate",edge,0,s.height/2,8,s.width,s.height,2);
  for(let i=0;i<s.count;i++){
    const h=s.height*(1-i/s.count);
    k.box("slate",edge,0,h/2,s.landing+(i+.5)*s.run/s.count,s.width,h,s.run/s.count);
  }
  k.add(prism([[-2,0],[2,0],[2,4],[0,6.55],[-2,4]],2.25),"slate",black,0,s.height,6.04);
  k.add(prism([[-1.6,0],[1.6,0],[1.6,4],[0,6],[-1.6,4]],.35),"metal",voidColor,0,s.height,7.24);
  for(const side of [-1,1]){
    k.beam("slate",edge,[side*1.85,3.6,7.35],[side*1.85,7.65,7.35],.51);
    k.beam("slate",edge,[side*1.85,7.65,7.35],[0,10,7.35],.51);
    if(k.near){
      k.add(new T.TorusGeometry(.21,.047,6,16),"metal",0x98806a,side*.41,5.21,7.58);
      k.box("metal",iron,side*.41,5.43,7.49,.15,.21,.19);
      for(let j=0;j<5;j++)k.box("metal",0x282728,side*(.16+.31*j),5.57,7.425,.035,3.92,.04);
    }
    k.beam("slate",black,[side*2.55,4,9],[side*2.55,.32,17],.55);
    if(k.near)for(let i=0;i<4;i++)k.box("metal",iron,side*.79,4+i,7.45,1.5,.115,.1);
  }
  const b=orthancBalcony;
  k.box("slate",edge,b.x,b.y-.26,b.z,b.width,.52,b.depth);
  if(k.detail){
    for(const side of [-1,1])k.beam("slate",edge,[side*2.7,62,6],[side*2.7,69,9.65],.86);
    k.box("slate",black,0,68.26,7,7,.58,5.6);
    k.box("produce",voidColor,0,71.7,4.65,2.4,5.4,.36);
    for(let j=-6;j<=6;j++)k.box("metal",edge,j*.6,69.65,9.85,.19,1.3,.23);
    k.box("metal",edge,0,70.3,9.85,7.6,.26,.32);
  }
}

function ring(k:Foundry){
  const {radius:r,height:h,thickness}=isengardRing;
  const inner=r-thickness,half=isengardGate.width/2;
  const gap=Math.asin(half/inner),n=k.near?192:k.detail?96:48;
  const profile=k.detail?[[r,-.6],[r,1],[r-1.5,h-.54],[r-1.26,h-.32],[r-1.26,h],
    [r-1.48,h],[r-1.48,h+.86],[r-1.3,h+.9],[r-1.3,h+1.25],[r-2.28,h+1.25],[r-2.28,h],[inner+.65,h],
    [inner+.65,h+.86],[inner,h+.86],[inner,-.6]]:[[r,-.6],[r-1.5,h],[inner,h],[inner,-.6]];
  const wall=skin(profile.map(([radius,y])=>circle(0,y,0,radius,n,0,gap)),r*(tau-2*gap)/n);
  // Horizontal walk and coping have radial texture depth.
  const {uv,position:p,normal}=wall.attributes;
  for(let i=0;i<p.count;i++)if(Math.abs(normal.getY(i))>.8)
    uv.setY(i,Math.hypot(p.getX(i),p.getZ(i))/2.8);
  wall.userData.coursed=true;
  k.add(wall,"stone",basalt,0,0,0);
  // Flank the vault with the same battered buttresses as the ring.
  function buttress(a:number){
    const s=Math.sin(a),c=Math.cos(a);
    const g=new T.BoxGeometry(3.3,12.1,3.8);
    const pos=g.attributes.position;
    for(let j=0;j<pos.count;j++)if(pos.getY(j)>0)pos.setZ(j,pos.getZ(j)-1.8);
    g.computeVertexNormals();
    k.add(g,"stone",basalt,s*95.7,6,c*95.7,0,0,a);
    if(!k.detail)return;
    k.add(new T.BoxGeometry(3.78,.54,4.22),"stone",0x989796,s*93.9,12.27,c*93.9,0,0,a);
    k.add(new T.BoxGeometry(2.2,11.9,1.6),"stone",basalt,s*88,5.9,c*88,0,0,a);
  }
  for(let i=1;i<40;i++){
    if(!k.detail && i%2)continue;
    const a=tau*i/40;
    buttress(a);
    if(k.near){
      for(let j=0;j<7;j++){
        const angle=a+.015*j;

        const d=96.4+noise(i+j)*2;
        k.rubble(d*Math.sin(angle),.02,d*Math.cos(angle),.31+noise(i*7+j)*1.18,i+j);
      }
    }
  }
  const spring=isengardGate.height-half,steps=k.near?24:k.detail?12:6;
  const arc=(i:number,radius:number)=>[radius*Math.cos(i*pi/steps),spring+radius*Math.sin(i*pi/steps)];
  const outline=Array.from({length:steps+1},(_,i)=>arc(i,half));
  k.add(prism([...outline,[-half,h],[half,h]],thickness+.1),"stone",basalt,0,0,r-thickness/2);
  for(const side of [-1,1]){
    k.box("stone",basalt,side*7.8,6,92,5.6,12,8.5);
    buttress(side*.099);
    if(!k.detail)continue;
    k.box("stone",basalt,side*5.4,h+.53,94.1,10.8,1.06,1.1);
    k.box("stone",0x989796,side*5.4,h+1.15,94.1,10.8,.24,1.38);
    // Leaves lie lengthwise against the jambs. Keep the full road width free.
    const x=side*4.73;
    k.box("metal",0x242326,x,2.19,92,.31,4.38,5);
    if(k.near){
      for(let j=0;j<10;j++)k.box("metal",iron,side*4.55,2.19,89.75+j*.5,.065,4.32,.045);
      for(const y of [.39,2.1,3.96]){
        k.box("metal",0x67564b,side*4.49,y,92,.13,.23,5.1);
        for(let j=0;j<9;j++)k.add(new T.CylinderGeometry(.064,.083,.085,6),"metal",iron,side*4.39,y,90+j*.5,pi/2);
      }
      k.beam("metal",iron,[side*4.5,.45,89.6],[side*4.5,4,94.4],.17);
    }
  }
  if(k.detail)for(const z of [88,92,96.15])for(let i=0;i<steps;i++)
    k.add(prism([arc(i,half-.09),arc(i,half+.78),arc(i+.98,half+.78),arc(i+.98,half-.09)],.49),
      "stone",i%2?0x706c65:0x64615d,0,0,z);
}

function wheel(k:Foundry,x:number,y:number,z:number,r:number){
  k.add(new T.TorusGeometry(r,.093,5,k.near?20:12),"metal",iron,x,y,z);
  k.add(new T.CylinderGeometry(.19,.19,.42,8),"metal",iron,x,y,z,0,pi/2);
  for(let j=0;j<5;j++)k.box("wood",oak,x,y,z,.086,2*r,.09,j*pi/5);
}

function pits(k:Foundry){
  for(const [index,{x,z,radius:r,depth}] of isengardPits.entries()){
    if(!k.detail){
      k.add(skin([circle(x,0,z,r+1,10),circle(x,.84,z,r,10),circle(x,-.55,z,r-1,10)]),"produce",basalt,0,0,0);
      continue;
    }
    const segments=k.near?42:18;
    const mouth=mouths[index],yaw=mouth.yaw;
    // Break the rock cut at the ladder. Wind the inner face from lip to floor.
    const cut=[[1.1,-.36],[.97,.65],[.81,.42],[.66,-depth*.28],[.46,-depth]];
    const wall=skin(cut.map(([scale,h],row)=>circle(x,0,z,1,segments,yaw,.16).map(([px,,pz],j):Point=>{
      const radius=r*scale+.54*noise(j+index*17+row);
      return [x+(px-x)*radius,h+.48*noise(j+index*7),z+(pz-z)*radius];
    })));
    k.add(wall,"moss",0xc2a991,0,0,0);
    // Recessed adit facade in the opposite bank. No underground collision volume.
    const portal=(u:number,v:number,h:number):Point=>[mouth.x+u*Math.cos(yaw)+v*Math.sin(yaw),
      h-depth,mouth.z-u*Math.sin(yaw)+v*Math.cos(yaw)];
    k.add(prism([[-2,0],[2,0],[2,2.3],[1.3,3.12],[-1.3,3.12],[-2,2.3]],.45),
      "produce",voidColor,...portal(0,0,0),0,0,yaw);
    // Nest hot coals in a bank of cold clinker along the opening.
    for(let j=-4;j<=4;j++){
      const u=.35*j,heat=noise(j+x);
      const coal=new T.IcosahedronGeometry(.16+.11*heat).scale(1.3,.67,1);
      k.add(coal,"cloth",heat>.64?0xf47b1b:heat>.25?0x9d3617:0x53190a,
        ...portal(u,.37,.23+.19*noise(j+z)),j*.4,0,yaw);
      if(k.near || j%2===0)k.rubble(...portal(u,.58,.18),.19+.24*noise(j+index),j);
    }
    for(const side of [-1,1]){
      k.beam("wood",oak,portal(side*2,.37,0),portal(side*1.88,.37,3.3),.43);
      k.beam("wood",oak,portal(side*1.86,.47,1.96),portal(side*1.01,.47,3.1),.28);
      k.rubble(...portal(side*2.84,-.53,1.34),1.89,index+side);
    }
    k.beam("wood",oak,portal(-2.44,.34,3.2),portal(2.44,.34,3.2),.47);
    for(let j=1;j<segments;j++){
      const a=yaw+tau*j/segments,s=Math.sin(a),c=Math.cos(a);
      const size=.46+noise(j+index*17)*1.37;
      const lip=r+.97*noise(j*4+index)-.33;
      k.rubble(x+s*lip,.35,z+c*lip,size,j);
      if(k.near)k.rubble(x+s*(r+1.25),0,z+c*(r+1.25),size*.48,j+5);
    }
    const bays=k.near?16:10;
    const shore=(j:number,t:number):Point=>{
      const a=yaw+tau*j/bays,d=r*(.43+.32*t);
      return [x+d*Math.sin(a),-depth+t*(depth+1.2),z+d*Math.cos(a)];
    };
    for(let j=1;j<bays;j++){
      if(j===bays/2)continue;
      k.beam("wood",oak,shore(j,0),shore(j,1),.41);
      if(j===bays-1 || j===bays/2-1)continue;
      for(const t of k.near?[.25,.41,.57,.73,.87]:[.52,.81])
        k.beam("wood",oak,shore(j,t),shore(j+1,t),.45,.37);
      if(k.near && j%2)k.beam("wood",oak,shore(j,.18),shore(j+1,.94),.28);
    }
    // Follow the graded slope in short runs so the upper rungs stay exposed.
    const ladder=(u:number,t:number):Point=>{
      const v=r*(.12+.88*t);
      const px=x+u*Math.cos(yaw)+v*Math.sin(yaw),pz=z-u*Math.sin(yaw)+v*Math.cos(yaw);
      const w=isengardWorld({x:px,z:pz});
      return [px,isengardHeight(w.x,w.z,isengardPlain.y)-isengardPlain.y+.115,pz];
    };
    const runs=k.near?6:3;
    for(const side of [-.55,.55])for(let j=0;j<runs;j++)
      k.beam("wood",oak,ladder(side,j/runs),ladder(side,(j+1)/runs),.17);
    for(let j=0;j<18;j++)k.add(new T.BoxGeometry(1.26,.1,.16),"wood",oak,...ladder(0,j/18),0,0,yaw);
    const m=isengardMachinery[index];
    const dx=x-m.x,dz=z-m.z;
    const point=(t:number,y:number):Point=>[m.x+t*dx,y,m.z+t*dz];
    k.beam("wood",oak,point(-.16,4.3),point(.69,6.7),.42);
    k.beam("wood",oak,point(0,1.36),point(.32,5.66),.33);
    k.beam("metal",iron,point(.65,6.65),point(.65,1.33),.066);
    k.add(new T.CylinderGeometry(.81,.58,1.13,9),"metal",iron,...point(.65,.88));
    if(k.near)for(const t of [.45,1.26])k.add(new T.TorusGeometry(t<1?.65:.8,.064,5,10),"metal",0x805e44,...point(.65,t),0,pi/2);
    wheel(k,m.x,1.64,m.z+.61,1.24);
    if(k.near){
      k.add(new T.CylinderGeometry(.39,.39,1.95,12),"wood",oak,m.x,1.64,m.z,0,pi/2);
      for(let j=0;j<8;j++)k.add(new T.TorusGeometry(.41,.049,4,12),"metal",iron,m.x,1.64,m.z-.93+j*.09);
      for(let j=0;j<11;j++){
        const a=yaw+.47+(tau-.94)*j/10;
        k.rubble(x+r*.22*Math.sin(a),-depth+.35,z+r*.22*Math.cos(a),.32+noise(j+index)*.58,j);
      }
    }
  }
}

function works(k:Foundry){
  for(const {x,z,width:w,depth:d} of isengardForges){
    k.box("stone",basalt,x,2.95,z-d/2,w,6,.75);
    k.add(prism([[-w/2,0],[w/2,0],[0,2.4]],.72),"stone",basalt,x,5.97,z-d/2);
    for(const t of [-.46,0,.46])if(k.detail)k.box("wood",oak,x,5.81,z+t*d,w,.42,.39);
    for(const side of [-1,1]){
      const slope=Math.atan(4.8/w);
      k.box("slate",0x464849,x+side*w/4,7.21,z,w/2/Math.cos(slope)+1,.28,d+1.7,-side*slope);
      k.box("stone",basalt,x+side*(w/2-.36),1.2,z,.74,2.45,d);
      if(!k.detail)continue;
      for(const t of [-.46,0,.46]){
        const pz=z+t*d;

        k.beam("wood",oak,[x,8.24,pz],[x+side*w/2,5.8,pz],.37);
        k.beam("wood",oak,[x+side*w*.32,5.84,pz],[x,8.24,pz],.2);
        if(t<=0)k.box("wood",oak,x+side*(w/2-.5),4,pz,.48,4,.48);
      }
      if(k.near)for(let i=0;i<12;i++)k.box("metal",iron,x+side*w/4,7.39,z+(i/11-.5)*(d+1.4),
        w/2/Math.cos(slope)+.94,.085,.11,-side*slope);
    }
    if(!k.detail)continue;
    k.box("wood",oak,x,8.34,z,.49,.46,d+1.85);
    k.box("wood",oak,x,6,z+d/2,w,.45,.5);
    if(!k.near)continue;
    // Loading wagon with raised side rails and stacked billets.
    const cx=x+2.5,cz=z+d/2+2.75;
    k.box("wood",oak,cx,.87,cz,3.35,.23,1.69);
    for(const side of [-1,1]){
      for(const j of [-1,1])wheel(k,cx+j*1.09,.64,cz+side*.97,.59);
      for(const y of [1.15,1.49])k.box("wood",oak,cx,y,cz+side*.8,3.46,.26,.13);
      for(const j of [-1,1])k.box("metal",iron,cx+j*1.41,1.26,cz+side*.88,.11,.94,.09);
      k.box("wood",oak,cx+2.48,.59,cz+side*.58,2.64,.14,.14,-.29);
    }
    for(let i=0;i<5;i++)k.add(new T.CylinderGeometry(.21,.23,3.13,8),"wood",oak,
      cx,1.19+(i>=3?.4:0),cz+(i<3?i-1:i-3.5)*.46,pi/2);
    // Anvil on a stump, tapered leather bellows with timber cheeks.
    k.add(new T.CylinderGeometry(.48,.55,.69,9),"wood",oak,x-3,.34,z+2);
    k.add(prism([[-.55,0],[.51,0],[.24,.31],[.87,.59],[-.61,.59],[-.26,.31]],.41),"metal",iron,x-3,.68,z+2);
    k.box("wood",oak,x-4,.46,z-.4,.71,.92,.71);
    k.add(new T.CylinderGeometry(.17,.74,2,10),"wood",0x61463b,x-4,1.31,z-.4,0,-pi/2);
    for(const j of [-1,1])k.box("wood",oak,x-4,1.31+j*.41,z-.4,1.18,.15,2.61,0,-j*.24);
  }
  for(const {x,z,height:h} of isengardChimneys){
    k.add(new T.CylinderGeometry(.88,1.63,h,8),"stone",basalt,x,h/2,z);
    if(!k.detail)continue;
    for(const y of [h-.34,h-1.06,h-2.76])
      k.add(new T.CylinderGeometry(1.13,1.16,.24,8),"metal",iron,x,y,z);
    k.add(new T.CylinderGeometry(.74,.74,.08,8),"produce",voidColor,x,h,z);
    k.box("stone",basalt,x,1.92,z+.63,3.72,3.89,2.83);
    for(const side of [-1,1])k.box("stone",0x3f3732,x+side*1.43,1.5,z+2.19,.43,3,.47);
    k.box("stone",0x3f3732,x,2.91,z+2.19,3.48,.48,.57);
    k.box("produce",voidColor,x,1.6,z+2.06,2.54,2.38,.1);
    k.box("cloth",0xff9617,x,1.25,z+2.13,2.24,1.46,.06);
    if(k.near)for(let i=-4;i<=4;i++){
      k.box("metal",iron,x+i*.26,1.47,z+2.23,.074,1.92,.11);
      k.add(new T.IcosahedronGeometry(.25),"cloth",0xff9f19,x+i*.25,.62+noise(i)*.16,z+2.37);
    }
    k.box("stone",basalt,x,.24,z+2.29,3.16,.54,1.22);
    if(k.near)for(let j=-3;j<=3;j++){
      const h=.62+noise(j+x)*.86;
      k.add(new T.ConeGeometry(.145,h,5),"cloth",0xffca49,x+j*.27,.69+h/2,z+2.31,j*.041);
    }
  }
}

// One transparent batch per emitting assembly. View-space billboards grow
// and drift on the GPU, with no per-particle object or per-frame allocation.
const smokeTime={value:0};
const smokeMaterial=new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms:{night,smokeTime},
  vertexShader:`
    uniform float smokeTime;
    attribute float phase;
    varying vec2 coords;
    varying float opacity;
    void main(){
      float age=fract(phase+smokeTime*.059);
      vec3 p=position+vec3(18.*age*age,age*31.,age*4.);
      vec4 eye=modelViewMatrix*vec4(p,1.);
      coords=uv*2.-1.;
      float a=phase*30.+age*2.;
      float mid=smoothstep(90.,260.,length(eye.xyz));
      eye.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*coords*(1.44+age*10.)*(1.+.39*mid);
      opacity=(1.+.34*mid)*smoothstep(0.,.085,age)*(1.-smoothstep(.17,1.,age))*(1.-smoothstep(340.,500.,length(eye.xyz)));
      gl_Position=projectionMatrix*eye;
    }`,
  fragmentShader:`
    uniform float night;
    varying vec2 coords;
    varying float opacity;
    void main(){
      vec2 q=coords;
      float d=dot(q,q)+.063*sin(8.*q.x+3.*q.y)*sin(9.*q.y-4.*q.x);
      gl_FragColor=vec4(mix(vec3(.023,.024,.027),vec3(.038,.046,.066),night),
        opacity*.39*(1.-smoothstep(.015,.91,d)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
function plumes(pits:boolean,near:boolean){
  const points=pits?mouths.filter((_,i)=>i%2===0):isengardChimneys.map(({x,z,height:y})=>({x,y,z}));
  const count=near?9:6,positions:number[]=[],uv:number[]=[],phase:number[]=[],indices:number[]=[];
  for(const [i,{x,y,z}] of points.entries())for(let j=0;j<count;j++){
    const n=phase.length;
    for(let v=0;v<4;v++){
      positions.push(x,pits?y+1:y,z);
      phase.push(noise(i+x)+j/count);
    }
    uv.push(0,0,1,0,1,1,0,1);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setAttribute("phase",new T.Float32BufferAttribute(phase,1));
  g.setIndex(indices);
  g.computeBoundingSphere();
  g.boundingSphere!.radius+=54;
  return new T.Mesh(g,smokeMaterial);
}

const cache=new Map<string,T.Group>();
export function isengardTier(id:string,lod:number){
  const key=id+":"+lod;
  let proto=cache.get(key);
  if(!proto){
    const site=isengardSite(id)!;
    const k=new Foundry(lod);
    switch(id){
      case "isengard-orthanc":tower(k);break;
      case "isengard-ring":ring(k);break;
      case "isengard-pits":pits(k);break;
      case "isengard-forges":works(k);break;
    }
    proto=k.finish();
    const sources=!k.detail?[]:id==="isengard-pits"?mouths:id==="isengard-forges"?hearths:[];
    for(const mesh of proto.children)if(mesh instanceof T.Mesh)bakeHeat(mesh.geometry,sources);
    if(sources.length)proto.add(plumes(id==="isengard-pits",k.near));
    proto.position.set(-site.x,0,-site.z);
    proto.userData.nightLights=sources.map(source=>({
      x:source.x-site.x,y:source.y,z:source.z-site.z,nx:0,nz:0,flame:true,
    }));
    cache.set(key,proto);
  }
  const tier=proto.clone();
  for(const mesh of tier.children)if(mesh instanceof T.Mesh && mesh.material===smokeMaterial)
    mesh.raycast=()=>{};
  return tier;
}

export function isengardModel(id:string){
  const root=new T.Group();
  root.userData.rayRadius=isengardSite(id)!.radius;
  const supports=isengardPosts(id);
  const timber=id==="isengard-pits" || id==="isengard-forges";
  const kind=timber?"wood":id==="isengard-ring"?"stone":"slate";
  const block=new T.BoxGeometry(supports[0].width,supports[0].height,supports[0].depth);
  project(block,kind);
  bakeHeat(block,[]);
  const tint=new T.Color(timber?oak:kind==="stone"?basalt:edge);
  const colors=new Float32Array(block.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i);
  block.setAttribute("color",new T.BufferAttribute(colors,3));
  const posts=new T.InstancedMesh(block,distant,supports.length);
  posts.castShadow=posts.receiveShadow=true;
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach((p,i)=>{
      if(mask & (1<<i))return;
      const m=new T.Matrix4().makeScale(p.width/supports[0].width,p.height/supports[0].height,p.depth/supports[0].depth);
      posts.setMatrixAt(posts.count++,m.setPosition(p.x,p.y,p.z));
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  let level:T.Group|undefined,current=-2;
  function tick(_:number,time:number,x:number,z:number){
    const distance=Math.hypot(root.position.x-x,root.position.z-z);
    const lod=stableRangeLod(distance,isengardRanges,current,16);
    if(lod===0 || lod===1)smokeTime.value=time;
    if(current===lod)return;
    current=lod;
    if(level)root.remove(level);
    root.visible=lod>=0;
    if(root.visible){
      posts.material=lod===2?distant:kind==="stone"?masonry:timber?timberFinish:volcanic;
      level=isengardTier(id,lod);
      root.add(level);
    }
  }
  return {root,tick};
}

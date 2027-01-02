import * as T from "three";
import { stableRangeLod } from "../shared/lod.ts";
import { dikeSurface } from "../shared/heightmap.ts";
import { dikeRelief, causeway, culvert, dikeBanks, deepingWall, glitteringCaves, greatGate, helmsDike, helmsPosts,
  helmsRanges, helmsSite, hornburg, hornburgTower, incline, paving, span, stair } from "../shared/helmsDeep.ts";
import { Kit, type Finish } from "./shireModels.ts";
import { banner, fire, standard, torch } from "./helmsStandards.ts";
import { buildingMaterial, project } from "./shireMaterials.ts";

const stone=0xc5bfb1, pale=0xded6bf, damp=0x978f82, iron=0x393534, shadow=0x121418;
const pi=Math.PI;
const noise=(i:number)=>.5+.5*Math.sin(i*127.1+Math.sin(i*31)*17);
const distantPiers=new T.MeshStandardMaterial({color:stone,roughness:.94});
const distant=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});

// Project joints in metres. Use the photographs for fine relief, keeping the
// staggered courses independent of the irregular stones in the source map.
const ashlar=buildingMaterial("stone").clone();
ashlar.normalScale.setScalar(.36);
ashlar.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
    #ifdef USE_MAP
      vec2 metres=(vMapUv-.5)*2.8;
      vec2 cell=metres/vec2(1.72,.79);
      cell.x+=.5*mod(floor(cell.y),2.);
      vec2 edge=abs(fract(cell)-.5);
      float joint=max((edge.x-.485)*1.72,(edge.y-.472)*.79);
      vec3 hash=fract(floor(cell).xyx*vec3(.1031,.103,.0973));
      hash+=dot(hash,hash.yzx+33.33);
      float variation=fract((hash.x+hash.y)*hash.z);
      float grain=dot(texture2D(map,vMapUv*.67).rgb,vec3(.3,.55,.15));
      float wear=dot(texture2D(map,vMapUv*.183).rgb,vec3(.3,.55,.15));
      float closeStone=1.-smoothstep(.055,.24,length(fwidth(metres)));
      // Flags already have individual geometry and recessed joints.
      vec3 faceNormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      closeStone*=1.-smoothstep(.68,.78,abs(dot(faceNormal,viewMatrix[1].xyz)));
      diffuseColor.rgb*=vec3(.91,.91,.94)+vec3(.26,.22,.16)*(variation-.5)
        +clamp(.56*grain+.43*wear-.15,-.15,.24);
      float stain=dot(texture2D(map,metres*vec2(.17,.041)).rgb,vec3(.32,.53,.15));
      float moss=smoothstep(.08,.26,wear*.6+stain*.65-grain*.29);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.52,.61,.39),moss);
      diffuseColor.rgb*=1.-.59*closeStone*smoothstep(-.023,.009,joint+(grain-.15)*.034);
    #endif
  `);
};
// Static torch footprints in site coordinates keep the distant masonry lit
// even when all eight dynamic lights are following the viewer up the ramp.
export const fortressGlow={value:0};
function litStone(keep:boolean){
  const material=ashlar.clone();
  material.customProgramCacheKey=()=>keep?"hornburg":"deeping-wall";
  material.onBeforeCompile=(shader,renderer)=>{
    ashlar.onBeforeCompile(shader,renderer);
    shader.uniforms.fortressGlow=fortressGlow;
    shader.vertexShader="varying vec3 sitePoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      sitePoint=position;
    `);
    shader.fragmentShader="varying vec3 sitePoint; uniform float fortressGlow;\n"+shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      vec3 p=sitePoint;
      ${keep?`
        vec3 gate=vec3(abs(p.x-36.)-3.65,p.y-4.9,p.z+7.4);
        vec3 hall=vec3(abs(p.x-35.5)-4.4,p.y-15.,p.z+1.86);
        vec3 crown=vec3(abs(p.x-28.)-2.96,p.y-69.,p.z-8.04);
        float spill=exp(-dot(gate,gate)*.054)+.76*exp(-dot(hall,hall)*.033)
          +.82*exp(-dot(crown,crown)*.04);
      `:`
        float dampFoot=1.-smoothstep(-2.,3.8,p.y+1.2*sin(p.x*1.31));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.36,.44,.41),dampFoot);
        vec3 torch=vec3(p.x-clamp(round((p.x+39.)/8.),0.,7.)*8.+39.,(p.y-14.8)*.61,p.z+2.1);
        float spill=.72*exp(-dot(torch,torch)*.078);
      `}
      totalEmissiveRadiance+=fortressGlow*diffuseColor.rgb*(vec3(.022,.032,.058)+spill*vec3(.72,.34,.105));
    `);
  };
  return material;
}
const wallStone=litStone(false),keepStone=litStone(true);
const rock=buildingMaterial("moss").clone();
rock.side=T.DoubleSide;
rock.normalScale.setScalar(.72);
rock.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
    #ifdef USE_MAP
      float relief=dot(texture2D(map,vMapUv).rgb,vec3(.33,.54,.13));
      diffuseColor.rgb*=clamp(.58+relief*2.4,.58,1.35);
    #endif
  `);
};
// X/Z use the site plan. Y is relative to the individual object's foundation.
// Bake shear into the vertices so the piers remain vertical on a steep grade.
function shear(g:T.BufferGeometry,dy:number,dz=0){
  g.applyMatrix4(new T.Matrix4().makeShear(0,0,0,dz,0,dy));
  return g;
}
function prism(points:number[][],depth:number){
  const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}).translate(0,0,-depth/2);
}
const glint=new T.MeshStandardMaterial({color:0xd9ffff,vertexColors:true,emissive:0x36495a,emissiveIntensity:.25,flatShading:true,side:T.DoubleSide,roughness:.08});
// Let only the brighter quartz tips catch a cool glint in the recessed mouth.
glint.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",`
    #include <emissivemap_fragment>
    totalEmissiveRadiance+=diffuseColor.rgb*smoothstep(.4,.87,diffuseColor.b)*.55;
  `);
};
// Feather the last few decimetres of relief into the underlying valley.
const earth=rock.clone();
earth.onBeforeCompile=rock.onBeforeCompile;
earth.side=T.FrontSide;
earth.transparent=true;
earth.alphaTest=.015;
class Masonry extends Kit {
  override material(k:Finish){
    if(k==="turf")return earth;
    if(k==="glass")return glint;
    if(k==="wood")return buildingMaterial("wood");
    if(k==="stone")return ashlar;
    if(k==="moss")return rock;
    if(k==="cloth")return standard;
    if(k==="lantern")return fire;
    return distant;
  }
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    const bin=this.detail && (k==="turf" || k==="wood" || k==="stone" || k==="moss" || k==="cloth" || k==="lantern" || k==="glass")?k:"produce";
    super.add(g,bin,c,x,y,z,rz,rx,ry);
    if(bin==="stone" || bin==="moss"){
      project(g,bin);
      const {color,uv}=g.attributes;
      for(let i=0;i<color.count;i++){
        if(bin==="stone")color.setXYZ(i,color.getX(i)*1.38,color.getY(i)*1.38,color.getZ(i)*1.38);
        else uv.setXY(i,uv.getX(i)*.29,uv.getY(i)*.29);
      }
    }
  }
  // Broken, leaning strata. Displace coincident vertices identically at each seam.
  crag(x:number,y:number,z:number,w:number,h:number,d:number,seed:number){
    const g=new T.IcosahedronGeometry(1,this.near && h>2?2:this.detail?1:0);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const a=p.getX(i),b=p.getY(i),c=p.getZ(i);
      const r=.89+.24*noise(seed+2*a+b+3*c);
      p.setXYZ(i,(a*r+.23*b)*w,(b*r+.09*a)*h,(c*r+.17*b)*d);
    }
    // Blend fracture normals with the smooth parent ellipsoid.
    const radial=g.attributes.normal.clone();
    g.computeVertexNormals();
    const n=g.attributes.normal,normal=new T.Vector3(),axis=new T.Vector3();
    for(let i=0;i<p.count;i++){
      axis.set(radial.getX(i)/w,radial.getY(i)/h,radial.getZ(i)/d).normalize();
      normal.fromBufferAttribute(n,i).lerp(axis,.68).normalize();
      n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    this.add(g,"moss",seed%3?0x777675:0x68696b,x,y,z);
  }
  // Solid spandrel with an open soffit. Rotation about Y turns it across the ramp.
  vault(x:number,y:number,z:number,r:number,rise:number,top:number,depth:number,across=false){
    const n=this.near?18:this.detail?10:6;
    const points=[[r,top],[-r,top]];
    for(let i=0;i<=n;i++)points.push([-r*Math.cos(pi*i/n),rise*Math.sin(pi*i/n)]);
    const g=prism(points,depth);
    if(across)shear(g.rotateY(-pi/2),incline);
    this.add(g,"stone",stone,x,y,z);
  }
  // Radial cut stones including a projecting keystone.
  arch(x:number,y:number,z:number,r:number,rise:number,t:number,depth:number,across=false){
    const n=this.near?17:9;
    for(let i=0;i<n;i++){
      const a=pi*(i+.008)/n,b=pi*(i+.992)/n;
      const key=i===(n-1)/2;
      const edge=(angle:number,s:number)=>[(r+s)*Math.cos(angle),(rise+s)*Math.sin(angle)];
      const w=key?1.24*t:t;
      const g=prism([edge(a,0),edge(b,0),edge(b,w),edge(a,w)],depth*(key?1.16:1));
      if(across)shear(g.rotateY(-pi/2),incline);
      this.add(g,"stone",key?pale:0xacab9f,x,y,z);
    }
  }
  battlements(a:number,b:number,y:number,z:number){
    this.box("stone",pale,(a+b)/2,y+.33,z,b-a,.66,.76);
    if(!this.detail)return;
    const count=Math.round((b-a)/2.25),pitch=(b-a)/count;
    for(let i=0;i<count;i++){
      const x=a+pitch*(i+.5);
      this.box("stone",stone,x,y+1,z,pitch*.64,.74,.76);
      if(this.near)this.box("stone",pale,x,y+1.39,z,pitch*.68,.15,.9,0,-.09);
    }
  }
}

function wall(k:Masonry){
  const {west,east,height,depth}=deepingWall;
  const r=culvert.width/2, crown=culvert.waterY+culvert.height-deepingWall.y;
  const rise=3.1,spring=crown-rise;
  const batter=.085;
  // Widen only the outside face at the foot.
  function face(y:number){return -depth/2+batter*(y-height);}
  for(const [a,b] of [[west,-r],[r,east]]){
    const g=new T.BoxGeometry(b-a,height+7,depth);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++)if(p.getZ(i)<0)p.setZ(i,face(p.getY(i)+(height-7)/2));
    g.computeVertexNormals();
    k.add(g,"stone",damp,(a+b)/2,(height-7)/2,0);
  }
  k.vault(0,spring,0,r,rise,height-spring,depth);
  // Carry the arch out to the battered face.
  k.vault(0,spring,-3.05,r,rise,4.1,1.17);
  k.add(shear(new T.BoxGeometry(2*r,9.9,.93),0,batter),"stone",damp,0,8,face(8)+.465);
  k.battlements(west,east,height,-2.13);
  if(k.detail){
    for(const z of [-3.74,2.57]){
      k.arch(0,spring,z,r,rise,.68,.44);
      for(const s of [-1,1])k.box("stone",pale,s*(r+.33),spring-3,z,.66,6,.44);
    }
    for(let i=-10;i<=10;i++){
      const x=i*.51,top=spring+rise*Math.sqrt(1-(x/r)**2);
      k.box("metal",iron,x,(top-6)/2,-2.87,.13,top+6,.16);
    }
    for(const y of [-3.6,-1.5,.3])k.box("metal",iron,0,y,-3,10.96,.18,.13);
    k.box("stone",pale,(west+east)/2,12.63,-2.63,east-west,.32,.46);
    for(let i=0;i<stair.count;i++){
      const step=stair.run/stair.count,z=depth/2+(i+.5)*step;
      const y=height-i*stair.rise/stair.count;
      k.box("stone",stone,stair.x,y/2,z,stair.width,y,step+.006);
      if(k.near)k.box("stone",pale,stair.x,y-.07,z+.18,stair.width+.08,.14,.15);
    }
    for(const s of [-1,1])k.box("stone",stone,stair.x+s*1.58,10.25,8.5,.3,.66,Math.hypot(12,6),0,Math.atan(.5));
  }
  if(k.near){
    for(let row=-3;row<16;row++){
      const y=(row+.5)*.79;
      let a=west;
      for(let i=0;a<east;i++){
        const j=noise(row*149+i),b=Math.min(east,(Math.floor(a/1.72+.5*(row&1)+.001)+1-.5*(row&1))*1.72);
        if(y>3.3 || b<=-r || a>=r){
          const wet=y<1.6+j*1.5;
          k.add(shear(new T.BoxGeometry(Math.max(.01,b-a-.024),.766,.24),0,batter),
            "stone",wet?damp:j<.23?0xbab4a9:stone,(a+b)/2,y,face(y)-.04*j);
        }
        a=b;
      }
    }
    for(let i=0;i<(east-west)/1.5;i++)for(let j=0;j<3;j++)
      k.box("stone",j===1?stone:0x858580,west+.75+i*1.5,12.96,-1.25+j*1.49,1.48,.1,1.47);
    for(let i=0;i<55;i++){
      const x=west+noise(i)*63;
      if(Math.abs(x)>6.5)k.crag(x,-.12,-4.1-noise(i+2),.8,.18+noise(i+5)*.54,.7,i);
    }
  }

  if(k.detail){
    for(const x of [-35,-9,14])banner(k,x,height+.65,-2.1);
    for(let x=-39;x<23;x+=8)torch(k,x,height+.65,-2.1);
  }
}

function keep(k:Masonry){
  const {x,z,width,depth}=hornburg;
  const gate=greatGate.x,front=greatGate.z,r=greatGate.width/2;
  const left=x-width/2,right=x+width/2;
  // Splayed curtain either side of a recessed gate passage.
  const curtain=new T.BoxGeometry(width,18,depth-3.1);
  const p=curtain.attributes.position;
  for(let i=0;i<p.count;i++)if(p.getY(i)<0)p.setX(i,p.getX(i)*1.2);
  curtain.computeVertexNormals();
  k.add(curtain,"stone",stone,x,4,z+1.55);
  for(const side of [-1,1]){
    const edge=x+side*width/2;
    for(const offset of [-10,-4,3,10]){
      const rib=prism([[-.6,-6],[3.4,-6],[1,11],[.6,13],[-.6,13]],1.7);
      if(side<0)rib.rotateY(pi);
      k.add(rib,"stone",stone,edge,0,z+offset);
      if(k.detail)k.box("stone",pale,edge+side*.45,11,z+offset,1.6,.4,2);
    }
  }
  for(const [a,b] of [[left,gate-r],[gate+r,right]]){
    k.add(shear(new T.BoxGeometry(b-a,19,3.3),0,.055),"stone",stone,(a+b)/2,3.5,front+1.12);
  }
  k.vault(gate,4,front+1.1,r,3,9,3.3);
  k.battlements(left,right,13,front+.25);
  if(k.detail){
    k.box("stone",pale,x,12.64,front-.07,width+.42,.38,.64);
    for(const side of [-1,1]){
      const jamb=gate+side*4.22;
      const spur=prism([[-.92,-5],[-.48,10.8],[.21,12.6],[.65,12.6],[.65,-5]],1.05);
      k.add(spur,"stone",stone,jamb,0,front-.65,0,0,-pi/2);
      k.box("stone",pale,jamb,10.58,front-.9,1.37,.42,1);
    }
  }
  k.box("stone",pale,left+.35,13.4,z,.72,.8,depth);
  k.box("stone",pale,right-.35,13.4,z,.72,.8,depth);
  // Clerestory over an open five-bay arcade with a wider central arch.
  const hall=35.5;
  k.box("stone",damp,hall,17,10,14,8,10);
  k.box("slate",0x454c53,hall,21.62,6.5,15,.65,18,0,-.065);
  if(k.detail){
    banner(k,left+1,14,front+.5,1.08);
    banner(k,right-1,14,front+.5);
    for(const side of [-1,1]){
      torch(k,gate+side*3.65,3.8,front-1.4);
      k.box("metal",iron,gate+side*3.65,3.85,front-1.04,.2,.22,.87);
      torch(k,hall+side*4.4,14,-1.86);
      k.box("metal",iron,hall+side*4.4,14,-1.58,.2,.22,.77);
    }
    k.battlements(gate-3.5,gate+3.5,13.14,front-1.58);
    k.box("metal",shadow,hall,16,4.93,14,6,.2);
    k.box("stone",stone,hall,20,-.55,14,2.6,2);
    k.box("stone",pale,hall,21.3,-.55,14.5,.32,2.4);
    for(let i=-2;i<=2;i++){
      const mid=hall+Math.sign(i)*(.55+2.55*Math.abs(i)),radius=i===0?1.6:1.025;
      k.vault(mid,16.25,-.55,radius,radius,2.5,1.96);
      k.arch(mid,16.25,-1.55,radius,radius,.21,.23);
      for(const side of [-1,1]){
        const px=mid+side*(radius+.125);
        k.box("stone",pale,px,15,-.55,.26,4,1.98);
        k.box("stone",pale,px,16.22,-.55,.54,.26,2.28);
        k.box("stone",stone,px,13.42,-.55,.53,.84,2.17);
        const wx=mid+side*.41;
        k.box("metal",shadow,wx,20,-1.57,.38,1.16,.12);
        k.disk("metal",shadow,wx,20.57,-1.57,.19,.12);
      }
    }
    k.arch(gate,4,front-.65,r,3,.54,.55);
    k.arch(gate,4,front-.59,r+.59,3.59,.31,.38);
    for(const s of [-1,1]){
      k.box("stone",pale,gate+s*3.34,2,front-.94,.68,4,.7);
      for(const y of [4,8.6,10.2]){
        const slit=gate+s*5.25;
        const surface=front-.53+.055*(y-3.5)-(s<0?.1:0);
        k.add(shear(new T.BoxGeometry(.2,1.18,.09),0,.055),"metal",shadow,slit,y,surface);
        k.box("metal",shadow,slit,y+.1,surface,.56,.14,.11);
        k.box("stone",pale,slit,y-.61,surface,.48,.11,.24);
      }
    }
    for(let i=0;i<16;i++){
      const dx=(i-7.5)*.375,h=4+Math.sqrt(9-dx*dx);
      k.box("wood",i%3?0xedc297:0xd4a37a,gate+dx,h/2,front+.18,.369,h,.38);
    }
    for(const side of [-1,1])for(const y of [.85,2.65,4.46]){
      k.box("metal",iron,gate+side*1.54,y,front-.08,2.74,.21,.16);
      if(k.near)for(let j=0;j<6;j++)
        k.add(new T.CylinderGeometry(.064,.064,.08,6),"metal",0x827868,gate+side*(.38+j*.46),y,front-.18,0,pi/2);
    }
    for(const s of [-1,1])k.ring("metal",iron,gate+s*.4,1.65,front-.16,.19,.05);
    // Corbelled gate crown and carved lozenge frieze.
    k.box("stone",pale,gate,12.9,front-.8,7,.5,2.4);
    for(let i=-3;i<=3;i++){
      k.box("stone",stone,gate+i,12,front-.76,.5,1.54,1.22,0,.32);
      if(k.near)k.box("stone",pale,gate+i,12.9,front-2,.31,.31,.12,pi/4);
    }
    for(let i=0;i<10;i++)k.box("stone",pale,left+.32,14,z-10+i*2.2,.79,1,1.4);
    for(let i=0;i<10;i++)k.box("stone",pale,right-.32,14,z-10+i*2.2,.79,1,1.4);
  }else{
    k.box("stone",stone,hall,17,1,14,8,6);
    k.box("metal",shadow,gate,3,front,5.8,6,.2);
  }

  const {x:tx,z:tz,radius,height}=hornburgTower;
  function shaft(y:number,h:number,base:number,top:number){
    k.add(new T.CylinderGeometry(top,base,h,8).rotateY(pi/8),"stone",stone,tx,y+h/2,tz);
  }
  shaft(-4,height+2,radius,radius);
  shaft(height-2,1.2,radius,5.05);
  shaft(height-.8,.8,5.05,5.05);
  for(let i=0;i<8;i++){
    const angle=i*pi/4;
    function radial(dist:number,y:number,w:number,h:number,d:number,kind:Finish,c:number){
      k.add(new T.BoxGeometry(w,h,d),kind,c,tx+dist*Math.sin(angle),y,tz+dist*Math.cos(angle),0,0,angle);
    }
    // Vertical piers with three sloping weatherings below the belfry.
    const reach=i%2?-.92:0;
    const fin=prism([[3,-4],[7.5+reach,-4],[7.5+reach,19],[6.3+reach,21],
      [6.3+reach,41],[5.35+reach,43],[5.35+reach,56],[3.68,59],[3,59]],i%2?1.18:2);
    k.add(fin,"stone",i%2?stone:pale,tx,0,tz,0,0,angle-pi/2);
    radial(4.19,height+.94,1.92,1.9,1.06,"stone",pale);
    if(k.detail){
      radial(4.19,height+1.91,2.1,.21,1.18,"stone",stone);
      radial(3.71,61.95,1.48,3.5,.16,"metal",shadow);
      const window=new T.CylinderGeometry(.74,.74,.18,12).rotateX(pi/2);
      k.add(window,"metal",shadow,tx+3.71*Math.sin(angle),63.7,tz+3.71*Math.cos(angle),0,0,angle);
      radial(3.82,60.12,1.95,.32,.5,"stone",pale);
      for(const y of [25,32,39,46,53]){
        const dist=(y<41?6.3:5.35)+reach;
        radial(dist,y,.39,2.45,.14,"metal",shadow);
        radial(dist,y-1.26,.66,.14,.32,"stone",pale);
      }
      for(const [dist,y] of [[7.5,19],[6.3,41],[5.35,56]])
        radial(dist+reach,y,i%2?1.38:2.22,.38,.54,"stone",pale);
    }
  }
  if(k.detail){
    banner(k,tx,height+1.35,tz-4.2,1.16);
    for(const s of [-1,1])torch(k,tx+s*2.96,height+1.97,tz-2.96);
  }
}

function ramp(k:Masonry){
  const {ramp,top,width}=causeway;
  const length=top.z-ramp.z,mid=ramp.z+length/2;
  const deck=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
    k.add(shear(new T.BoxGeometry(w,h,d),incline),"stone",c,x,y+(z-ramp.z)*incline,z);
  };
  deck(ramp.x,-.42,mid,width,1.04,length,stone);
  for(const s of [-1,1]){
    const x=ramp.x+s*(width/2-.32);
    deck(x,.77,mid,.66,1.4,length,stone);
    if(k.detail){
      deck(x-s*.49,.26,mid,.36,.36,length,pale);
      deck(x,1.4,mid,.78,.18,length,damp);
      for(let i=0;i<6;i++){
        const dz=span*(i+.42);
        deck(x,.89,ramp.z+dz,.91,1.76,1.07,stone);
        torch(k,x,1.76+dz*incline,ramp.z+dz);
      }
      for(let i=0;i<48;i++)deck(x,1.57,ramp.z+(i+.5)*length/48,.76,.19,length/48-.02,pale);
    }
  }
  // Continuous wearing surface under staggered flags, including the joints.
  deck(ramp.x,paving-.06,mid,6.14,.116,length,k.near?damp:stone);
  if(k.near){
    // Shared, skewed row boundaries keep the uneven flags tightly fitted.
    const rows=53;
    const seam=(i:number,x:number)=>i*length/rows+(i===0||i===rows?0:
      .28*Math.sin(i*2.38)+.052*x*Math.cos(i*3.7));
    for(let i=0;i<rows;i++){
      let left=-3.05;
      for(let j=0;left<3.05;j++){
        const n=noise(53*i+j),next=left+.76+n*1.22;
        const right=next>2.57?3.05:next;
        const g=new T.BoxGeometry(1,.1,1),p=g.attributes.position;
        for(let m=0;m<p.count;m++){
          const x=p.getX(m)<0?left+.014:right-.014;
          const dz=p.getZ(m)<0?seam(i,x)+.015:seam(i+1,x)-.015;
          p.setXYZ(m,x,p.getY(m)+incline*dz,dz);
        }
        g.computeVertexNormals();
        k.add(g,"stone",[0xa6a298,0xc9c5ba,0xbeb9ae,0xb6afa0][Math.floor(noise(i+j*71)*3.999)],
          ramp.x,paving-.05,ramp.z);
        left=right;
      }
    }
  }
  for(let i=0;i<6;i++){
    const dz=span*(i+.5),z=ramp.z+dz,y=dz*incline-5.2;
    k.vault(ramp.x,y,z,span/2-.74,3.67,4.28,7.46,true);
    if(k.detail)for(const s of [-1,1])
      k.arch(ramp.x+s*3.73,y,z,span/2-.74,3.67,.51,.44,true);
  }
}

function dike(k:Masonry){
  const {z}=helmsDike;
  for(const [a,b] of dikeBanks){
    const nx=Math.ceil((b-a)/(k.near?.64:k.detail?1.3:4)),nz=k.near?26:k.detail?12:4;
    const mesh=new T.PlaneGeometry(1,1,nx,nz),p=mesh.attributes.position;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const x=a+(b-a)*i/nx,t=2*j/nz-1,v=z+t*(t<0?14:10);
      // Coarse terrain triangles can bridge the concave stream banks.
      const rim=i===0 || i===nx || j===0 || j===nz;
      p.setXYZ(j*(nx+1)+i,x,dikeSurface(x,v)-(rim?3:0),v);
    }
    mesh.computeVertexNormals();
    k.add(mesh,"turf",0x747069,0,0,0);
    if(k.detail)mesh.setAttribute("color",new T.BufferAttribute(new Float32Array(p.count*4),4));
    const {color,uv}=mesh.attributes;
    for(let m=0;m<p.count;m++){
      const x=p.getX(m),v=p.getZ(m);
      // Continuous mapping across changes in slope, including the crest.
      uv.setXY(m,x*.21,v*.21);
      const relief=dikeRelief(x,v),turf=Math.max(0,relief)*.4;
      if(k.detail)color.setW(m,T.MathUtils.smoothstep(relief,-.08,.84));
      const tone=.18+.037*Math.sin(x*.52+v*.8)+.033*noise(m);
      color.setXYZ(m,tone,tone*(1+.055*turf),tone*(1-.17*turf));
    }
    if(!k.detail)continue;
    for(let i=0;i<(b-a-7)*(k.near?.94:.29);i++){
      const x=a+3.5+(b-a-7)*noise(i+a);
      const v=z-1.2-5*noise(i+6);
      if(dikeRelief(x,v)<.5 || (x>0 && x<20))continue;
      const r=.21+.53*noise(i+3);
      k.crag(x,dikeSurface(x,v)-r*.29,v,r*1.19,r,r*.91,i);
      if(k.near){
        const u=x+r*1.3,w=v-.35;
        k.crag(u,dikeSurface(u,w)-r*.12,w,r*.55,r*.46,r*.52,i+1);
      }
      for(let j=0;j<(k.near?6:3);j++){
        const u=x+.53*Math.sin(j*2),w=z+1.8*Math.sin(i*4)+.4*Math.cos(j*2);
        const h=.12+.35*noise(i*7+j);
        k.add(new T.ConeGeometry(.06+h*.17,h+.14,4),"metal",j%2?0x78704e:0x545a39,
          u,dikeSurface(u,w)+h*.29,w,.63*Math.sin(i+j),.4*Math.cos(j));
      }
    }
  }
}

function caves(k:Masonry){
  const {x,z,width}=glitteringCaves;
  // Continuous fractured rock from the cliff face through the lip and
  // into the throat. Each successive ring narrows and darkens inward.
  const n=k.near?36:k.detail?22:10;
  let previous:T.Vector3[]=[];
  const rings=[
    [22,26,14,0x47494d],[16,20,4,0x555658],[12,15,.6,0x626264],
    [width*.94,12,-2.8,0x87847e],[width*.85,11,.2,0x686d71],
    [7.6,9,3.4,0x47505c],[6,7.6,5.4,0x253142]
  ];
  for(const [w,h,depth,color] of rings){
    const ring:T.Vector3[]=[],vertices:number[]=[];
    for(let i=0;i<=n;i++){
      const a=i*pi/n,r=.96+.08*noise(i*37+h)+.047*Math.sin(5*a+h*.22);
      const v=new T.Vector3(-w*r*Math.cos(a),-2+(h+2)*r*Math.pow(Math.sin(a),.69),depth+noise(i+h)*1.3);
      ring.push(v);
      if(previous.length && i){
        const a=previous[i-1],b=previous[i],c=ring[i-1];
        for(const point of [a,b,c,b,v,c])vertices.push(point.x,point.y,point.z);
      }
    }
    if(vertices.length){
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
      g.setAttribute("uv",new T.BufferAttribute(new Float32Array(vertices.length/3*2),2));
      g.computeVertexNormals();
      k.add(g,"moss",color,x,0,z);
    }
    previous=ring;
  }
  k.add(prism([[-7,-2],[-7,6],[0,9],[7,7],[7,-2]],.4),"metal",0x090f18,x,0,z+6.8);
  if(!k.detail)return;
  // Overlapping spurs conceal the terrain blend and break the arch silhouette.
  for(let i=0;i<24;i++){
    const side=i%2?1:-1,u=12+noise(i+6)*7;
    k.crag(x+side*u,3+noise(i+8)*7,z+noise(i+17)*8-1,
      2.6+noise(i)*2,5+noise(i+4)*8,3+noise(i+3)*2,i);
  }
  for(let i=-5;i<=5;i++)
    k.crag(x+i*1.8,16+noise(i+2)*3,z+1,2.8,3+noise(i+13)*2,3.6,i);
  for(let i=0;i<18;i++){
    const s=i%2?1:-1;
    k.crag(x+s*(9+noise(i)*5),-.38,z+noise(i+7)*5-3,1.6,1+noise(i+4)*3,1.8,i);
  }
  // Faceted quartz fans on the inner ledges, with pale caps catching light.
  for(let i=0;i<(k.near?48:18);i++){
    const side=i%2?1:-1,j=noise(i+4),h=1.2+j*3.5;
    const px=x+side*(3.3+noise(i)*2.6),pz=z+.3+4.4*noise(i+1);
    const tilt=side*(.04+.42*noise(i+12)),r=.19+j*.28;
    const v=new T.Vector3(-Math.sin(tilt),Math.cos(tilt),0);
    k.add(new T.CylinderGeometry(r*.86,r,h,5),"glass",i%3?0x597485:0x989da0,
      px+v.x*h*.5,v.y*h*.5-.25,pz,tilt);
    k.add(new T.ConeGeometry(r*.86,r*1.9,5),"glass",i%3?0xb8e0e7:0xfff3dd,
      px+v.x*(h+r*.95),v.y*(h+r*.95)-.25,pz,tilt);
  }
}

const cache=new Map<string,T.Group>();
export function helmsTier(id:string,lod:number){
  const key=id+"/"+lod;
  let proto=cache.get(key);
  if(!proto){
    const site=helmsSite(id)!;
    const k=new Masonry(lod);
    switch(id){
      case "helms-wall":wall(k);break;
      case "helms-hornburg":keep(k);break;
      case "helms-causeway":ramp(k);break;
      case "helms-dike":dike(k);break;
      case "helms-caves":caves(k);break;
    }
    proto=k.finish();
    for(const child of proto.children){
      if(child instanceof T.Mesh && child.material===earth)child.castShadow=false;
      if(child instanceof T.Mesh && child.material===ashlar){
        if(id==="helms-wall")child.material=wallStone;
        if(id==="helms-hornburg")child.material=keepStone;
      }
    }
    proto.position.set(-site.x,0,-site.z);
    for(const child of proto.children)if(child.userData.shireEmissive==="lantern"){
      child.castShadow=false;
      child.userData.torch=true;
      for(const source of child.userData.sources){
        source.x-=site.x;
        source.z-=site.z;
      }
    }
    cache.set(key,proto);
  }
  return proto.clone();
}

export function helmsDeepModel(id:string){
  const root=new T.Group();
  root.userData.rayRadius=helmsSite(id)!.radius;
  const shafts=helmsPosts(id),{width,height,depth}=shafts[0];
  const supports=shafts.map(p=>new T.Matrix4().makeScale(p.width/width,p.height/height,p.depth/depth).setPosition(p.x,p.y,p.z));
  const cave=id==="helms-caves";
  const bank=id==="helms-dike";
  const block=cave?new T.IcosahedronGeometry(1).scale(width*.73,height*.68,depth*.76)
    :bank?new T.BoxGeometry(width,height,depth).rotateZ(.11).rotateY(.38)
    :new T.BoxGeometry(width,height,depth);
  project(block,cave?"moss":"stone");

  block.setAttribute("color",new T.BufferAttribute(new Float32Array(block.attributes.position.count*3).fill((cave||bank) ? .12 : .62),3));
  const posts=new T.InstancedMesh(block,distant,supports.length);
  posts.castShadow=posts.receiveShadow=true;
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach((matrix,i)=>{
      if(!(mask & (1<<i)))posts.setMatrixAt(posts.count++,matrix);
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  let level:T.Group|undefined,current=-2;
  function tick(_:number,_time:number,x:number,z:number){
    const distance=Math.hypot(root.position.x-x,root.position.z-z);
    const lod=stableRangeLod(distance,helmsRanges,current,12);
    if(current===lod)return;
    current=lod;
    if(level)root.remove(level);
    root.userData.shirePanes=[];
    root.visible=lod>=0;
    if(root.visible){
      posts.material=cave||bank?rock:lod===2?distantPiers:ashlar;
      level=helmsTier(id,lod);
      root.add(level);
      root.userData.shirePanes=level.children.filter(o=>o.userData.torch);
    }
  }
  return {root,tick};
}

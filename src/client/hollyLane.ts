import * as T from "three";

const snow=0xe9eeff, ivory=0xffefd1, trim=0x234037, brass=0xc68b45, red=0xb41927;
const bare=0x49302a, slate=0x302934, fir=0x143727, gold=0xffc466;
const V=T.Vector3;
const cube=new T.BoxGeometry(), orb=new T.SphereGeometry(1,6,4);
const rod=new T.CylinderGeometry(1,1,1,6,1,false), spike=new T.CylinderGeometry(.05,1,1,6);
// Match duplicated UV seams and pole vertices exactly, including cap rims.
for(const shape of [rod,spike,orb]){
  const xyz=shape.attributes.position.array;
  for(let i=0;i<xyz.length;i++)if(Math.abs(xyz[i])<1e-10)xyz[i]=0;
}
const eye={value:new T.Vector2()};
const nearEnd=28, midEnd=72;
const up=new V(0,1,0);
const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.83,envMapIntensity:.28});
// Both eyes and the directional shadow pass use the same player-relative
// distance as the CPU, including after a floating-origin shift.
const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
const morph: T.Material["onBeforeCompile"]=shader=>{
  shader.uniforms.laneEye=eye;
  shader.vertexShader="attribute vec4 collapseTo; uniform vec2 laneEye;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>",`#include <begin_vertex>
      float laneDistance=distance(laneEye,modelMatrix[3].xz);
      if(collapseTo.w>0.) transformed=mix(position,collapseTo.xyz,smoothstep(collapseTo.w*.64,collapseTo.w,laneDistance));`);
};
depth.onBeforeCompile=morph;
// Warm reflected light is baked per vertex so the street needs no bank of
// real-time point lights. The mesh and its glow move together when grabbed.
material.onBeforeCompile=(shader,renderer)=>{
  morph(shader,renderer);
  const varying="varying float amber; varying vec3 lanePosition;\n";
  shader.vertexShader=varying+"attribute float warmth;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>","#include <begin_vertex>\n amber=warmth; lanePosition=position;");
  shader.fragmentShader=varying+shader.fragmentShader.replace(
    "#include <emissivemap_fragment>",`#include <emissivemap_fragment>
      // Keep grain attached to the object when it is carried or turned.
      vec3 p=lanePosition;
      float grain=sin(p.x*86.+p.z*67.+sin(8.*p.y+2.*sin(p.z*11.)));
      float plank=sin(136.*p.y+2.*sin(p.x*3.+p.z*5.));
      float frost=smoothstep(.68,.95,diffuseColor.b);
      float detail=1.-smoothstep(.012,.06,length(fwidth(p)));
      float finish=mix(grain,plank,smoothstep(.12,.36,diffuseColor.r));
      diffuseColor.rgb*=1.+detail*mix(.12*finish,.035*grain*plank,frost);
      totalEmissiveRadiance+=amber*vec3(1.,.42,.105)*(diffuseColor.rgb+.055);`);
};
const levels=new WeakMap<T.BufferGeometry,T.BufferGeometry[]>();
const luminous=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide});
const twinkle={value:0};
const lights=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{clock:twinkle,laneEye:eye},
  vertexShader:`
    uniform float clock; uniform vec2 laneEye;
    attribute float size;
    varying float power;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(size*185./max(.3,-eye.z),3.,100.);
      power=.84+.16*sin(clock*1.7+dot(position,vec3(27.,48.,32.)));
      power*=1.-smoothstep(28.,54.,distance(laneEye,modelMatrix[3].xz));
    }`,
  fragmentShader:`
    varying float power;
    void main(){
      vec2 d=gl_PointCoord-.5;
      float r=length(d)*2.;
      float halo=max(0.,1.-r);
      vec3 rgb=vec3(1.,.34,.065)*halo*halo*.55+vec3(1.,.85,.47)*(1.-smoothstep(.035,.20,r))*1.7;
      gl_FragColor=vec4(rgb,power);
    }`
});
const spill=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
  uniforms:{laneEye:eye},
  vertexShader:`uniform vec2 laneEye; varying float intensity; varying vec2 p;void main(){
    intensity=1.-smoothstep(16.,24.,distance(laneEye,modelMatrix[3].xz));p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying float intensity; varying vec2 p;void main(){float a=max(0.,1.-length(p)*2.);gl_FragColor=vec4(1.,.39,.09,.65*a*a*intensity);}`
});
const plane=new T.PlaneGeometry();

// Bake the small pieces into indexed vertex-colour buffers. Each reusable
// model shares its buffers with all its copies, including the mall displays.
class Batch {
  coarse:number[]=[]; skyline:number[]=[]; targets:number[]=[];
  positions:number[]=[]; normals:number[]=[]; colors:number[]=[]; indices:number[]=[];
  add(geo:T.BufferGeometry,p:T.Vector3,s:T.Vector3,q:T.Quaternion,color:number) {
    const base=this.positions.length/3,v=new V(),c=new T.Color(color);
    const {position,normal}=geo.attributes;
    // Only reduce decoration. Long thin pieces contract onto their own
    // centreline so twigs and trim stay attached throughout the transition.
    const longest=Math.max(s.x,s.y,s.z);
    const keep=geo===cube ? longest>.45 : geo===orb ? s.x>.21 : s.x>.094 || s.y>2;
    const landmark=geo===cube ? longest>2 || (longest>1 && Math.min(s.x,s.y,s.z)>.12)
      : geo===orb ? s.x>.4 : (s.x>=.145 && s.y>.35) || s.y>2;
    const limit=landmark ? 0 : keep ? midEnd : nearEnd;
    const axis=geo===orb ? new V() : geo===cube && s.x===longest ? new V(s.x,0,0)
      : geo===cube && s.z===longest ? new V(0,0,s.z) : new V(0,s.y,0);
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).multiply(axis).applyQuaternion(q).add(p);
      this.targets.push(v.x,v.y,v.z,limit);
      v.fromBufferAttribute(position,i).multiply(s).applyQuaternion(q).add(p);
      this.positions.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i).divide(s).applyQuaternion(q).normalize();
      this.normals.push(v.x,v.y,v.z);
      this.colors.push(c.r,c.g,c.b);
    }
    const index=geo.index!;

    for(let i=0;i<index.count;i++){
      this.indices.push(base+index.getX(i));
      if(landmark)this.skyline.push(base+index.getX(i));
      if(keep)this.coarse.push(base+index.getX(i));
    }
  }
  finish(root:T.Group,mat:T.Material,kind:string){
    if (!this.positions.length) return;
    const g=new T.BufferGeometry();
    for(const [name,data] of [["position",this.positions],["normal",this.normals],["color",this.colors]] as const)
      g.setAttribute(name,new T.Float32BufferAttribute(data,3));
    g.setIndex(this.indices);
    if(mat===material){
      const warmth=[];
      for(let i=0;i<this.positions.length;i+=3){
        const x=this.positions[i],y=this.positions[i+1],z=this.positions[i+2];
        let light=.006;
        // Confine the café glow to the shopfront and interior furniture.
        if(kind==="shop" && y<3.14 && Math.abs(x)<3.45 && z<3.35)
          light+=.68/(1+.12*(z+2.6)**2);
        if(kind==="maple" || kind==="elm")light+=(kind==="maple"?.36:.12)*(.65+.35*Math.sin(x*8+y*6+z*3));
        if(kind==="fence") light+=.84/(1+6*(y*y+(Math.abs(z)-1)**2));
        if(kind==="spruce")light+=.24;
        if(kind==="lamp")light+=.54/(1+(y-3)**2);
        if(["shop","porch","inn","chapel"].includes(kind)) {
          light+=.69/(1+2*((y-2.7)**2+(z+3.7)**2));
          light+=.39/(1+3*(Math.abs(x)-3.5)**2+1.8*(y-1.6)**2);
        }
        warmth.push(light);
      }
      g.setAttribute("warmth",new T.Float32BufferAttribute(warmth,1));
      g.setAttribute("collapseTo",new T.Float32BufferAttribute(this.targets,4));
      // Switch index buffers only after every omitted triangle has zero area.
      const variants=[g,...[this.coarse,this.skyline].map(indices=>{
        const reduced=new T.BufferGeometry();
        for(const [key,attr] of Object.entries(g.attributes))reduced.setAttribute(key,attr);
        reduced.setIndex(indices);
        return reduced;
      })];
      for(const variant of variants)levels.set(variant,variants);
    }
    const mesh=new T.Mesh(g,mat);
    mesh.castShadow=mesh.receiveShadow=mat===material;
    root.add(mesh);
  }
}

class Workshop {
  root=new T.Group();
  solid=new Batch(); glow=new Batch();
  bulbs:number[]=[]; sizes:number[]=[];
  seed=73;
  random(){this.seed=Math.imul(1664525,this.seed)+1013904223|0;return (this.seed>>>0)/4294967296;}
  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,angle=0,lit=false){
    (lit?this.glow:this.solid).add(cube,new V(x,y,z),new V(w,h,d),new T.Quaternion().setFromAxisAngle(new V(0,0,1),angle),c);
  }
  ball(x:number,y:number,z:number,w:number,h:number,d:number,c:number,lit=false){
    (lit?this.glow:this.solid).add(orb,new V(x,y,z),new V(w,h,d),new T.Quaternion(),c);
  }
  branch(a:T.Vector3,b:T.Vector3,r:number,c:number,taper=false){
    const v=b.clone().sub(a);
    this.solid.add(taper?spike:rod,a.clone().lerp(b,.5),new V(r,v.length()+.025,r),new T.Quaternion().setFromUnitVectors(up,v.normalize()),c);
  }
  light(x:number,y:number,z:number,k=1){this.bulbs.push(x,y,z);this.sizes.push(k);}
  pool(x:number,z:number,w:number,d:number) {
    const m=new T.Mesh(plane,spill);
    m.rotation.x=-Math.PI/2;m.position.set(x,.035,z);m.scale.set(w,d,1);
    m.raycast=()=>{};this.root.add(m);
  }
  bow(x:number,y:number,z:number,s:number) {
    for(const a of [-1,1]){
      this.ball(x+a*s*.38,y+.05*s,z,.39*s,.27*s,.16*s,red);
      this.box(x+a*.24*s,y-.4*s,z,.21*s,.88*s,.065*s,red,a*.37);
    }
    this.ball(x,y,z-.08*s,.18*s,.18*s,.18*s,0xde2830);
  }
  wreath(x:number,y:number,z:number,r:number) {
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12,u=x+r*Math.sin(a),v=y+r*Math.cos(a);
      this.ball(u,v,z,r*.29,r*.33,r*.27,i%2?fir:0x305337);
      if(i%3===0)this.ball(u,v,z-r*.23,r*.11,r*.11,r*.11,red);
      else this.light(u,v,z-r*.27,.43);
    }
    this.bow(x,y+r*.82,z-r*.3,r*.85);
  }
  finish(kind:string){
    this.solid.finish(this.root,material,kind);this.glow.finish(this.root,luminous,kind);
    if(this.bulbs.length){
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.Float32BufferAttribute(this.bulbs,3));
      g.setAttribute("size",new T.Float32BufferAttribute(this.sizes,1));
      const points=new T.Points(g,lights);
      points.raycast=()=>{};this.root.add(points);
    }
    return this.root;
  }
}

function maple(b:Workshop,lit:boolean) {
  b.seed=lit?471:37;
  const trunk=[new V(0,-.25,0),new V(.17,1.7,.1),new V(.03,3.42,0)];
  for(let i=0;i<2;i++)b.branch(trunk[i],trunk[i+1],.43-i*.06,bare);
  // Overlap the changing trunk axes at the elbow and the crown.
  b.ball(.17,1.7,.1,.414,.414,.414,bare);
  b.ball(.03,3.42,0,.368,.368,.368,bare);
  for(let i=0;i<7;i++){
    const a=i*Math.PI*2/7;
    b.branch(new V(Math.cos(a)*.81,.05,Math.sin(a)*.81),new V(.19,1.27,0),.17,bare,true);
  }
  for(let i=0;i<(lit?162:35);i++){
    const t=i/(lit?162:35),a=t*81,p=trunk[t<.5?0:1].clone().lerp(trunk[t<.5?1:2],(t*2)%1);
    b.light(p.x+Math.sin(a)*(.48-.08*t),p.y,p.z+Math.cos(a)*(.48-.08*t),.6+b.random()*.64);
  }
  function fork(start:T.Vector3,az:number,length:number,r:number,rise:number,depth:number) {
    let last=start;
    const n=depth===0?2:4;
    for(let j=1;j<=n;j++){
      const t=j/n, y=rise*t+Math.sin(Math.PI*t)*.17;
      const end=start.clone().add(new V(Math.cos(az)*t,y,Math.sin(az)*t).multiplyScalar(length));
      end.x+=(b.random()-.5)*.24;end.z+=(b.random()-.5)*.24;
      const w=r*(1-.48*t);
      b.branch(last,end,w,bare,depth===0 && j===n);
      if(depth>0){
        const lift=new V(0,w*.93+.04,0);
        b.branch(last.clone().add(lift),end.clone().add(lift),w*.96+.047,snow);
        b.ball(end.x,end.y+w,end.z,w+.06,w+.086,w+.06,snow);
      }
      const count=depth===0?1:lit?14:4;
      for(let k=0;k<count;k++){
        const p=last.clone().lerp(end,k/count);
        const a=(k+j*count)*1.37;
        b.light(p.x+(w+.024)*Math.sin(a),p.y-.024+Math.cos(a)*w,p.z+(w+.024)*Math.cos(a),.35+b.random()*(lit?.92:.48));
      }
      if(depth>0 && j>=n-1)fork(end,az+(j===n?.54:-.77)+.48*(b.random()-.5),length*.72,w*.68,rise*.37+.81*b.random()-.38,depth-1);
      last=end;
    }
  }
  for(let i=0;i<7;i++)fork(trunk[2],i*2.4,2.22+b.random()*.96,.19+i*.009,.58+(i%3)*.6,2);
  // Heavy cantilevered limbs reach across the lane and droop at the tips.
  if(lit)for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.09;
    fork(new V(.03,3.4,0),a,3.3,.16,.47,2);
  }
  b.ball(0,.05,0,1.07,.34,.94,snow);
  if(lit)b.pool(0,0,5,5);
}

function lantern(b:Workshop,x:number,y:number,z:number,s:number) {
  b.box(x,y+.23*s,z,.25*s,.41*s,.25*s,0xffba51,0,true);
  for(const i of [-1,1]) for(const j of [-1,1])b.box(x+i*.14*s,y+.23*s,z+j*.14*s,.027*s,.46*s,.027*s,slate);
  b.box(x,y,z,.33*s,.06*s,.33*s,slate);
  b.box(x,y+.46*s,z,.37*s,.06*s,.37*s,slate);
  b.branch(new V(x,y+.48*s,z),new V(x,y+.67*s,z),.24*s,slate,true);
  b.ball(x,y+.67*s,z,.045*s,.066*s,.045*s,brass);
  b.light(x,y+.25*s,z-.14*s,3.1*s);
  b.light(x,y+.25*s,z+.14*s,3.1*s);
}

function fence(b:Workshop) {
  for(const z of [-2,0,2]){
    b.box(0,.64,z,.22,1.35,.22,ivory);
    b.box(0,1.32,z,.31,.1,.31,ivory);
    b.ball(0,1.42,z,.22,.16,.22,snow);
  }
  for(const y of [.27,1.01])b.box(0,y,0,.14,.14,4,ivory);
  for(let i=0;i<19;i++)b.box(0,.58,-1.89+i*.21,.078,1.05,.135,ivory);
  for(let i=0;i<46;i++){
    const z=i*4/46-2,y=1.19+.14*Math.cos(Math.PI*z);
    b.ball(-.112,y,z,.23,.19,.17,i%3?fir:0x244a30);
    const stem=new V(-.19,y,z),tip=new V(-.32-b.random()*.18,y-.22-b.random()*.26,z+.15);
    b.branch(stem,tip,.096,fir,true);
    for(const side of [-1,1]){
      const twig=stem.clone().lerp(tip,.4);
      b.branch(twig,new V(tip.x-.05,tip.y+.085,tip.z+side*.13),.037,side===1?0x305037:0x203c25,true);
    }
    if(i%2===0)b.ball(-.07,y+.14,z,.24,.14+b.random()*.09,.24,snow);
    b.light(-.36,y-.065,z,.5+b.random()*.36);
  }
  for(const z of [-1.94,0]){
    for(const a of [-1,1]){
      b.ball(-.37,1.28,z+a*.14,.08,.14,.16,red);
      b.box(-.37,1.07,z+a*.075,.06,.41,.095,red,a*.14);
    }
    b.ball(-.42,1.27,z,.082,.082,.082,red);
  }
  for(const z of [-1,1]){
    lantern(b,-.57,.12,z,.71); b.pool(-.62,z,2.6,2.6);
    b.ball(-.2,-.04,z,.54,.21,1.08,snow);
    b.ball(.52,.13,z,.61,.64,.99,fir);
    b.ball(.52,.55,z,.63,.39,1.04,snow);
  }
}

function sign(b:Workshop){
  const canvas=document.createElement("canvas");
  canvas.width=768;canvas.height=178;
  const c=canvas.getContext("2d")!;
  c.fillStyle="#183429";c.fillRect(0,0,768,178);
  c.strokeStyle="#daa85e";c.lineWidth=6;c.strokeRect(8,8,752,162);
  c.fillStyle="#ffe0a5";c.textAlign="center";c.font="bold 65px Georgia,serif";
  c.fillText("HOLLY LANE",384,85);
  c.font="38px Georgia,serif";c.fillText("•   C O F F E E   •",384,142);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const plaque=new T.Mesh(new T.PlaneGeometry(2.32,.54),new T.MeshBasicMaterial({map,toneMapped:false}));
  plaque.rotation.y=Math.PI;plaque.position.set(0,2.87,-3.75);b.root.add(plaque);
}

function cottage(b:Workshop,kind:string){
  const shop=kind==="shop",chapel=kind==="chapel",inn=kind==="inn";
  const wall=inn?0xcba388:0xeee0c9, frame=inn?0x552626:trim;
  const pitch=chapel?.52:.81, eave=chapel?5.9:shop?3.46:5.1;
  const peak=eave+3.5*pitch;
  const front=-3.5;
  function window(x:number,y:number,h:number,w:number,side=0){
    // The same sash can sit on the end wall or either long wall.
    function panel(u:number,v:number,depth:number,width:number,height:number,d:number,color:number,lit=false){
      if(side)b.box(side*(3.51+depth),y+v,x+u,d,height,width,color,0,lit);
      else b.box(x+u,y+v,front-depth,width,height,d,color,0,lit);
    }
    panel(0,0,.07,w+.18,h+.21,.11,frame);
    for(let i=0;i<4;i++){
      panel(0,(i-1.5)*h/4,.135,w,h/4,.044,[0xffad44,0xffc668,0xffce81,0xf99a39][i],true);
    }
    for(const f of [-1,0,1])panel(f*w*.49,0,.18,.05,h,.048,frame);
    for(const f of [-1,0,1])panel(0,h*f/4,.18,w,.045,.045,frame);
    panel(0,-h*.5-.1,.12,w+.4,.105,.3,ivory);
    panel(0,-h*.5-.025,.17,w+.36,.065,.26,snow);
    if(side)b.light(side*3.78,y+.25,x,1.62);
    else b.light(x,y+.25,front-.25,2.15);
    if(chapel){
      for(let i=0;i<=10;i++){
        const a=i*Math.PI/10;
        panel(Math.cos(a)*w*.52,h/2+Math.sin(a)*w*.52,.1,.19,.18,.19,ivory);
      }
    }
  }
  b.box(0,.025,0,7.24,.26,7.25,slate);
  b.box(0,.165,0,6.98,.08,7,0xa5734e);
  b.box(0,eave/2,3.48,7,eave,.17,wall);
  for(const a of [-1,1]){
    b.box(a*3.46,eave/2,0,.16,eave,7,wall);
    b.box(a*3.47,eave/2,-3.48,.24,eave,.25,ivory);
    for(const z of [-2.12,0,2.12]){
      window(z,chapel?3:1.64,chapel?3.6:1.62,.92,a);
      if(!shop && !chapel)window(z,3.96,1.54,.92,a);
    }
  }
  // Clapboards and deep white bargeboards continue up the two gables.
  if(!shop)b.box(0,eave*.5,front,7,eave,.17,wall);
  for(let y=.22;y<peak;y+=.17){
    const w=7-2*Math.max(0,y-eave)/pitch;
    if(w<.05)continue;
    if(!shop||y>3.05)b.box(0,y,front-.055,w,.165,.105,wall);
    if(y>eave)b.box(0,y,3.49,w,.18,.17,wall);
  }
  for(const a of [-1,1]){
    const half=1.94;
    const slope=-a*Math.atan(pitch),span=half*2*Math.hypot(1,pitch);
    b.box(a*half,peak-half*pitch,0,span,.26,7.92,slate,slope);
    b.box(a*half,peak-half*pitch+.19,0,span,.26,7.96,snow,slope);
    b.box(a*half,peak-half*pitch-.04,-3.98,span,.24,.145,ivory,slope);
    for(let j=0;j<29;j++){
      const u=j*3.85/29;
      b.light(a*u,peak-u*pitch-.16,-4.08,.74);
      b.light(a*3.9,eave-.34,-3.9+j*.276,.74);
      if(j%2===0)b.ball(a*3.78,eave+.023,-3.78+j*.27,.23,.14+b.random()*.13,.32,snow);
    }
  }
  b.box(0,peak+.18,0,.28,.28,8,snow);
  if(!chapel){
    b.box(1.92,peak-.52,1.67,.85,2.86,.91,0x674135);
    b.box(1.92,peak+.9,1.67,1.03,.21,1.08,slate);
    b.ball(1.92,peak+1.04,1.67,.62,.16,.62,snow);
  }
  if(shop){
    for(const x of [-3.29,-.82,.82,3.29]){
      b.box(x,1.66,front,.36,3.08,.31,wall);
      b.box(x,1.65,front-.17,.16,3.04,.1,ivory);
      b.wreath(x,2.07,front-.34,.32);
    }
    for(const a of [-1,1]){
      const x=a*2.05;
      b.box(x,.43,front,2.23,.66,.23,wall);
      b.box(x,.8,front-.08,2.32,.11,.37,frame);
      b.box(x,2.83,front,2.28,.51,.27,frame);
      for(const u of [-1,0,1])b.box(x+u*1.03,1.74,front,.069,1.91,.19,frame);
      b.box(x,2.34,front,2.2,.066,.15,frame);
      // Real tables, mugs and stools can be seen from either side of the windows.
      for(const t of [-1,1]){
        const z=t*1.15-.82;
        b.box(a*2.15,.99,z,1.36,.11,.85,0x9c5b32);
        b.box(a*2.15,.57,z,.19,.77,.19,brass);
        b.branch(new V(a*2.1,1.04,z),new V(a*2.1,1.19,z),.088,ivory);
        for(const side of [-1,1]){
          b.box(a*2.15,.48,z+side*.63,.085,.55,.085,frame);
          b.box(a*2.15,.748,z+side*.63,.54,.11,.43,0x99352c);
        }
      }
      window(a*.92,4.02,1.36,.68);
    }
    for (const side of [-1,1]){
      b.box(3.35*side,1.64,0,.045,2.76,6.9,0xb67040,0,true);
      for(const t of [-2,-.5,1]){
        b.box(3.28*side,1.8,t,.07,.81,.66,frame);
        b.box(3.22*side,1.8,t,.04,.66,.54,0xffcf80,0,true);
      }
      b.box(1.21*side,1.28,-3,.06,2.36,1.17,frame);
      b.box(1.21*side,1.72,-3,.08,1.32,.94,0xe7a75e,0,true);
      b.ball(1.12*side,1.04,-3.4,.068,.068,.068,brass);
    }
    window(0,4.16,1.68,.9);
    b.wreath(0,5.57,-3.76,.43);
    b.box(0,2.99,front,7,.39,.36,wall);
    b.box(0,3.18,front-.14,7.38,.16,.6,ivory);
    b.box(0,3.32,front-.14,7.43,.13,.59,snow);
    b.box(0,.09,-3.87,1.97,.2,.79,slate);
    b.box(0,.03,-4.33,2.15,.09,.31,snow);
    b.box(0,1.69,3.34,6.88,3.2,.065,0xffb05a,0,true);
    b.box(0,3.05,0,7,.12,7,0xe6a766,0,true);
    for(let i=0;i<13;i++){
      const x=i*.42-2.52;
      b.box(x,.71,1.15,.38,.93,.06,i%2?0x93522d:0x7e4122);
      b.box(x,.99,1.1,.29,.06,.055,brass);
    }
    b.box(0,.7,1.62,5,1.01,.82,0x72412f);
    b.box(0,1.25,1.62,5.28,.12,1,0x38251e);
    b.box(1.08,1.61,1.65,1.16,.6,.58,0x352d29);
    for(const x of [.8,1.34]){
      b.ball(x,1.68,1.34,.12,.12,.05,brass);
      b.box(x,1.49,1.17,.052,.06,.37,brass);
    }
    for(const h of [1.56,2.13]){
      b.box(0,h,3,6,.077,.51,0x583025);
      for(let j=0;j<17;j++){
        const x=-2.65+j*.33;
        b.box(x,h+.18,3,.21,.31,.23,[red,fir,ivory,brass][j%4]);
        b.box(x,h+.35,3,.23,.05,.26,brass);
      }
    }
    for(const x of [-2.43,-1.36,0,1.36,2.43]){
      b.box(x,2.72,-2.56,.029,.65,.029,brass);
      b.ball(x,2.41,-2.56,.15,.13,.15,0xffdd82,true);
      b.light(x,2.37,-2.77,1.9);
    }
    for(let i=0;i<34;i++){
      const x=-1.48+i*.09;
      const y=3.31+.28*Math.cos(x*1.25);
      b.ball(x,y,-3.98,.125,.13,.11,i%2?fir:0x235838);
      b.light(x,y,-4.12,.9);
    }
    b.bow(0,3.55,-4.13,.42);
    b.pool(0,-3.64,9,6);
    sign(b);
  } else {
    for(const a of [-1,1]){
      window(a*2.17,chapel?2.69:1.63,chapel?2.85:1.66,1.12);
      if(!chapel)window(a*2.17,3.98,1.52,1);
      b.box(a*2.94,1.43,-4.85,.21,2.88,.21,ivory);
      b.box(a*1.23,1.43,-4.85,.18,2.86,.18,ivory);
      lantern(b,a*1.01,1.84,-3.87,.78);
    }
    b.box(0,1.25,-3.69,1.59,2.52,.2,frame);
    b.box(0,1.85,-3.81,1.2,.81,.07,0xffbe6a,0,true);
    b.wreath(0,1.48,-3.97,.43);
    b.box(0,.1,-4.4,6.9,.25,2.08,ivory);
    b.box(0,2.91,-4.34,7.21,.25,1.98,slate);
    b.box(0,3.12,-4.34,7.29,.23,2.04,snow);
    for(let i=0;i<42;i++)b.light(i*.17-3.5,2.76,-5.36,.82);
    if(chapel){
      b.box(0,peak+.54,-1.72,2.22,2.44,2.22,ivory);
      for(const a of [-1,1]){
        b.box(0,peak+.63,-1.72+a*1.13,1.24,1.49,.08,frame);
        b.box(1.13*a,peak+.63,-1.72,.08,1.49,1.24,frame);
      }
      b.box(0,peak+1.79,-1.72,2.63,.18,2.63,snow);
      b.branch(new V(0,peak+1.85,-1.72),new V(0,peak+5.12,-1.72),1.42,slate,true);
      b.ball(0,peak+5.18,-1.72,.19,.2,.19,brass);
      b.wreath(0,4.59,-3.81,.87);
    }else b.wreath(0,eave+.82,-3.76,.58);
    b.pool(0,-4.8,7,4);
  }
}

function spruce(b:Workshop){
  for(let j=0;j<7;j++){
    const y=.47+j*.42,r=1.14-j*.137;
    b.branch(new V(0,y,0),new V(0,y+1.17,0),r,fir,true);
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8+j*.41,x=Math.cos(a)*r,z=Math.sin(a)*r;
      b.branch(new V(x*.85,y+.05,z*.85),new V(x*1.07,y-.08,z*1.07),.145,0x265234,true);
      if(i%3===0)b.ball(.87*x,y+.147,.87*z,.18,.092,.18,snow);
      if(i%2===0)b.ball(x,y,z,.087,.1,.087,(i+j)%3?red:brass);
      b.light(x,y+.07,z,1.14);
      b.light(x*.83,y+.25,z*.83,.68);
    }
  }
  for(let i=0;i<5;i++) {
    const a=i*Math.PI*.4;
    b.box(.12*Math.sin(a),4.17+.12*Math.cos(a),0,.097,.33,.09,0xffde80,-a,true);
  }
  b.light(0,4.18,-.09,3.5);
  for(let i=0;i<9;i++){
    const a=i*.71,x=Math.cos(a)*1.17,z=Math.sin(a)*1.17,h=.26+b.random()*.32;
    b.box(x,h/2,z,.48,h,.44,[red,0x285845,0x243c6f][i%3]);
    b.box(x,h/2,z,.07,h+.017,.45,brass);
    b.box(x,h/2,z,.49,h+.017,.07,brass);
    b.bow(x,h+.08,z,.17);
  }
  b.pool(0,0,4.7,4.7);
}

const prototypes=new Map<string,T.Group>();
export function tickLane(time:number,x:number,z:number){twinkle.value=time;eye.value.set(x,z);}
export function laneModel(id:string){
  const existing=prototypes.get(id);
  if(existing)return copyModel(existing);
  const b=new Workshop();
  switch(id.slice(5)){
    case "maple": case "elm": maple(b,id==="cafe-maple");break;
    case "spruce": spruce(b);break;
    case "fence": fence(b);break;
    case "lamp":
      b.branch(new V(),new V(0,2.73,0),.055,slate);
      b.branch(new V(),new V(0,.62,0),.14,slate);
      for(const h of [.58,2.34,2.62])b.ball(0,h,0,.108,.08,.108,brass);
      lantern(b,0,2.71,0,1.42);
      b.pool(0,0,5.7,5.7);
      break;
    default: cottage(b,id.slice(5));
  }
  const root=b.finish(id.slice(5));
  prototypes.set(id,root);
  return copyModel(root);
}

function copyModel(root:T.Group) {
  const copy=root.clone();
  for(const child of copy.children){
    if(child instanceof T.Points || (child instanceof T.Mesh && child.material===spill))child.raycast=()=>{};
    if(child instanceof T.Mesh && child.material===material)child.customDepthMaterial=depth;
  }
  return copy;
}

export function laneDetail(root:T.Object3D,distance:number) {
  for(const mesh of root.children){
    if(mesh instanceof T.Points)mesh.visible=distance<55;
    if(!(mesh instanceof T.Mesh))continue;
    // Pools may be offset from the model origin by several metres.
    if(mesh.material===spill)mesh.visible=distance<34;
    const variants=levels.get(mesh.geometry);
    if(variants)mesh.geometry=variants[distance>midEnd+1 ? 2 : distance>nearEnd+1 ? 1 : 0];
  }
}

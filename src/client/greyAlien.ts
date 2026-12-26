import * as T from "three";
import { Sculpt } from "./festiveFigures.ts";
import { runnerAt } from "../shared/runner.ts";

const skin="#989e99", pale="#abb0a9", crease="#626967", red="#aa1425", fleece="#fff3d9";
const sides=[-1,1];
const tissue=new T.MeshStandardMaterial({vertexColors:true,roughness:.54});
// Object-space grain stays attached to the moving limbs and face.
tissue.onBeforeCompile=shader=>{
  shader.vertexShader="varying vec3 localSkin;\n"+shader.vertexShader.replace("#include <begin_vertex>",
    "#include <begin_vertex>\n localSkin=position;");
  shader.fragmentShader=`
    varying vec3 localSkin;
    float fleck(vec3 p) {
      p=fract(p*.1031);
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
  `+shader.fragmentShader.replace("#include <color_fragment>",`
    #include <color_fragment>
    vec3 p=localSkin;
    float mottling=sin(102.*p.y+sin(74.*p.z))*sin(68.*p.x+sin(49.*p.y));
    float pores=(fleck(floor(580.*p))-.5)*(1.-smoothstep(.001,.004,length(fwidth(p))));
    diffuseColor.rgb*=1.+.065*mottling+.16*pores;
    diffuseColor.rgb+=vec3(.011,.002,.001)*sin(p.z*85.+mottling*2.);
  `);
};

function joint(parent:T.Object3D,name:string,x:number,y:number,z:number) {
  const g=new T.Group();
  g.name=name;
  g.position.set(x,y,z);
  g.userData.anim=true;
  parent.add(g);
  return g;
}

function flesh(s:Sculpt,parent:T.Group) {
  const mesh=s.finish(parent);
  mesh.material=tissue;
}

function buildGrey() {
  const root=new T.Group();
  const hips=joint(root,"hips",0,.71,0);
  const torso=joint(hips,"torso",0,0,0);
  const chest=new Sculpt();
  chest.profile(skin,[[-.064,0,.026,.03],[-.038,0,.09,.068],[.013,0,.104,.076],
    [.1,0,.081,.064],[.17,.002,.091,.069],[.26,.006,.122,.089],[.321,0,.129,.079],
    [.344,0,.089,.06],[.365,0,.045,.045],[.455,.021,.042,.044]]);
  for(const side of sides) {
    chest.sweep(pale,[[0,.318,.071,.006],[side*.063,.331,.064,.008],[side*.135,.321,.005,.012]]);
    chest.sweep(skin,[[side*.038,.33,.027,.011],[side*.027,.389,.043,.007],[side*.038,.45,.045,.007]]);
  }
  flesh(chest,torso);
  const head=joint(torso,"head",0,.43,.023);
  const face=new Sculpt();
  face.profile(skin,[[-.016,.078,.009,.01],[0,.071,.055,.06],[.038,.049,.084,.092],
    [.082,.023,.121,.127],[.139,.001,.155,.149],[.201,-.021,.174,.171],
    [.263,-.035,.167,.163],[.318,-.034,.132,.134],[.355,-.028,.081,.094],[.376,-.024,.008,.008]]);
  const eyes=new Sculpt(), highlights=new Sculpt();
  for(const side of sides) {
    const x=side*.074;
    face.oval(crease,[x,.12,.125],[.077,.053,.035],0,side*.41,side*.36);
    face.oval(skin,[x,.174,.115],[.088,.019,.03],0,side*.38,side*.26);
    const lens=new T.SphereGeometry(1,28,18);
    const p=lens.attributes.position;
    for(let i=0;i<p.count;i++) p.setY(i,p.getY(i)*(1-.54*p.getX(i)**2));
    lens.computeVertexNormals();
    eyes.add(lens.scale(.072,.043,.033),"#10171c",[x,.122,.136],[0,side*.42,side*.38]);
    highlights.oval("#dbf8ff",[x-.009,.139,.169-side*.002],[.005,.003,.002]);
    highlights.oval("#90b0c8",[x+.006,.135,.166-side*.003],[.002,.002,.001]);
    for(let i=0;i<2;i++) face.sweep(i?skin:crease,[
      [side*.027,.077-i*.006,.148,.002],[side*.069,.066-i*.006,.135,.003],
      [side*.111,.089-i*.006,.107,.002],[side*.137,.123,.079,.001]]);
    face.oval("#383d39",[side*.009,.067,.15],[.004,.006,.003],0,0,side*.32);
    face.oval(crease,[side*.144,.108,-.018],[.006,.017,.009]);
  }
  face.sweep("#45423e",[[-.035,.035,.135,.001],[0,.031,.143,.002],[.035,.035,.135,.001]]);
  face.sweep(pale,[[-.03,.031,.135,.001],[0,.026,.142,.003],[.03,.031,.135,.001]]);
  flesh(face,head);
  const lenses=eyes.finish(head);
  lenses.material=new T.MeshStandardMaterial({vertexColors:true,roughness:.085,metalness:.38,envMapIntensity:1.6});
  highlights.finish(head,[0,0,0],true);
  const hat=joint(head,"hat",0,.237,-.029);
  const wool=new Sculpt();
  wool.sweep(red,[[0,0,0,.175],[.005,.092,-.008,.158],[.047,.184,-.038,.108],
    [.14,.223,-.066,.063],[.207,.18,-.07,.04],[.227,.094,-.063,.012]]);
  for(let i=0;i<40;i++) {
    const a=i*Math.PI/20;
    wool.oval(i%3?"#f4eddf":fleece,[.167*Math.cos(a),.006+.012*Math.cos(a),.169*Math.sin(a)],
      [.029,.036+.003*Math.sin(i*7),.026]);
  }
  for(let i=0;i<4;i++) wool.sweep("#841321",[
    [-.125+.077*i,.026,.106+.04*Math.sin(i),.006],
    [-.089+.06*i,.091,.103+.021*Math.sin(i),.003],
    [-.023+.043*i,.152,.055,.001]]);
  wool.finish(hat);
  const pom=joint(hat,"pom",.227,.096,-.063);
  const fluff=new Sculpt();
  fluff.oval(fleece,[0,-.035,0],[.05,.05,.05]);
  for(let i=0;i<22;i++) {
    const v=new T.Vector3().setFromSphericalCoords(.041,Math.acos(1-2*(i+.5)/22),2.4*i);
    fluff.oval(fleece,[v.x,v.y-.035,v.z],[.015,.015,.015]);
  }
  fluff.finish(pom);
  for(const side of sides) {
    const upper=joint(torso,"arm"+side,.137*side,.304,0);
    upper.rotation.z=side*.12;
    const arm=new Sculpt();
    arm.sweep(skin,[[0,.022,0,.022],[0,-.012,0,.042],[0,-.118,.004,.031],[0,-.245,0,.022]]);
    arm.oval(skin,[0,0,0],[.041,.041,.041]);
    arm.oval(skin,[0,-.245,0],[.024,.024,.024]);
    flesh(arm,upper);
    const elbow=joint(upper,"elbow"+side,0,-.245,0);
    const hand=new Sculpt();
    hand.sweep(skin,[[0,.018,0,.015],[0,-.025,0,.029],[0,-.161,.01,.018],[0,-.223,.01,.014],[0,-.26,.018,.029]]);
    for(let i=-1;i<=1;i++) {
      const z=.018+i*.021;
      hand.sweep(skin,[[0,-.25,z,.01],[-side*.009,-.302,z*1.29,.008],[-side*.026,-.347+.018*Math.abs(i),z*1.4,.006]]);
      hand.oval(pale,[-side*.026,-.347+.018*Math.abs(i),z*1.4],[.009,.012,.009]);
    }
    hand.sweep(skin,[[0,-.246,.035,.013],[-side*.026,-.264,.057,.01],[-side*.043,-.288,.046,.007]]);
    flesh(hand,elbow);
    const hip=joint(hips,"thigh"+side,.069*side,0,0);
    const thigh=new Sculpt();
    thigh.sweep(skin,[[0,.016,0,.039],[0,-.06,0,.055],[0,-.182,.009,.047],[0,-.34,0,.033]]);
    thigh.oval(skin,[0,-.34,0],[.034,.035,.034]);
    flesh(thigh,hip);
    const knee=joint(hip,"knee"+side,0,-.34,0);
    const shin=new Sculpt();
    shin.sweep(skin,[[0,.02,.006,.026],[0,-.01,.004,.034],[0,-.102,-.014,.038],[0,-.24,0,.02],[0,-.34,0,.021]]);
    flesh(shin,knee);
    const ankle=joint(knee,"foot"+side,0,-.34,0);
    const foot=new Sculpt();
    foot.oval(skin,[0,-.013,.031],[.037,.031,.073]);
    for(let i=-1;i<=1;i++)foot.oval(pale,[i*.022,-.026,.09],[.012,.013,.033-i*.003]);
    flesh(foot,ankle);
  }
  return root;
}

let prototype:T.Group | undefined;
function cloneAlienMaterials(root:T.Object3D) {
  root.traverse(child=>{
    const mesh=child as T.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    mesh.material=Array.isArray(mesh.material) ? mesh.material.map(material=>material.clone()) : mesh.material.clone();
    const materials=Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      material.transparent=false;
      material.opacity=1;
      material.depthWrite=true;
      material.needsUpdate=true;
    }
  });
}

export function greyAlien() {
  prototype ??=buildGrey();
  const clone=prototype.clone();
  cloneAlienMaterials(clone);
  return clone;
}

export function restGrey(root:T.Object3D) {
  root.traverse(part=>{
    if (!part.userData.anim) return;
    part.quaternion.copy(prototype!.getObjectByName(part.name)!.quaternion);
    if (part.name==="hips") part.position.y=.71;
  });
}

export function runGrey(root:T.Object3D,seconds:number,ox:number,oz:number,ground:(x:number,z:number)=>number,path?:{x:number;z:number},nextPath?:{x:number;z:number}) {
  const p=path ?? runnerAt(seconds), next=nextPath ?? runnerAt(seconds+.06);
  const y=ground(p.x,p.z);
  root.position.set(p.x-ox,y,p.z-oz);
  root.rotation.y=Math.atan2(next.x-p.x,next.z-p.z);
  root.updateMatrix();
  const cycle=seconds*1.7%1;
  const phase=cycle*Math.PI*2;
  const pose=(name:string)=>root.getObjectByName(name)!;
  const hips=pose("hips");
  hips.position.y=.667-.045*Math.cos(phase*2-1.85);
  hips.rotation.y=.093*Math.cos(phase);
  pose("torso").rotation.set(.17,-.21*Math.cos(phase),.041*Math.sin(phase));
  pose("head").rotation.set(-.144,.24*Math.sin(1.4*seconds),-.04*Math.sin(phase));
  pose("pom").rotation.x=.45*Math.sin(phase*2-.7);
  pose("hat").rotation.z=.037*Math.sin(phase);
  for(const side of sides) {
    const t=(cycle+(side===1?0:.5))%1;
    const swing=Math.max(0,(t-.34)/.66);
    const z=t<.34 ? .315-3.15*t/1.7 : -.315*Math.cos(Math.PI*swing)-.145*Math.sin(2*Math.PI*swing);
    const lift=.245*Math.sin(Math.PI*swing)**2;
    const down=hips.position.y-.045-lift;
    const bend=Math.acos(Math.min(1,Math.hypot(down,z)/.68));
    const angle=-Math.atan2(z,down)-bend;
    pose("thigh"+side).rotation.x=angle;
    pose("knee"+side).rotation.x=bend*2;
    pose("foot"+side).rotation.x=-angle-bend*2+.68*Math.sin(Math.PI*swing);
    pose("arm"+side).rotation.x=.23+.74*side*Math.cos(phase-.48);
    pose("elbow"+side).rotation.x=-1.18+.21*side*Math.sin(phase);
  }
}

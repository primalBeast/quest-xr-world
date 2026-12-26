import * as T from "three";
import { frame } from "./collapse.ts";

const houses = [
  { name:"Lingonberry Lodge", paint:0xb52d38, trim:0xffeac0, pitch:.85, chimney:-1.38, lamp:0xff5426 },
  { name:"Evergreen House", paint:0x176252, trim:0xf2c57e, pitch:.71, chimney:1.44, lamp:0xffba39 },
  { name:"Frostflower", paint:0x35648a, trim:0xe0f5ff, pitch:.94, chimney:-1.2, lamp:0x5ecfff },
  { name:"Gingerbread Bakery", paint:0x953224, trim:0xffdea2, pitch:.6, chimney:1.55, lamp:0xff8035 },
  { name:"Starlight Clock House", paint:0x384662, trim:0xe9ac55, pitch:.78, chimney:-1.57, lamp:0xffbb48 },
];
const timber=0x512c20, gold=0xe4a23d, snow=0xf1f7ff, red=0xd51c32;
const cube=new T.BoxGeometry(), ball=new T.IcosahedronGeometry(1,0), drop=new T.ConeGeometry(1,1,6);
const bud=new T.OctahedronGeometry(1);
const sprig=new T.ConeGeometry(1,1,3);
const round=new T.CylinderGeometry(1,1,1,32);
const tau=Math.PI*2;
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const axis=v(0,1,0);
const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.77});
const lights=new T.MeshBasicMaterial({vertexColors:true});
const prototypes:T.Group[]=[];

// Batch small fittings by breakaway section. Keep local pivots at each section's centre.
export class Section {
  positions:number[]=[];
  normals:number[]=[];
  colors:number[]=[];
  uv:number[]=[];
  indices:number[]=[];
  fine:number[]=[];
  constructor(readonly material:T.Material,readonly name:string) {}
  add(shape:T.BufferGeometry, color:number, at:T.Vector3, size:T.Vector3, rotation=new T.Quaternion(), tile=0, repeat=1) {
    const base=this.positions.length/3;
    const {position,normal,uv}=shape.attributes;
    const tint=new T.Color(color);
    const point=v(0,0,0);
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).multiply(size).applyQuaternion(rotation).add(at);
      this.positions.push(point.x,point.y,point.z);
      point.fromBufferAttribute(normal,i).divide(size).normalize().applyQuaternion(rotation);
      this.normals.push(point.x,point.y,point.z);
      const shade=tile>=2 ? 1.65 : this.material===lights ? 3.8 : 1;
      this.colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      const u=tile>=2 && at.x<0 ? 1-uv.getX(i) : uv.getX(i);
      const crop=tile>=2 && at.x>0 ? .14 : 0;
      this.uv.push((tile%2)*.5+.012+.476*(crop+u*(1-crop)),(tile<2 ? .5 : 0)+.012+.476*uv.getY(i)*repeat*(1-crop));
    }
    const destination=Math.max(size.x,size.y,size.z)<.31 && shape!==cube ? this.fine : this.indices;
    for(let i=0;i<(shape.index?.count ?? position.count);i++) destination.push(base+(shape.index?.getX(i)??i));
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,angle=0,tile=0,repeat=1) {
    this.add(cube,c,v(x,y,z),v(w,h,d),new T.Quaternion().setFromAxisAngle(v(0,0,1),angle),tile,repeat);
  }
  bead(p:T.Vector3,r:number,c:number) { this.add(r<.055?bud:ball,c,p,v(r,r,r)); }
  rod(a:T.Vector3,b:T.Vector3,r:number,c:number) {
    const dir=b.clone().sub(a);
    this.add(cube,c,a.clone().lerp(b,.5),v(r,dir.length(),r),new T.Quaternion().setFromUnitVectors(axis,dir.normalize()));
  }
  finish(root:T.Group){
    if(!this.positions.length) return;
    const geo=new T.BufferGeometry();
    for(const [name,data] of [["position",this.positions],["normal",this.normals],["color",this.colors],["uv",this.uv]] as const)
      geo.setAttribute(name,new T.Float32BufferAttribute(data,name==="uv"?2:3));
    geo.setIndex(this.indices.concat(this.fine));
    geo.userData.coarse=this.indices.length;
    geo.computeBoundingBox();
    const mesh=new T.Mesh(geo,this.material);
    geo.boundingBox!.getCenter(mesh.position);
    geo.center();
    mesh.name=this.name;
    mesh.castShadow=mesh.receiveShadow=this.material instanceof T.MeshStandardMaterial;
    mesh.matrixAutoUpdate=false;
    mesh.updateMatrix();
    root.add(mesh);
  }
}

let siding:T.MeshStandardMaterial, glass:T.MeshBasicMaterial;
function initMaterials() {
  if(!siding) {
    const map=new T.TextureLoader().load("/chalet.webp");
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    siding=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.88,bumpMap:map,bumpScale:.025});
    glass=new T.MeshBasicMaterial({map,vertexColors:true});
  }
}
export function stallSections() {
  initMaterials();
  return {
    wood:new Section(siding,"Pine boards"),
    trim:new Section(paint,"Trim"),
    stock:new Section(paint,"Merchandise"),
    glow:new Section(lights,"Lanterns"),
    roof:new Section(paint,"Canopy"),
    cap:new Section(paint,"Powder")
  };
}
function build(i:number) {
  initMaterials();
  const spec=houses[i];
  const {pitch,trim,lamp}=spec;
  const root=new T.Group();
  root.name=spec.name;
  frame(root,false,true);
  const details=new Section(paint,"Carpentry");
  const panes=new Section(glass,"Windows");
  const bulbs=new Section(lights,"Fairy lights");
  const holly=new Section(paint,"Evergreen swags");
  const masonry=new Section(siding,"Fieldstone");
  const box=details.box.bind(details);
  let seed=153+i;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const peak=2.44+2.1*pitch;
  const windowTile=i===3?3:2;
  function swag(path:(t:number)=>T.Vector3,n:number,r:number) {
    for(let j=0;j<=n;j++){
      const p=path(j/n);
      holly.bead(p,r, j%2?0x134531:0x226043);
      for(let k=0;k<3;k++){
        const tip=p.clone().add(v((rand()-.5)*r*3,(rand()-.6)*r*3,r*rand()));
        holly.add(sprig,k===0?0x348152:0x164b35,p.clone().lerp(tip,.5),v(r*.57,p.distanceTo(tip)+.03,r*.57),new T.Quaternion().setFromUnitVectors(axis,tip.sub(p).normalize()));
      }
      if(j%4===0) holly.bead(p.clone().add(v(0,0,r*1.28)),r*.58,j%8?red:gold);
      if(j%4===2) bulbs.bead(p.clone().add(v(0,0,r*1.25)),.022,j%8===2?lamp:0xffc678);
    }
  }
  function bow(x:number,y:number,z:number) {
    for(const s of [-1,1]){
      holly.add(ball,red,v(x+s*.074,y+.02,z),v(.1,.07,.046));
      holly.box(x+s*.05,y-.077,z,.056,.18,.026,red,s*.42);
    }
    holly.bead(v(x,y,z+.035),.045,gold);
  }
  masonry.box(0,-.17,0,4.36,1.05,3.56,0xf6e2cb,0,1);
  for(let j=0;j<3;j++){
    masonry.box(0,.045+j*.078,2.46-j*.26,1.66-j*.13,.17,.29,0xfde7d5,0,1);
    box(0,.137+j*.078,2.46-j*.26,1.69-j*.13,.032,.29,snow);
  }
  const facade=[0xf5b28b,0xffedca,0xc0d9ff,0xffd594,0xdec9af][i];
  for(const s of [-1,1]){
    const wall=new Section(siding,s===1?"Front":"Rear");
    wall.box(0,1.35,s*1.63,4.2,2.1,.14,facade);
    // Taper successive timber boards to fill the triangular gable.
    const rows=Math.round(pitch*10), h=2.1*pitch/rows;
    for(let j=0;j<rows;j++) wall.box(0,2.4+(j+.5)*h,s*1.63,4.2*(1-j/rows),h+.002,.14,facade,0,0,.12);
    wall.finish(root);
    const side=new Section(siding,"Flank");
    side.box(s*2.03,1.35,0,.14,2.1,3.4,facade);
    side.finish(root);
    box(0,2.39,s*1.75,4.34,.15,.13,timber);
    box(s*2.15,2.38,0,.16,.18,4.1,timber);
    box(0,2.35,s*1.827,4.3,.024,.024,trim);
    for(const sign of [-1,1]){
      details.rod(v(sign*1.78,2.44,s*1.76),v(sign*.42,peak-.44,s*1.76),.093,timber);
      box(sign*.77,2.39+(2.1-.77)*pitch*.5,s*1.75,.085,(2.1-.77)*pitch,.09,timber);
    }
    for(const z of [-.77,.77]){
      box(s*2.11,1.38,z,.08,1.2,1,timber);
      panes.box(s*2.161,1.38,z,.03,.96,.76,0xffdda2,0,windowTile);
      box(s*2.19,1.38,z,.05,1,.045,trim);
      box(s*2.19,1.38,z,.05,.045,.81,trim);
      box(s*2.22,.85,z,.28,.069,1.1,snow);
    }
    const a=Math.atan(pitch), len=2.47/Math.cos(a);
    const roof=new Section(paint,s===1?"East roof":"West roof");
    const high=peak-1.235*pitch;
    roof.box(s*1.235,high,0,len+.07,.19,4.35,timber,-s*a);
    roof.box(s*1.235,high+.185,0,len+.16,.24,4.46,snow,-s*a);
    for(const end of [-1,1]){
      roof.box(s*1.235,high-.06,end*2.194,len+.1,.16,.07,spec.paint,-s*a);
      roof.box(s*1.235,high-.12,end*2.236,len+.1,.032,.03,trim,-s*a);
      for(let j=0;j<=17;j++){
        const x=s*(j+.5)*2.47/18,y=peak-Math.abs(x)*pitch;
        roof.add(ball,snow,v(x,y+.2,end*2.21),v(.16,.095+.071*rand(),.075));
        bulbs.bead(v(x,y-.19,end*2.236),.036,j%3?0xffc170:lamp);
        if(rand()<.43) roof.add(drop,0xc5e6ff,v(x,y-.24,end*2.151),v(.033,.08+.22*rand(),.033),new T.Quaternion().setFromAxisAngle(v(1,0,0),Math.PI));
      }
    }
    for(let j=0;j<29;j++){
      const z=-2.16+j*.154, y=peak-2.47*pitch;
      roof.add(ball,snow,v(s*2.485,y+.15,z),v(.1,.13+rand()*.09,.2));
      bulbs.bead(v(s*2.5,y-.11,z),.031,j%2?lamp:0xffc676);
      if(j%4===0) roof.box(s*2.29,y-.12,z,.45,.13,.11,timber,-s*a);
    }
    roof.finish(root);
  }
  // Snow collects in shallow drifts along the ridge.
  for(let j=0;j<20;j++) details.add(ball,snow,v(0,peak+.235,-2.1+j*.218),v(.21,.088+rand()*.07,.28));
  const chimney=new Section(siding,"Chimney");
  const top=peak-Math.abs(spec.chimney)*pitch+1.65;
  chimney.box(spec.chimney,top-.95,-.6,.51,2.25,.55,0xccbcaf,0,1);
  chimney.box(spec.chimney,top,-.6,.66,.17,.69,0xd6b694,0,1);
  box(spec.chimney,top+.11,-.6,.7,.096,.73,snow);
  root.userData.flue=[spec.chimney,top+.18,-.6];
  chimney.finish(root);
  masonry.finish(root);

  function windowAt(x:number,y:number,z:number,w:number,h:number,shutters:boolean) {
    const s=Math.sign(z);
    box(x,y,z,w+.18,h+.18,.16,timber);
    panes.box(x,y,z+s*.09,w,h,.036,0xffedcf,0,windowTile);
    for(const k of [-1,1]){
      box(x+k*(w/2+.019),y,z+s*.12,.052,h+.08,.05,trim);
      box(x,y+k*(h/2+.019),z+s*.12,w+.08,.05,.05,trim);
      box(x,y+k*h/6,z+s*.127,w,.032,.04,timber);
      if(shutters) {
        const sx=x+k*(w/2+.197);
        box(sx,y,z,.26,h+.14,.077,spec.paint);
        for(let j=0;j<8;j++) {
          box(sx,y+(j-3.5)*.114,z+s*.044,.215,.09,.01,0x301f19);
          box(sx,y+(j-3.5)*.114+.012,z+s*.058,.215,.07,.03,spec.paint);
        }
        for(const a of [-1,1]) box(sx,y+a*.39,z+s*.068,.21,.033,.025,0x372421);
      }
    }
    box(x,y,z+s*.125,.044,h,.05,timber);
    box(x,y-h/2-.09,z+s*.09,w+.31,.09,.32,timber);
    box(x,y-h/2-.025,z+s*.17,w+.28,.057,.19,snow);
  }
  for(const s of [-1,1]) {
    windowAt(s*1.275,1.36,1.75,.73,.96,true);
    windowAt(s*1.05,1.38,-1.75,.85,1,false);
    swag(t=>v(s*1.275+(t-.5)*1.02,.88-.12*Math.sin(Math.PI*t),2.007),18,.079);
    box(s*.477,1.26,1.799,.097,2.04,.19,trim);
    box(s*.57,1.26,1.758,.082,2.04,.12,timber);
    box(s*.66,1.8,1.97,.12,.21,.13,0x27160d);
    bulbs.box(s*.66,1.8,2,.106,.15,.132,0xffac48);
    box(s*.66,1.925,1.98,.185,.05,.19,gold);
  }
  box(0,1.265,1.752,.94,2,.11,timber);
  for(let j=0;j<7;j++) box((j-3)*.114,1.24,1.82,.111,1.89,.072,spec.paint);
  for(const y of [.41,1,2.08]) box(0,y,1.877,.79,.075,.054,spec.paint);
  for(const x of [-.31,.31]) {
    box(x,.703,1.878,.065,.55,.05,spec.paint);
    for(const y of [.41,2.08]) details.bead(v(x,y,1.914),.023,gold);
  }
  box(0,.705,1.862,.55,.445,.015,timber);
  box(0,.705,1.875,.49,.385,.018,spec.paint);
  for(const s of [-1,1]) box(s*.238,.705,1.893,.019,.391,.023,trim);
  for(const y of [.511,.899]) box(0,y,1.893,.492,.019,.023,trim);
  details.bead(v(.296,1.11,1.942),.054,gold);
  swag(t=>v(.254*Math.cos(t*tau),1.566+.254*Math.sin(t*tau),1.93),34,.087);
  bow(0,1.34,2.05);
  swag(t=>v((t-.5)*4.1,2.365-.26*Math.abs(Math.sin(t*tau)),1.956),70,.084);
  for(const x of [-2,0,2]) bow(x,2.29,2.08);

  for(let j=0;j<26;j++){
    const t=j*tau/26;
    holly.bead(v(.36*Math.cos(t),1.49+.36*Math.sin(t),-1.805),.116,0x185738);
    if(j%2===0) bulbs.bead(v(.36*Math.cos(t),1.49+.36*Math.sin(t),-1.92),.031,j%4?lamp:0xffcb76);
  }
  function roundel(y:number,z:number,r:number,c:number) {
    details.add(round,c,v(0,y,z),v(r,.092,r),new T.Quaternion().setFromAxisAngle(v(1,0,0),Math.PI/2));
  }
  const mid=2.4+(peak-2.4)*.42;
  windowAt(0,mid,-1.75,.56,.59,false);
  if(i===0) {
    // Scandinavian cutout heart above the entrance.
    for(let j=0;j<58;j++){
      const t=tau*j/58;
      bulbs.bead(v(.49*Math.sin(t)**3,mid+.032*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)),1.91),.043,0xff5026);
    }
    for(const s of [-1,1]){
      box(s*.34,2.46,2.08,.88,.1,.79,spec.paint,-s*.52);
      box(s*.34,2.55,2.08,.89,.12,.81,snow,-s*.52);
    }
  } else if(i===1) {
    windowAt(0,mid,1.77,.79,.8,false);
    box(0,2.42,2.082,2.38,.14,.8,timber);
    box(0,2.99,2.45,2.42,.093,.115,snow);
    for(let j=-6;j<=6;j++) box(j*.183,2.72,2.438,.084,.49,.085,spec.paint);
    for(const s of [-1,1]) {
      details.rod(v(s*1.1,2,1.76),v(s*1.1,2.4,2.39),.098,timber);
      box(s*1.1,2.92,2.11,.08,.08,.71,timber);
    }
    swag(t=>v((t-.5)*2.35,2.937-.18*Math.sin(t*Math.PI),2.53),36,.092);
  } else if(i===2) {
    roundel(mid,1.805,.611,spec.paint);
    for(let j=0;j<6;j++){
      const dir=v(Math.cos(j*tau/6),Math.sin(j*tau/6),0);
      const p=v(0,mid,1.9);
      bulbs.rod(p,p.clone().addScaledVector(dir,.537),.037,0x8edfff);
      for(const s of [-1,1]) bulbs.rod(p.clone().addScaledVector(dir,.28),p.clone().addScaledVector(dir,.41).add(v(dir.y*s*.143,-dir.x*s*.143,0)),.032,0x63abff);
    }
    for(const s of [-1,1]) for(let j=0;j<5;j++) {
      const x=s*(.94+j*.216), y=peak-Math.abs(x)*pitch-.42;
      details.rod(v(x,y+.25,2.19),v(x,y,2.19),.012,trim);
      bulbs.bead(v(x,y,2.19),.057,lamp);
    }
  } else if(i===3) {
    roundel(mid,1.83,.335,gold);
    for(let j=0;j<10;j++){
      const p=(k:number)=>v(Math.sin(k*tau/10)*(k%2?.14:.29),mid+Math.cos(k*tau/10)*(k%2?.14:.29),1.9);
      bulbs.rod(p(j),p(j+1),.037,0xffd777);
    }
    for(const s of [-1,1]) for(let j=-3;j<=3;j++){
      const x=s*1.28+j*.192, c=j%2?trim:spec.paint;
      details.add(cube,c,v(x,2.115,2.001),v(.193,.05,.65),new T.Quaternion().setFromAxisAngle(v(1,0,0),.31));
      box(x,1.963,2.301,.193,.135,.036,c);
      details.add(ball,c,v(x,1.909,2.3),v(.112,.079,.026));
    }
  } else {
    // Steeple, brass clock face and open bell chamber.
    const y=mid+.09;
    box(0,y,2.323,1.16,1.35,1.24,spec.paint);
    for(const sy of [-1,1]) box(0,y+sy*.653,2.35,1.29,.094,1.31,gold);
    for(const sx of [-1,1]) details.rod(v(sx*.48,2.384,1.82),v(sx*.48,y-.66,2.785),.115,timber);
    roundel(y,2.959,.508,gold);
    roundel(y,3.009,.438,0xffe9aa);
    for(let j=0;j<12;j++) box(.365*Math.sin(tau*j/12),y+.365*Math.cos(tau*j/12),3.062,.031,.084,.024,timber,-tau*j/12);
    for(const x of [-.206,.254]) details.rod(v(0,y,3.08),v(x,y+.162,3.08),.04,timber);
    for(const x of [-.44,.44]) for(const z of [2.281,2.854]) box(x,y+1.032,z,.085,.762,.085,timber);
    details.add(drop,gold,v(0,y+1.067,2.56),v(.237,.397,.237));
    details.bead(v(0,y+.84,2.56),.062,gold);
    box(0,y+1.375,2.56,1.34,.108,1.31,spec.paint);
    const spire=new T.ConeGeometry(1,1,4);
    details.add(spire,snow,v(0,y+1.823,2.56),v(.973,.883,.973),new T.Quaternion().setFromAxisAngle(axis,Math.PI/4));
    bulbs.bead(v(0,y+2.31,2.56),.089,lamp);
  }
  for(const batch of [details,holly,panes,bulbs]) batch.finish(root);
  return root;
}

export function chalet(index:number) {
  prototypes[index]??=build(index);
  return prototypes[index].clone();
}

// Near and far copies share vertex buffers but keep separate draw ranges.
const nearGeometry=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
const farGeometry=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
export function chaletDetail(root:T.Object3D,distance:number) {
  for(const part of root.children) {
    if(!(part instanceof T.Mesh)) continue;
    const geo=part.geometry as T.BufferGeometry;
    if(geo.userData.coarse===undefined) continue;
    const near=nearGeometry.get(geo) ?? geo;
    if (distance<=38) {
      part.geometry=near;
      continue;
    }
    let far=farGeometry.get(near);
    if (!far) {
      far=new T.BufferGeometry();
      for (const [key,attribute] of Object.entries(near.attributes)) far.setAttribute(key,attribute);
      far.setIndex(near.index);
      far.userData.coarse=near.userData.coarse;
      far.setDrawRange(0,near.userData.coarse);
      nearGeometry.set(far,near);
      farGeometry.set(near,far);
    }
    part.geometry=far;
  }
}

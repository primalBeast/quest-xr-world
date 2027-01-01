import { card, foliage } from "./shirePlants.ts";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { buildingMaterial, project, type Surface } from "./shireMaterials.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WATER_Y, bag, bridge, deckHeight, doorColors, holes, homeWidth, shirePosts, inn, mill, tiers } from "../shared/shire.ts";
import { stableRangeLod } from "../shared/lod.ts";
import { advanceCrossfade, crossfadeLevel } from "./lod.ts";

const oak=0x623c24, dark=0x38251c, plaster=0xf0c987, brick=0xa6573c, rock=0x918677, gold=0xe7ae47;
const pi=Math.PI;
export type Finish=Surface|"turf"|"glass"|"metal"|"lantern"|"foliage"|"cloth"|"produce";
const produce=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.69});
const cloth=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.93});

// Bake the static pieces into one indexed draw per finish. Moving assemblies
// keep their own pivot. Cached prototypes share geometry across scene rebuilds.
export class Kit {
  group=new T.Group();
  nightLights:{x:number;y:number;z:number;nx:number;nz:number;flame:boolean}[]=[];
  bins=new Map<Finish,T.BufferGeometry[]>();
  get near(){return this.lod===0;}
  get detail(){return this.lod<2;}
  constructor(readonly lod:number,readonly building=false){}
  add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    if(k!=="foliage" && k!=="cloth" && k!=="produce" && k!=="bark" && k!=="turf" && k!=="glass" && k!=="metal" && k!=="lantern"){
      if(!g.userData.coursed && !(g instanceof T.LatheGeometry || g instanceof T.TorusGeometry))project(g,k,x,y,z);
    }
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x,y,z);
    const count=g.attributes.position.count;
    if(!g.index)g.setIndex(Array.from({length:count},(_,i)=>i));
    const tint=new T.Color(c).multiplyScalar(.91+.09*Math.sin(x*37+y*73+z*29));
    if(this.building){
      // Keep the photographed grain and mortar visible under the colour wash.
      if(k==="wood")tint.lerp(new T.Color(0xffe4cc),.57).multiplyScalar(1.65);
      if(k==="plaster")tint.multiplyScalar(3.35);
      if(k==="stone" || k==="moss")tint.lerp(new T.Color(0xfff9ef),.58).multiplyScalar(2.8);
      if(k==="brick")tint.setRGB(2.25,1.22,1.15);
      if(k==="thatch")tint.setRGB(2.25,1.65,1.14);
      if(k==="slate")tint.setRGB(.72,.86,1.1);
      if(k==="turf")tint.setRGB(.84,1.92,.66);
    }
    const colors=new Float32Array(3*count);
    for(let i=0;i<count;i++){
      tint.toArray(colors,i*3);
      if(k==="glass"){
        const v=g.attributes.uv.getY(i);
        colors[i*3]*=.33+.55*v;
        colors[i*3+1]*=.48+.74*v;
        colors[i*3+2]*=.46+v;
      }
    }
    g.setAttribute("color",new T.BufferAttribute(colors,3));
    if(!this.bins.has(k))this.bins.set(k,[]);
    this.bins.get(k)!.push(g);
  }
  box(k:Finish,c:number,x:number,y:number,z:number,w:number,h:number,d:number,rz=0,rx=0){
    this.add(new T.BoxGeometry(w,h,d),k,c,x,y,z,rz,rx);
  }
  disk(k:Finish,c:number,x:number,y:number,z:number,r:number,d:number){
    this.add(new T.CylinderGeometry(r,r,d,this.near?40:20),k,c,x,y,z,0,pi/2);
  }
  ring(k:Finish,c:number,x:number,y:number,z:number,r:number,t:number,arc=2*pi){
    this.add(new T.TorusGeometry(r,t,this.near?8:5,this.near?40:20,arc),k,c,x,y,z);
  }
  material(kind:Finish){
    if(kind==="foliage")return foliage();
    if(kind==="produce")return produce;
    if(kind==="cloth")return cloth;
    return buildingMaterial(kind==="turf"?"grass":kind);
  }
  finish(){
    for(const [kind,parts] of this.bins){
      const mesh=new T.Mesh(mergeGeometries(parts),this.material(kind));
      mesh.castShadow=this.detail && kind!=="glass";
      if(kind==="glass" || kind==="lantern"){
        mesh.userData.shireEmissive=kind==="glass"?"window":"lantern";
        // Preserve individual pane centres and outward directions through merging and LOD cloning.
        mesh.userData.sources=parts.map(g=>{
          g.computeBoundingBox();
          const {x,y,z}=g.boundingBox!.getCenter(new T.Vector3());
          const side=g.userData.side;
          return {x,y,z,nx:side??0,nz:side?0:kind==="glass"?1:0};
        });
      }
      mesh.receiveShadow=true;
      this.group.add(mesh);
    }
    if(this.nightLights.length)this.group.userData.nightLights=this.nightLights;
    return this.group;
  }
}

// Revolve a stepped timber section around the opening. The inner return
// shadows the inset face and the chamfers catch grazing light.
function surround(k:Kit,x:number,y:number,z:number,r:number,depth:number){
  const profile=[[0,0],[0,depth-.025],[.026,depth],[.087,depth],[.119,depth-.035],[.119,0]];
  const frame=new T.LatheGeometry(profile.reverse().map(([u,v])=>new T.Vector2(r+u,v)),k.near?40:20);
  const uv=frame.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*r*pi,uv.getY(i)*(depth+.08));
  k.add(frame,"wood",oak,x,y,z,0,pi/2);
}

function windowPane(k:Kit,x:number,y:number,z:number,r:number){
  k.add(new T.CircleGeometry(r+.04,k.near?32:16),"glass",0x799197,x,y,z+.014);
  if(!k.detail)return;
  surround(k,x,y,z,r,.17);
  for(const t of [-.36,.36]){
    k.box("wood",dark,x+r*t,y,z+.05,.036,1.88*r,.05);
    k.box("wood",dark,x,y+r*t,z+.06,1.88*r,.036,.05);
  }
  k.box("stone",rock,x,y-r-.09,z+.08,2*r+.32,.12,.37);
}

function chimney(k:Kit,x:number,y:number,z:number){
  k.box("brick",brick,x,y-1.6,z,.66,3.2,.65);
  if(k.detail){
    k.box("brick",brick,x,y-.21,z,.81,.13,.8);
    k.box("stone",rock,x,y,z,.9,.16,.9);
    k.add(new T.CylinderGeometry(.19,.24,.38,12),"brick",brick,x,y+.24,z);
    k.add(new T.CylinderGeometry(.22,.22,.08,12),"brick",brick,x,y+.41,z);
    if(!k.near)return;
    k.add(new T.CircleGeometry(.16,12),"metal",0x211916,x,y+.452,z,0,-pi/2);
    const smoke=new T.Group();smoke.name="smoke";smoke.position.set(x,y+.45,z);
    for(let i=0;i<4;i++){
      const puff=new T.Sprite(mist());
      smoke.add(puff);
    }
    k.group.add(smoke);
  }
}

let haze:T.SpriteMaterial;
function mist(){
  if(haze)return haze;
  if(typeof document==="undefined")return new T.SpriteMaterial();
  const canvas=document.createElement("canvas");canvas.width=canvas.height=64;
  const ctx=canvas.getContext("2d")!,g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,"#eee9db");g.addColorStop(1,"#eee9db00");ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  return haze=new T.SpriteMaterial({map:new T.CanvasTexture(canvas),transparent:true,opacity:.24,depthWrite:false});
}

export function sign(k:Kit,x:number,y:number,z:number,innSign=false){
  const canvas=typeof document==="undefined"?null:document.createElement("canvas");
  if(canvas){
  canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle=innSign?"#124330":"#ddbf89";ctx.fillRect(0,0,512,256);
  ctx.fillStyle=ctx.strokeStyle=innSign?"#ffda73":"#452119";
  ctx.lineWidth=7;ctx.strokeRect(10,10,492,236);
  ctx.textAlign="center";ctx.font="bold 53px Georgia,serif";
  ctx.fillText(innSign?"GREEN DRAGON":"NO ADMITTANCE",256,116,460);
  ctx.font="italic bold 39px Georgia,serif";
  ctx.fillText(innSign?"✦   INN   ✦":"Except on Party Business",256,185,460);
  }
  const map=canvas?new T.CanvasTexture(canvas):null;if(map)map.colorSpace=T.SRGBColorSpace;
  const w=innSign?1.62:1.05;
  k.box("wood",dark,x,y,z,w+.08,w*.5+.08,.09);
  const plaque=new T.Mesh(new T.PlaneGeometry(w,w/2),new T.MeshStandardMaterial({map}));
  plaque.position.set(x,y,z+.05);k.group.add(plaque);
}

// Garden strips belong to the smial, so moving or destroying the building
// carries the wall flowers, trailing greenery and eave tufts with it.
function planting(k:Kit,w:number,hero:boolean,eave:(x:number)=>{y:number;z:number}){
  let seed=93;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const flowers=["hollyhock","lavender","daisy","foxglove","lupine"] as const;
  for(let x=-w-.8;x<w+.8;x+=.17){
    const rim=eave(x);
    k.add(card("grass",.48,.23+.24*rand(),.044),"foliage",0xe2efbb,x,rim.y+.035,rim.z,.2*rand(),0,rand()-.5);
  }
  for(const s of [-1,1]){
    for(const centre of hero?[3.18,w-.29]:[w-.3]){
      for(let j=0;j<9;j++){
        const start=centre+.95*(rand()-.5),l=.67+rand()*2.6;
        for(let d=0;d<l;d+=.26){
          const x=s*(start+.13*Math.sin(j+d*4)),rim=eave(x);
          k.add(card("hawthorn",.59,.61,.09),"foliage",0xb9d5b0,x,rim.y-d-.19,
            Math.max(.79,rim.z)+.21*rand()+.4*(centre/w)**8,j,.21,rand()-.5);
        }
      }
    }
    for(let j=0;j<w*8;j++){
      const x=1.68+rand()*(w-.91),z=.67+rand()*.84;
      const kind=flowers[Math.floor(x*1.72)%flowers.length];
      const h=(kind==="daisy" || kind==="lavender"?.52:.93)*(.65+.58*rand());
      for(const a of [j,j+pi/2])
        k.add(card(kind,.51,h,.05),"foliage",0xfff5e9,s*x,h*.44,z,.13*Math.sin(j),0,a);
    }
    if(hero)for(let i=0;i<3;i++){
      const y=i*.17,x=s*(5.55+i*.21),z=1.94-i*.49;
      k.box("stone",rock,x,y-.07,z,1.65,.32,.52);
      for(let j=0;j<9;j++)k.add(card(flowers[i],.57,.58,.058),"foliage",0xffffff,
        x+rand()*1.48-.74,y+.33,z+rand()*.41-.2,0,0,j*2.4);
    }
  }
}

export function wallLamp(k:Kit,x:number,y:number,z:number){
  k.box("lantern",gold,x,y,z,.24,.33,.24);
  for(const s of [-1,1])k.box("metal",dark,x,y+s*.19,z,.31,.055,.31);
  if(k.detail)for(const s of [-1,1])for(const t of [-1,1])
    k.box("metal",dark,x+s*.12,y,z+t*.12,.022,.36,.022);
}

function smial(k:Kit,id:string){
  const hero=id===bag.id,i=holes.findIndex(h=>h.id===id)+1;
  const color=doorColors[i%6],w=homeWidth(id);
  const scale=hero?bag.scale:holes[i-1].scale;
  const radius=(hero?1.075:.975)/scale,centre=radius+.17;
  const height=Math.max(3.36,3.35/scale);
  // Rounded sod shell with a cut face, drooping eaves and buried side toes.
  const cols=k.near?42:20,rows=k.near?18:9;
  function eave(x:number){
    const edge=Math.max(0,(Math.abs(x)-w+.85)/2.7);
    return {y:height-5.3*edge**2.35+.1*Math.cos(x*1.4),z:.59+.14*Math.sin(x*2)+1.4*edge**2};
  }
  const cap=new T.PlaneGeometry(1,1,cols,rows),p=cap.attributes.position;
  for(let j=0;j<=rows;j++)for(let a=0;a<=cols;a++){
    const u=2*a/cols-1,v=j/rows;
    const x=u*(w+1.85),rim=eave(x),z=rim.z-v*9;
    const y=rim.y+1.04*Math.sin(pi*v)-1.52*v**4+.085*Math.sin(v*pi*2)*Math.sin(x*2+v*4);
    p.setXYZ(j*(cols+1)+a,x,y,z);
    cap.attributes.uv.setXY(j*(cols+1)+a,x/2.6,-z/2.6);
  }
  const indices=cap.index!.array;
  for(let a=0;a<indices.length;a+=3)[indices[a],indices[a+1]]=[indices[a+1],indices[a]];
  cap.computeVertexNormals();
  k.add(cap,"turf",0x699238,0,0,0);
  // Close the exposed lip down to the plaster.
  const lip=new T.PlaneGeometry(1,1,cols,1);
  for(let a=0;a<=cols;a++)for(let j=0;j<2;j++)
    lip.attributes.position.setXYZ(a+j*(cols+1),p.getX(a),p.getY(a)-j*(.46+.11*Math.sin(a)),p.getZ(a)-j*.15);
  lip.computeVertexNormals();
  for(let a=0;a<=cols;a++)for(let j=0;j<2;j++)lip.attributes.uv.setXY(a+j*(cols+1),p.getX(a)/2,j*.24);
  k.add(lip,"turf",0x577e2a,0,0,0);
  if(k.near)planting(k,w,hero,eave);
  // Return the sod around the ends of the retaining wall into the garden.
  for(const s of [-1,1]){
    const side=new T.PlaneGeometry(1,1,10,8);
    for(let j=0;j<=8;j++)for(let a=0;a<=10;a++){
      const v=j/8,u=(s===1?a:10-a)/10;
      const x=w-.42+u*2.27,rim=eave(x);
      side.attributes.uv.setXY(j*11+a,x/2,1-v*1.7);
      side.attributes.position.setXYZ(j*11+a,s*(x-.17*v),rim.y-.14-(rim.y+.47)*v,
        rim.z-.13+v*(1.05+u)+.11*Math.sin(v*6+u));
    }
    side.computeVertexNormals();k.add(side,"turf",0x618432,0,0,0);
  }
  const wall=hero?plaster:[0xdfbd87,0xc58b62,0xe3ce9e][i%3];
  const top=height-.18;
  // Cut a true opening so the recessed door is visible from the lane.
  const frame=radius+.125;
  const face=new T.Shape();
  face.moveTo(.5-w,-1.5);face.lineTo(w-.5,-1.5);
  face.lineTo(w-.5,top);face.lineTo(.5-w,top);face.closePath();
  const opening=new T.Path();
  opening.absarc(0,centre,radius+.03,0,2*pi,true);
  face.holes.push(opening);
  k.add(new T.ExtrudeGeometry(face,{depth:1.25,bevelEnabled:false,curveSegments:k.near?20:10}),"plaster",wall,0,0,-1.1);
  k.box("wood",dark,0,top-.31,.21,w*2-1,.22,.39);
  // Extend the destructible jambs up to the lintel on taller facades.
  for(const post of shirePosts(id)){
    const gap=top-.31-(post.y+post.height/2);
    if(gap>0)k.box("wood",oak,post.x,top-.31-gap/2,post.z,.22,gap,.28);
  }
  surround(k,0,centre,-.096,radius,.42);
  const door=new T.Shape();
  door.absarc(0,0,radius-.014,0,2*pi,false);
  k.add(new T.ExtrudeGeometry(door,{depth:.09,curveSegments:k.near?20:10,bevelSegments:1,bevelSize:.014,bevelThickness:.014}),
    "painted_wood",color,0,centre,-.19);
  if(k.detail){
    const hardware=k.near?"metal":"painted_wood";
    k.disk(hardware,dark,0,centre,-.065,.11,.035);
    k.add(new T.SphereGeometry(.084,10,6),hardware,gold,0,centre,.026);
    for(const s of [-1,1]){
      k.box(hardware,dark,-radius*.57,centre+s*.45,-.064,radius*.59,.078,.035);
      k.box("wood",oak,s*1.74,top-.46,.26,.145,.71,.24,-s*.78);
      if(k.near)for(let j=0;j<4;j++)k.disk("metal",rock,-radius*(.36+j*.145),centre+s*.45,-.04,.016,.018);
      const count=Math.floor((w-1)*2);
      for(let j=0;j<count;j++)
        k.box("stone",rock,s*(1.43+.5*j),-.37,.21,.497,1.95,.32);
      for(let j=0;j<6;j++){
        const a=(j+.5)*.22,px=s*(w-2.18+1.6*Math.cos(a)),pz=.42+1.6*Math.sin(a);
        const y=1.02-.088*j;
        k.add(new T.BoxGeometry(.42,y+2,.42),"stone",rock,px,(y-2)/2,pz,0,0,-s*a);
        k.add(new T.BoxGeometry(.51,.13,.384),k.near?"moss":"stone",rock,px,y,pz,0,0,-s*a);
      }
    }
    for(let j=0;j<23;j++){
      const a=(j+.5)*pi/23;
      k.box("brick",brick,(frame+.1)*Math.cos(a),centre+(frame+.1)*Math.sin(a),.22,.2,frame*.135,.24,a);
    }
    for(let n=0;n<3;n++)k.box("stone",0xb0a28a,.04*Math.sin(n),-.46-.055*n,.39+.48*n,1.72+.13*n,1.23,.56,.009*n);
    if(k.near)for(let j=-Math.floor(w-.8);j<=Math.floor(w-.8);j++)
      k.box("moss",rock,j,top-.19-.16*(j/w)**4,.34,.99,.15,.46,.022*Math.sin(j));
  }
  for(const s of [-1,1]){
    if(i%3===1 && s===-1)continue;
    const r=(hero || w<3.5)?.39:.47;
    const wx=s*(w<3.5?2.11:2.2);
    windowPane(k,wx,1.53,.16,r);
    if(k.detail){
      for(let j=0;j<13;j++){
        const a=(j+.5)*pi/13;
        k.box("brick",brick,wx+(r+.185)*Math.cos(a),1.53+(r+.185)*Math.sin(a),.204,.139,(r+.11)*.235,.129,a);
      }
    }
    if(hero || i%3===0)windowPane(k,s*(hero?4.8:3.74),1.4,.16,.59);
  }
  wallLamp(k,-1.5,1.95,.43);
  chimney(k,-w*.52,5.32,-3.6);
  if(hero){
    chimney(k,4.3,5,-2.5);

  }
}

// Sweep a thick rounded thatch section along the ridge. A slight sag in
// the middle and a kicked-up edge break the straight gable silhouette.
function thatch(k:Kit,x:number,y:number,z:number,length:number,depth:number,angle:number){
  const g=new RoundedBoxGeometry(length,.74,depth,1,.31);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)/length,v=p.getZ(i)/depth;
    p.setY(i,p.getY(i)+.62*u*u+.55*v*v+.045*Math.sin(p.getZ(i)*3+x));
  }
  g.computeVertexNormals();
  k.add(g,"thatch",0xffffff,x,y,z,angle);
}

function sidePane(k:Kit,side:number,x:number,y:number,z:number,w:number,h:number,d:number){
  const pane=new T.BoxGeometry(w,h,d);
  pane.userData.side=side;
  k.add(pane,"glass",0x829397,x,y,z);
}

function wing(k:Kit,x:number,z:number,w:number,d:number,h:number,slate=false){
  const rise=slate?3.8:w*.34,front=z+d/2;
  const base=slate?3.3:.86;
  k.box("plaster",plaster,x,(h+base)/2,z,w,h-base,d);
  k.box("stone",rock,x,(base-3.8)/2,z,w+.2,base+3.8,d+.2);
  const gable=new T.Shape();
  gable.moveTo(-w/2,0);gable.lineTo(w/2,0);gable.lineTo(0,rise);gable.closePath();
  k.add(new T.ExtrudeGeometry(gable,{depth:d,bevelEnabled:false}),"plaster",plaster,x,h,z-d/2);
  const slope=Math.atan2(rise,w/2),length=Math.hypot(rise,w/2);
  for(const s of [-1,1]){
    if(slate)k.box("slate",rock,x+s*w*.25,h+rise*.5,z,length+1.2,.27,d+1.55,-s*slope);
    else thatch(k,x+s*w*.25,h+rise*.5,z,length+1.42,d+1.7,-s*slope);
    k.box("wood",dark,x+s*w*.25,h+rise*.5-.12,front+.31,length+.94,.24,.32,-s*slope);
    if(!k.detail)continue;
    for(let j=0;j<5;j++){
      const zz=z+d*(j/4-.5),side=x+s*w*.5;
      if(!slate || (j>0 && j<4))k.box("wood",oak,side,(h+base)/2,zz,.29,h-base,.23);
      if(j===4)continue;
      if(slate)k.box("wood",dark,side,h-.34,zz+d/8,.21,.91,.15,0,j%2?.77:-.77);
      const wy=slate?4.45:1.78;
      sidePane(k,s,side+s*.018,wy,zz+d/8,.065,1.14,1.06);
      for(const t of [-1,0,1]){
        k.box("wood",dark,side+s*.08,wy,zz+d/8+t*.54,.14,1.28,t?.1:.046);
        k.box("wood",oak,side+s*.08,wy+t*.58,zz+d/8,.16,t?.105:.046,1.16);
      }
    }
    if(!slate){
      // Projecting dormer seated through the outer roof slope.
      const dx=x+s*w*.39,dy=h+rise*.32+.28;
      k.box("plaster",plaster,dx,dy,z,1.86,1.62,1.78);
      for(const t of [-1,1])k.box("thatch",rock,dx,dy+.83,z+t*.52,2.29,.42,1.36,0,t*.54);
      sidePane(k,s,dx+s*.95,dy,z,.08,.96,1.17);
      for(const t of [-1,0,1]){
        k.box("wood",oak,dx+s,dy,z+t*.6,.14,1.14,t?.12:.05);
        k.box("wood",dark,dx+s,dy+t*.5,z,.13,t?.105:.05,1.31);
      }
    }
  }
  k.add(new T.CylinderGeometry(slate?.18:.36,slate?.18:.36,d+1.88,12),slate?"slate":"thatch",rock,x,h+rise+(slate?.09:.41),z,0,pi/2);
  for(const y of [base,h])k.box("wood",dark,x,y,z,w+.32,.2,d+.34);
  for(const s of [-1,1]){
    windowPane(k,x+s*w*.31,1.88,front+.115,.61);
    if(slate)windowPane(k,x+s*w*.31,4.6,front+.08,.55);
  }
  if(!k.detail)return;
  for(let j=-3;j<=3;j++){
    const top=h+rise*(1-Math.abs(j)/3);
    k.box("wood",oak,x+w*j/6,(h+top)/2,front+.1,.17,top-h+.1,.23);
    if(j!==0 && Math.abs(j)!==2)k.box("wood",dark,x+w*j/6,(h+base)/2,front+.08,.22,h-base,.24);
    if(Math.abs(j)===2)k.box("wood",oak,x+w*j/6,h-.44,front+.1,.13,1.32,.15,j*.43);
  }
  for(let i=-4;i<=4;i++)k.box("wood",slate?oak:0x4d4226,x+i*.17,1.28,front+.23,.164,2.5,.15);
  for(const y of [.35,2.18])k.box("metal",dark,x,y,front+.32,1.6,.095,.06);
  k.ring("metal",gold,x+.45,1.16,front+.36,.11,.024);
}

function tavern(k:Kit){
  wing(k,0,-.6,10,7.4,3.45);
  for(const s of [-1,1]){
    wing(k,s*8.25,.35,6.4,8.8,3.1);
    chimney(k,s*6.7,7.04,-.8);
  }
  windowPane(k,0,4.74,3.25,.69);
  k.box("stone",rock,0,-1.92,5.35,22,4.24,3.5);
  k.box("wood",oak,0,2.67,5.45,4.65,.24,.32);
  k.box("thatch",0x936a40,0,3.02,4.39,5,.42,3.03,0,.23);
  for(const s of [-1,1]){

    k.box("wood",oak,s*1.68,2.33,5.45,.15,1.08,.17,s*.78);
    if(k.detail){
      for(const t of [-1,1])k.box("metal",dark,s*1.66,2+t*.25,5.47,.39,.09,.38);
    }
    k.box("lantern",gold,s*1.66,2,5.47,.34,.41,.32);
  }
  if(!k.detail)return;
  for(let j=0;j<4;j++)for(let i=0;i<24;i++)
    k.box("stone",rock,-10.6+i*.92+.09*(j%2),.2,4.4+j*.78,.906,.085,.759);
  for(let i=0;i<27;i++)k.box("stone",rock,-10.4+i*.8,-.47,7,.786,1.48,.49);
  k.box("metal",dark,2.08,3.14,6,.096,.12,1.86);
  k.box("metal",dark,2.08,3.14,6.9,1.8,.1,.1);
  for(const s of [-1,1])k.ring("metal",dark,2.08+s*.54,2.98,6.9,.14,.028);
  sign(k,2.08,2.43,6.9,true);
}

function watermill(k:Kit){
  wing(k,0,0,8.2,7.6,6,true);
  wallLamp(k,1.12,2.19,-4.28);
  chimney(k,-2.2,9.82,-2);
  if(k.detail){
    // Mill yard loading doors on the dry side and braced axle bearings.
    for(let j=-5;j<=5;j++)k.box("wood",oak,j*.18,1.32,-3.97,.173,2.7,.13);
    for(const y of [.38,2.26])k.box("metal",dark,0,y,-4.04,2,.1,.09);
    for(const s of [-1,1]){
      k.box("wood",oak,s*1.12,1.36,-3.98,.26,2.75,.26);
      k.box("wood",oak,s*1.1,.24,4.38,.24,2.66,.38,-s*.69);
    }
    k.box("wood",dark,0,2.81,-3.98,2.62,.24,.36);
  }
  k.box("wood",dark,0,6.2,5.33,.28,.32,3.6);
  k.box("wood",oak,0,5.51,4.6,.2,2.15,.2,0,.78);
  k.disk("metal",dark,0,6,6.82,.28,.19);
  k.box("wood",0xb39b62,0,4.65,6.86,.04,2.65,.04);
  k.ring("metal",dark,0,3.2,6.86,.16,.039);
  for(let j=0;j<3;j++){
    k.box("wood",oak,3.95+j*.59,1.87,5.28,.58,.19,6,0,.13);
    if(j!==1)k.box("wood",dark,3.95+j*.59,2.11,5.28,.14,.5,6,0,.13);
  }
  for(const z of [4.25,7.54])k.box("wood",dark,4.47,.15,z,.27,3.3,.27);
  const wheel=new Kit(k.lod,true);
  for(const s of [-1,1]){
    wheel.ring("metal",dark,0,0,s*.65,2.36,.043);
    wheel.ring("wood",dark,0,0,s*.52,2.36,.139);
    wheel.ring("wood",oak,0,0,s*.52,2.07,.091);
    for(let i=0;i<6;i++)wheel.box("wood",oak,0,0,s*.52,.16,4.7,.16,i*pi/6);
  }
  for(let i=0;i<24;i++){
    const a=i*pi/12;
    wheel.box("wood",0x89603b,2.4*Math.cos(a),2.4*Math.sin(a),0,.48,.09,1.38,a);
    if(k.near)wheel.disk("metal",dark,2.34*Math.cos(a),2.34*Math.sin(a),.68,.07,.08);
  }
  wheel.disk("wood",dark,0,0,-.94,.29,3.62);
  wheel.disk("metal",rock,0,0,.75,.42,.18);
  const rotor=wheel.finish();rotor.name="wheel";rotor.position.set(0,1.02,6.54);
  k.group.add(rotor);
  if(k.detail){
    const foam=new T.Group();
    foam.name="foam";foam.position.set(0,WATER_Y-mill.y,6.54);
    for(let i=0;i<(k.near?16:8);i++)foam.add(new T.Sprite(mist()));
    k.group.add(foam);
  }
}

// Extrude a continuous spandrel above both open semicircular waterways.
// Model profile X runs along world Z, centred on the pier.
function viaduct(k:Kit){
  const profile=new T.Shape();
  profile.moveTo(-8,-2);
  for(const mid of [-3,3]){
    profile.lineTo(mid-2.5,-2);
    profile.lineTo(mid-2.5,-.63);
    profile.absarc(mid,-.63,2.5,pi,0,true);
    profile.lineTo(mid+2.5,-2);
  }
  profile.lineTo(8,-2);
  for(let i=16;i>=-16;i--)profile.lineTo(i/2,deckHeight(i/2)-.09);
  profile.closePath();
  k.add(new T.ExtrudeGeometry(profile,{depth:4,bevelEnabled:false,curveSegments:16}),"stone",0x81796a,2,0,0,0,0,-pi/2);
  for(const s of [-1,1]){
    k.box("stone",rock,s*2,.01,0,1.04,3.12,1.04,0,0);
    k.add(new T.ConeGeometry(.8,.57,4),"stone",rock,s*2,1.81,0);
    for(const end of [-1,1]){
      k.box("stone",rock,s*1.91,-.98,end*6.89,.65,3.96,2.22);
      k.box("moss",rock,s*1.95,-.19,end*6.89,.78,.63,2.36);
    }
    if(k.detail)for(const mid of [-3,3])for(let i=0;i<25;i++){
      const a=i*pi/25+.004,b=(i+1)*pi/25-.004;
      const outer=i===12?2.98:2.87+.023*Math.sin(i*73);
      const stone=new T.Shape();
      stone.moveTo(2.48*Math.cos(a),2.48*Math.sin(a));
      stone.lineTo(outer*Math.cos(a),outer*Math.sin(a));
      stone.lineTo(outer*Math.cos(b),outer*Math.sin(b));
      stone.lineTo(2.48*Math.cos(b),2.48*Math.sin(b));
      stone.closePath();
      const wedge=new T.ExtrudeGeometry(stone,{depth:.22,bevelSize:.012,bevelThickness:.016,bevelSegments:1});
      k.add(wedge,"moss",0xd8c6a3,s*2-.11,-.63,mid,0,0,-pi/2);
    }
  }
  const n=k.near?40:20,d=16/n;
  for(let i=0;i<n;i++){
    const z=-8+(i+.5)*d,y=deckHeight(z),a=Math.atan(2.9*z/64);
    k.box("dirt",0xffffff,0,y-.095,z,3.74,.18,d*1.08,0,a);
    for(const s of [-1,1]){
      k.box("stone",rock,s*1.87,y+.24,z,.37,.72,d*1.033,0,a);
      if(k.detail)k.add(new RoundedBoxGeometry(.49,.17,d-.009,1,.036),"moss",0xb6a892,s*1.87,y+.64,z,0,a);
    }
    if(k.near)for(let j=-4;j<=4;j++)
      k.box("stone",0xad9981,j*.36+.045*(i%2),y-.017,z,.333,.055,d-.026,0,a);
  }
}

const cache=new Map<string,T.Group>();
export function shireTier(id:string,lod:number){
  const key=id+"/"+lod;
  let proto=cache.get(key);
  if(!proto){
    const k=new Kit(lod,true);
    if(id===bridge.id)viaduct(k);
    else if(id===inn.id)tavern(k);
    else if(id===mill.id)watermill(k);
    else smial(k,id);
    proto=k.finish();cache.set(key,proto);
  }
  return proto.clone();
}

export function shireModel(id:string){
  const root=new T.Group();
  const masonry=id===bridge.id;
  const {height}=shirePosts(id)[0];
  const post=new T.BoxGeometry(masonry?.52:.22,height,masonry?.64:.28);
  const surface=masonry?"stone":"wood";
  project(post,surface);
  post.setAttribute("color",new T.BufferAttribute(new Float32Array(post.attributes.position.count*3).fill(masonry?2:1.1),3));
  const posts=new T.InstancedMesh(post,buildingMaterial(surface),4);
  posts.castShadow=posts.receiveShadow=true;
  const supports=shirePosts(id).map(({x,y,z})=>new T.Matrix4().makeTranslation(x,y,z));
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach((matrix,i)=>{
      if(!(mask & (1<<i)))posts.setMatrixAt(posts.count++,matrix);
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  let current=-2, wheel:T.Object3D|undefined,foam:T.Object3D|undefined;
  const chimneys:T.Object3D[]=[];
  root.add(posts);
  let level:T.Group|undefined;
  function tick(_:number,time:number,x:number,z:number){
    const distance=Math.hypot(root.position.x-x,root.position.z-z);
    const lod=stableRangeLod(distance,tiers,current,6);
    if(lod!==current){
      const previous=level;
      if(level)root.remove(level);
      root.userData.shirePanes=[];
      root.visible=lod>=0;
      current=lod;chimneys.length=0;wheel=foam=undefined;
      if(lod>=0){
        level=shireTier(id,lod);
        if(previous)crossfadeLevel(root,previous,level,time);
        root.add(level);
        wheel=level.getObjectByName("wheel");
        foam=level.getObjectByName("foam");
        level.traverse(o=>{
          if(o.userData.shireEmissive)root.userData.shirePanes.push(o);
          if(o.name==="smoke")chimneys.push(o);
          if(o instanceof T.Sprite)o.raycast=()=>{};
        });
      }
    }
    advanceCrossfade(root,time);
    if(wheel)wheel.rotation.z=time*.29;
    foam?.children.forEach((p,i)=>{
      const f=(time*1.8+i*.618)%1;
      p.position.set((i%2?1:-1)*(1.21+f*.5),.045+f*(1-f)*1.12,.92*Math.sin(i*13));
      p.scale.setScalar(.52*(1-f*f));
    });
    for(const ch of chimneys)ch.children.forEach((p,i)=>{
      const f=(time*.23+i*.25+Math.abs(root.position.x%7))%1;
      p.position.set(f*f*1.4+.12*Math.sin(time+f*6),f*3.1,0);
      p.scale.setScalar((.28+1.67*f)*(1-f**6));
    });
  }
  return {root,tick};
}

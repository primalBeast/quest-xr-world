import type { AssetTemplate } from "./schema.ts";

// Metres east and south of the rounded survey point. Fronts face local +Z.
export const SHIRE_X=-6253, SHIRE_Z=-2215, WATER_Y=14.2, STREAM_Z=-62;
export const BRIDGE="shire-bridge";
export const doorColors=[0x08734d,0xd39318,0xa63929,0x254fa3,0x994e25,0x157878];
export const tiers=[32,95,360];

function site(id:string,name:string,x:number,z:number,y:number,yaw=Math.PI,scale=1) {
  return {id:"shire-"+id,name,x,z,y,yaw,scale};
}
export const bag=site("bag","Bag End",6,51,42,Math.PI,1.15);
export const holes=[
  // Bagshot Row, then the two wings of the lower lane
  [-69,33,35,.94],[-46,29,34,1.08],[-23,25,31,.87],[30,30,33,1],
  [53,35,36,1.12],[77,31,33,.9],
  [-83,3,25,1.07],[-60,-2,23,.84],[-37,-7,22,1],
  [35,-4,22.5,.94],[58,1,24,1.08],[81,-3,23,.88]
].map(([x,z,y,scale],i)=>site("hole-"+i,"Bagshot Row "+(i+1),x,z,y,Math.PI+.12*Math.sin(i*2),scale));
export const bridge=site("bridge","Hobbiton Stone Bridge",0,STREAM_Z,WATER_Y,0);
// Seat plank centre 0.53 m, plank thickness 0.052 m. Top surface is the sit plane.
export const BENCH_SEAT_TOP=0.556;
export const BENCH_SEAT_FRONT=0.28;
export const BENCH_SEAT_BACK=-0.28;

// The stone bridge is authored on the banks at the waterline. A client overlay,
// terrain snap or stale save must not lift it onto the hillside.
export function seatShireBridge(objects:{id:string;templateId:string;position:{x:number;y:number;z:number};props:{destroyed?:unknown}}[]){
  const item=objects.find(object=>object.id===bridge.id || object.templateId===BRIDGE);
  if(!item || item.props.destroyed===true)return false;
  const x=SHIRE_X+bridge.x,z=SHIRE_Z+bridge.z,y=bridge.y;
  if(item.position.x===x && item.position.y===y && item.position.z===z)return false;
  item.position.x=x;item.position.y=y;item.position.z=z;
  return true;
}
export const mill=site("mill","Hobbiton Watermill",16,-49,15.4);
export const inn=site("inn","The Green Dragon",-13,-81,15.4,0);
export const buildings=[bag,...holes,bridge,mill,inn];
export const shireTemplates:AssetTemplate[]=buildings.map(({id,name},i)=>({
  id,name,category:"building",version:1,interactive:true,movable:false,
  roughness:.86,metalness:0,color:"#"+(i<=12?doorColors[i%6]:0x87684c).toString(16).padStart(6,"0"),
  lod:tiers.map((maxDistance,level)=>({level,maxDistance,primitive:"cabin"}))
}));
export const isShireBuilding=(id:string)=>id.startsWith("shire-") && buildings.some(b=>b.id===id);

export const walks:number[][][]=[
  [[6,51],[6,43],[-6,38],[-29,36],[-36,28],[-30,18],[-13,13],[6,7],[11,-4],[6,-17],[-6,-28],[0,-43],[0,-54],[0,-72],[-6,-74],[-13,-77]],
  [[-69,25],[-46,21],[-30,18],[-13,13],[9,17],[30,22],[53,27],[77,23],[92,13],[94,0],[81,-11],[58,-7],[35,-12],[7,-15]],
  [[-69,25],[-87,17],[-94,6],[-83,-5],[-60,-10],[-37,-15],[-21,-21],[-6,-28]],
  [[0,-43],[4,-34],[4,-26],[6,-17]],
  [[0,-43],[8,-41],[14,-42],[16,-45]]
];
export const footpaths=holes.map(h=>[[h.x,h.z],[h.x+3*Math.sin(h.yaw),h.z-4],[h.x,h.z-8]]);
export function deckHeight(z:number){return 1.28-0.08*(z/8)**2;}
function smooth(v:number){
  v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);
}
function blend(a:number,b:number,t:number){return a+(b-a)*smooth(t);}

// A narrow millrace opens eastward into the broad lobe. The water polygon
// extends into dry banks, letting the actual heightfield cut the shoreline.
function channel(x:number){
  const pond=Math.sqrt(Math.max(0,1-((x-45)/35)**2));
  return {centre:STREAM_Z+1.8*Math.sin(x*.09),width:5.1+10*pond+.55*Math.sin(x*.31)};
}
export function millpond(){
  const banks=[1,-1].map(sign=>Array.from({length:145},(_,i)=>{
    const x=i-60,{centre,width}=channel(x);
    return {x:SHIRE_X+x,z:SHIRE_Z+centre+sign*(width+(sign<0 && x>=-28 && x<0?7:3))};
  }));
  return {y:WATER_Y,rings:[banks[0].concat(banks[1].reverse())]};
}
const homes=[bag,...holes];
export function shireHeight(wx:number,wz:number,base:number){
  const x=wx-SHIRE_X,z=wz-SHIRE_Z;
  if(Math.abs(x)>=132 || z<=-97 || z>=89)return base;
  let y=15.4+Math.max(0,z+45)*.17+Math.max(0,z)*.205;
  y+=.65*Math.sin(x*.12+z*.08)*smooth((z+46)/18);
  y+=1.6*smooth((24-Math.abs(x-6))/14)*smooth((z-23)/16)*smooth((65-z)/20);
  y=blend(y,20.65,(24-Math.hypot(x+6,z+15))/13);
  for(const h of homes){
    const dx=x-h.x,dz=z-h.z;
    if(Math.abs(dx)>20 || Math.abs(dz)>19)continue;
    const w=h===bag?9:6;
    const side=Math.abs(dx*Math.cos(h.yaw)-dz*Math.sin(h.yaw))/h.scale;
    const back=-(dz*Math.cos(h.yaw)+dx*Math.sin(h.yaw))/h.scale;
    const apron=back<0 && h!==bag ? smooth((-back-1.8)/12) : smooth((Math.abs(back)-4)/9);
    const pad=(1-smooth((side-w)/6))*(1-apron);
    // Leave the entrance clear. Rise into the turf cap behind the facade.
    y+=pad*(h.y+3.1*h.scale*smooth((back-.4)/4)-y);
  }
  if(z<-35){
    const {centre,width}=channel(x);
    const quay=3.8*smooth((x+27)/5)*smooth((-x-1)/4);
    const bank=Math.max(Math.max(centre-z-quay,z-centre)-width,-56-x,x-80);
    const bed=blend(11.65,15.4,(bank+3)/5);
    y=blend(y,bed,(6-bank)/4);
    for(const b of [inn,mill]){
      const edge=Math.max(Math.abs(x-b.x)-(b===inn?12:5),Math.abs(z-b.z)-(b===inn?5:4));
      y=blend(y,b.y,(1.8-edge)/1.8);
    }
    // Abutments meet both ends of the deck, keeping the channel open below.
    const span=Math.abs(z-STREAM_Z);
    y=blend(y,15.4,smooth((4-Math.abs(x))/1.6)*smooth((span-5)/2.7)*smooth((19-span)/8));
  }
  const edge=Math.min((132-Math.abs(x))/32,(z+97)/9,(89-z)/28);
  return blend(base,y,edge);
}

export function homeWidth(id:string){
  const variant=(holes.findIndex(h=>h.id===id)+1)%3;
  return id===bag.id?6.7:variant===1?3.2:variant===2?4.1:4.85;
}

// Shared load-bearing points in model space. The existing four-bit frame
// mask tracks the two pairs of jambs, trestles or bridge abutments.
export function shirePosts(id:string){
  return [0,1,2,3].map(i=>{
    const s=i&1?1:-1;
    if(id===BRIDGE)return {x:s*1.93,z:i<2?-6:6,y:.35,height:2.7};
    if(id===inn.id)return {x:s*(i<2?2:5.05),z:i<2?5.45:4.82,y:1.42,height:2.85};
    if(id===mill.id)return {x:s*4.1,z:i<2?3.8:-3.8,y:3,height:6};
    return {x:s*(i<2?1.52:homeWidth(id)-.37),z:.18,y:1.34,height:2.7};
  });
}

// On the fork at the foot of Party Field, looking slightly west of south.
export const shireArrival={x:SHIRE_X+4,z:SHIRE_Z-26,yaw:Math.PI-.31,pitch:.165};
export function shireView(y:number){
  const {x,z,yaw,pitch}=shireArrival;
  const camera={x,y:y+1.62,z};
  return {camera,lookAt:{x:x-45*Math.sin(yaw),y:camera.y+45*Math.tan(pitch),z:z-45*Math.cos(yaw)}};
}

export const scenery={
  "party-tree":"Party Tree","oak-tree":"Hill Oak","blossom-tree":"Crabapple Tree",
  "fruit-tree":"Apple Tree","willow-tree":"Weeping Willow",
  hedge:"Hawthorn Hedge",flowers:"Flower Border",vegetables:"Kitchen Garden",reeds:"Reed Bed",
  fence:"Picket Fence",gate:"Garden Gate",mailbox:"Post Box",lantern:"Lane Lantern",
  laundry:"Washing Line",bench:"Oak Bench",barrow:"Wheelbarrow",barrel:"Coopered Barrel",
  crates:"Produce Crates",wall:"Dry Stone Wall",sign:"No Admittance"
};
export type Kind=keyof typeof scenery;
export function sceneryKind(id:string):Kind|undefined{
  const kind=id.slice(6);
  if(id.startsWith("shire-") && Object.hasOwn(scenery,kind))return kind as Kind;
}
export const portable=new Set<Kind>(["bench","barrow","barrel","crates","sign","mailbox","lantern"]);
export function sceneryRanges(kind:Kind){
  return kind.endsWith("tree")?[37,104,290]:[19,54,112];
}
export const sceneryTemplates:AssetTemplate[]=Object.entries(scenery).map(([key,name])=>{
  const kind=key as Kind,tree=kind.endsWith("tree");
  return {id:"shire-"+kind,name,category:tree?"tree":"prop",version:1,interactive:true,
    movable:portable.has(kind),roughness:.89,metalness:0,color:tree?"#587329":"#94613b",
    lod:sceneryRanges(kind).map((maxDistance,level)=>({level,maxDistance,primitive:tree?"tree":"box"}))};
});

function layout(){
  const out:(ReturnType<typeof site>&{kind:Kind})[]=[];
  const add=(kind:Kind,x:number,z:number,yaw=Math.PI,scale=1,id=kind+"-"+x+"-"+z)=>{
    out.push({...site(id,scenery[kind],x,z,0,yaw,scale),kind});
  };
  add("oak-tree",8,59,1,2.3,"oak");
  add("party-tree",-13,-13,2,3.3,"party-tree");
  for(const [i,h] of homes.entries()){
    const {x,z,yaw}=h;
    const yard=(kind:Kind,dx:number,dz:number,angle=0)=>
      add(kind,x+dx*Math.cos(yaw)+dz*Math.sin(yaw),z+dz*Math.cos(yaw)-dx*Math.sin(yaw),yaw+angle,1,h.id.slice(6)+"-"+kind+(dx<0?"-left":"-right"));
    for(const side of [-1,1]){
      yard("fence",2.65*side,3.75);
      yard("flowers",2.5*side,2.25);
    }
    yard("gate",-1.16,2.92,Math.PI/2);
    yard("mailbox",i?1.42:2.83,4.14);
    yard("vegetables",-5.26,2.6);
    if(i%2===0)yard("bench",4.75,1.55);
    if(i%3===0)yard("laundry",-5,5.2);
    if(i%3===1)yard("barrow",4.9,2.5,.42);
    if(i%3===2)yard("crates",4.8,2.3);
    if(!i){
      yard("sign",1.85,3.87);
      yard("vegetables",6.32,3.4);
      yard("barrow",-3.7,1.3,.43);
    }
    add(i%2?"fruit-tree":"blossom-tree",x+8.3,z-3,i*1.7,1.02+.17*Math.sin(i));
  }
  for(const [x,z] of [[-87,38],[-53,46],[-23,54],[42,56],[86,46],[93,-26],[-75,-26],[-43,-31],[22,-27],[-32,-80],[74,-84]])
    add("oak-tree",x,z,x,1.45+.27*Math.sin(z));
  for(const [x,z] of [[-17,-24],[10,-20],[-26,-12],[21,4],[27,11],[-14,32],[24,40],[-35,-40],[34,-31]])
    add("blossom-tree",x,z,z,1.15);
  for(let j=0;j<3;j++)for(let i=0;i<4;i++)add("fruit-tree",42+i*7+j,44+6*j,i+j*5,1+.13*Math.sin(i+j));
  for(const [x,z] of [[-42,-52],[-19,-54],[27,-44],[53,-43],[74,-48],[61,-81],[31,-82]])
    add("willow-tree",x,z,x,1.55);
  for(let x=-51;x<80;x+=3){
    if(Math.abs(x)<5 || x>10 && x<22)continue;
    for(const side of [-1,1]){
      if(side<0 && x<0 && x>-28)continue;
      const {centre,width}=channel(x);
      add("reeds",x,centre+side*(width+.6),x, .78+.21*Math.cos(x));
    }
  }
  for(const [x,z] of [[-9,-28],[10,-14],[8,5],[-11,15],[-33,27],[10,42],[32,20],[68,22],[-54,21],[-77,-7],[58,-10],[-38,-18],[-3,-53],[3,-53],[-3,-71],[3,-71],[12,-40]])
    add("lantern",x,z,x);
  for(const [x,z] of [[-20,-74],[-18,-74],[11,-43],[21,-44],[-16,-10],[17,47]]){
    add("barrel",x,z);
    add("crates",x+.92,z,.23);
  }
  for(const [x,z] of [[-9,-10],[-2,-23],[-9,-74],[29,-40]])add("bench",x,z,x);
  for(const side of [-1,1]){
    add("fence",4+3.3*side,-22,-1.36);
    add("flowers",4+2.72*side,-22,-1.36);
    add("flowers",4+3.08*side,-20.1,-1.36);
  }
  add("lantern",7.95,-23,Math.PI);
  // Follow each verge with overlapping sections. Sample each foot independently.
  for(const [x,z,dx,dz,n] of [[-12,-27,-2.18,1,10],[12,-18,2.36,.22,10],[36,18,2.36,.51,16],
    [-69,21,2.36,-.45,14],[30,-16,2.36,.48,16],[-32,41,2.36,.12,12],[32,40,2.36,0,18],[-1,-32,.82,-2.27,4]]){
    for(let i=0;i<n;i++)add(z===41 || z===-32?"wall":"hedge",x+i*dx,z+i*dz,-Math.atan2(dz,dx),1);
  }
  return out;
}
export const scenerySites=layout();

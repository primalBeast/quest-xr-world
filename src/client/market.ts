import { staffMarket } from "./shopkeepers.ts";
import * as T from "three";
import { market } from "../shared/market.ts";
import { stallSections } from "./chalets.ts";
import { frame } from "./collapse.ts";

const cache:T.Group[]=[];
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const gold=0xf3b846, cream=0xffedc6, snow=0xeef8ff, pine=0x164431;
const stripe=new T.BoxGeometry(.208,.13,1.36);
const powderLayer=new T.BoxGeometry(3.57,.213,1.37);
const cylinder=new T.CylinderGeometry(1,1,1,12);
const cone=new T.ConeGeometry(1,1,8);
const loop=new T.TorusGeometry(1,.21,5,12);
const gem=new T.IcosahedronGeometry(1,0);

function paintedSign(name:string,color:number) {
  const board=document.createElement("canvas");
  board.width=512; board.height=112;
  const g=board.getContext("2d")!;
  g.fillStyle="#"+new T.Color(color).getHexString();
  g.fillRect(0,0,512,112);
  g.strokeStyle="#f5c375"; g.lineWidth=4;
  g.strokeRect(6,6,500,100);
  g.font="bold 72px Georgia, serif"; g.textAlign="center";
  g.fillStyle="#fff1bf";
  g.fillText(name.toUpperCase(),256,81,382);
  for(const x of [39,473]) g.fillText("✦",x,79,36);
  const map=new T.CanvasTexture(board);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const sign=new T.Mesh(new T.BoxGeometry(1.78,.39,.062),new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffdbac,emissiveIntensity:.34}));
  sign.name=name;
  sign.position.set(0,2.26,1.204);
  return sign;
}

function build(index:number) {
  const {name,color,id,yaw}=market[index];
  const root=new T.Group();
  root.name=name+" Stall";
  root.rotation.y=yaw;
  root.userData.objectId=id;
  frame(root,false,false,true);
  const sections=stallSections();
  const {wood,trim,stock,glow,roof,cap}=sections;
  const palette=[color,gold,0xe23835,0x459f86,cream];
  wood.box(0,.59,-.83,2.95,3.12,.15,0xcbab94);
  wood.box(0,.02,.77,2.93,1.69,.22,0xf9d491);
  wood.box(0,.89,.8,3.27,.105,.61,0xffdeb4);
  wood.box(0,.01,0,3.11,.22,1.91,0xcc996d);
  wood.box(0,.22,.16,.88,.2,.575,0xc89c7a);
  trim.box(0,.8,.902,2.87,.102,.04,color);
  trim.box(0,.264,.902,2.87,.071,.04,color);
  for (const side of [-1,1]) {
    wood.box(side*1.46,.01,0,.18,1.68,1.57,0xd4b69c);
    wood.box(0,2.14,side*.89,3.24,.2,.22,0xcea780);
    trim.rod(v(side*1.44,1.63,.83),v(side*.95,2.14,.83),.09,color);
    const a=new T.Quaternion().setFromAxisAngle(v(1,0,0),side*.45);
    for(let j=-8;j<=8;j++) {
      const x=.207*j;
      roof.add(stripe,j%2?cream:color,v(x,2.48,side*.575),v(1,1,1),a);
      roof.box(x,2.104,side*1.167,.208,.216,.065,j%2?cream:color);
      roof.add(gem,j%2?cream:color,v(x,2.006,side*1.167),v(.116,.071,.04));
      cap.add(gem,snow,v(x,2.307,side*1.163),v(.193,.092+.035*Math.sin(j*4),.13));
    }
    cap.add(powderLayer,snow,v(0,2.525,side*.575),v(1,1,1),a);
    for(const x of [-1.31,1.31]) {
      trim.rod(v(x,2.096,side*1.076),v(x,1.868,side*1.076),.019,gold);
      trim.add(cone,gold,v(x,1.865,side*1.076),v(.144,.116,.144));
      glow.add(cylinder,0xffb34b,v(x,1.708,side*1.076),v(.086,.215,.086));
      trim.box(x,1.583,side*1.076,.221,.045,.22,gold);
    }
  }
  cap.box(0,2.837,0,3.59,.162,.16,snow);
  // Each booth carries its own illuminated arch so it travels with the frame.
  for(let j=0;j<=40;j++){
    const x=(j-20)*.085;
    const y=2.39+.48*(1-x*x/2.89);
    trim.bead(v(x,y,1.19),.108,j%2?pine:0x266340);
    if(j%2===0) glow.bead(v(x,y,1.297),.033,j%4?0xffc657:0xff783e);
    else if(j%3===0) trim.bead(v(x,y-.066,1.279),.061,0xc72035);
  }
  function tip(n:number){
    const r=n%2?.133:.307;
    return v(Math.sin(n*Math.PI/5)*r,2.924+Math.cos(n*Math.PI/5)*r,1.337);
  }
  for(let j=0;j<10;j++) glow.rod(tip(j),tip(j+1),.039,0xffbc46);
  for(let j=0;j<=48;j++) {
    const x=j/17-1.41;
    const y=.756-.295*Math.abs(Math.sin(j*Math.PI/24));
    trim.bead(v(x,y,.989),.091,j%2?pine:0x236449);
    if(j%4===0) stock.bead(v(x,y,1.078),.057,j%8?gold:0xd71938);
    else if(j%2===0) glow.bead(v(x,y,1.069),.023,0xffad43);
    glow.bead(v(x*1.2,1.96-.13*Math.sin(j*Math.PI/48),-.37),.027,j%3?0xffbc64:0xff4924);
  }
  for(const y of [1.005,1.477]) wood.box(0,y,-.511,2.69,.067,.46,0xf7bf82);
  for(let row=0;row<3;row++) for(let j=0;j<7;j++){
    if(j===3) continue; // Clear the central workspace and space behind the hat.
    const x=(j-3)*.383, z=row===0?.784:-.46, y=[.946,1.04,1.512][row];
    const c=palette[(j+row*2)%5];
    if(index===0) {
      stock.add(cylinder,c,v(x,y+.101,z),v(.097,.202,.097));
      stock.add(loop,c,v(x+.097,y+.102,z),v(.055,.067,.055));
      stock.add(cylinder,0x582915,v(x,y+.204,z),v(.089,.01,.089));
      for(let k=-1;k<=1;k++) stock.box(x+k*.044,y+.225,z+.017*(k%2),.04,.036,.042,cream,k*.39);
      stock.rod(v(x-.05,y+.19,z),v(x+.02,y+.329,z),.02,0xaa5221);
    } else if(index===1 && j%2===0) {
      stock.box(x,y+.176,z,.143,.186,.118,c);
      stock.bead(v(x,y+.296,z),.076,0xf2bb81);
      stock.add(cylinder,0x28212a,v(x,y+.39,z),v(.088,.105,.082));
      stock.box(x,y+.359,z+.079,.16,.024,.02,gold);
      for(const s of [-1,1]){
        stock.box(x+s*.044,y+.055,z,.051,.107,.064,0x1a223b);
        stock.bead(v(x+s*.027,y+.303,z+.065),.012,0x181313);
      }
    } else if(index===2) {
      stock.add(gem,c,v(x,y+.124,z),v(.123,.123,.123));
      stock.add(cylinder,gold,v(x,y+.253,z),v(.039,.041,.039));
      glow.bead(v(x-.046,y+.181,z+.087),.018,cream);
    } else if(index===3) {
      const h=.17+((j+row)%3)*.072;
      stock.add(cylinder,j%2?cream:0xda5037,v(x,y+h/2,z),v(.067,h,.067));
      stock.add(cylinder,gold,v(x,y+.025,z),v(.079,.05,.079));
      glow.add(cone,0xff9c34,v(x,y+h+.047,z),v(.03,.099,.03));
    } else {
      stock.box(x,y+.114,z,.251,.223,.213,c);
      stock.box(x,y+.115,z,.047,.231,.221,cream);
      stock.box(x,y+.114,z,.258,.039,.222,cream);
      stock.bead(v(x,y+.254,z),.05,gold);
    }
  }
  for(const batch of Object.values(sections)) batch.finish(root);
  root.add(paintedSign(name,color));
  return root;
}

export function marketStall(i:number) {
  cache[i]??=build(i);
  const root=cache[i].clone();
  const cap=root.getObjectByName("Powder")!;
  cap.userData.base=cap.position.y;
  staffMarket(root,i);
  return root;
}

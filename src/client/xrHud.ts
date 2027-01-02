import * as T from "three";
import type {XrContext} from "./xr.ts";
import {weapons, type Weapon} from "./gravity.ts";
import type {BuildTool} from "./toolHints.ts";
import {carveRadius} from "../shared/terrain.ts";
import type {VrHand} from "../shared/vrControllerConfig.ts";

const rows=6, top=78, stride=76;
const mint="#83ffe1", gold="#ffd487", ice="#a9dcff", white="#f7fcff";
const tools:BuildTool[]=["place","raise","lower","carve","paint","water","speak"];
const choices:(Weapon|BuildTool|"Close")[]=[...weapons,"select","Close",...tools];
const title=(v:string)=>v==="select"?"Bare hand":v==="raise"?"Raise / Lower":v[0].toUpperCase()+v.slice(1);
export function listRow(v:number){
  const row=Math.floor(((1-v)*600-top)/stride);
  return row>=0 && row<rows ? row : -1;
}
export function sliderLevel(u:number){
  return 1+Math.round(T.MathUtils.clamp((u*720-63)/594,0,1)*9);
}

function pill(g:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,color:string|CanvasGradient){
  g.fillStyle=color;
  g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
}

// Lightweight unlit cards retain their contrast through exposure changes and fog.
function card(parent:T.Group,w:number,h:number,x:number,y:number,width:number){
  const canvas=document.createElement("canvas");
  canvas.width=w; canvas.height=h;
  const g=canvas.getContext("2d")!;
  const wash=g.createLinearGradient(0,0,w,h);
  if(wash){
    wash.addColorStop(0,"#19364a");
    wash.addColorStop(.56,"#0c1e32");
    wash.addColorStop(1,"#091423");
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;
  const mesh=new T.Mesh(new T.PlaneGeometry(width,width*h/w),new T.MeshBasicMaterial({
    map:texture,transparent:true,opacity:1,depthTest:false,depthWrite:false,toneMapped:false,fog:false
  }));
  mesh.position.set(x,y,-1.35);
  mesh.renderOrder=1000;
  mesh.userData.ui=true;
  parent.add(mesh);
  let last="";
  function redraw(key:string,hot=false){
    const next=key+":"+hot;
    if(last===next)return false;
    last=next;
    g.clearRect(0,0,w,h);
    const radius=Math.min(34,h/3);
    pill(g,0,0,w,h,radius,"#020b16");
    pill(g,3,3,w-6,h-6,radius-3,hot?gold:"#55758b");
    const rim=hot?9:5;
    pill(g,rim,rim,w-2*rim,h-2*rim,radius-rim,hot?"#243948":wash ?? "#0b192a");
    g.lineCap="round";g.lineJoin="round";
    texture.needsUpdate=true;
    return true;
  }
  function label(text:string,x:number,y:number,size:number,color=white,width=w-x-22){
    g.fillStyle=color;g.font="bold "+size+"px system-ui, sans-serif";
    g.fillText(text,x,y,width);
  }
  return {mesh,g,redraw,label};
}

function badge(c:ReturnType<typeof card>,i:number,value:string,hot:boolean){
  if(!c.redraw(value,hot))return;
  const g=c.g,accent=[gold,ice,mint,gold][i];
  pill(g,18,25,72,72,24,"#20394b");
  g.strokeStyle=accent;g.lineWidth=5;g.beginPath();
  if(i===0){
    g.arc(54,61,23,0,Math.PI*2);
    g.moveTo(54,46);g.lineTo(54,61);g.lineTo(65,67);
  }else if(i===1){
    g.moveTo(37,76);g.bezierCurveTo(21,76,21,54,37,54);
    g.bezierCurveTo(40,31,70,34,70,53);g.bezierCurveTo(88,53,88,76,70,76);g.closePath();
  }else{
    c.label(i===2?"L":"R",41,76,42,accent);
    g.moveTo(423,54);g.lineTo(433,64);g.lineTo(423,74);
  }
  g.stroke();
  const [item,held]=value.split(" · ");
  c.label(held?item.toUpperCase():["TIME","WEATHER","LEFT HAND","RIGHT HAND"][i],107,46,25,accent,290);
  c.label(held??item,105,94,43,white,i<2?330:304);
}

export function xrHud(ctx:XrContext,equip?:(hand:VrHand,choice:Weapon|BuildTool)=>void){
  const root=new T.Group();
  ctx.xrRig.add(root);
  root.visible=false;
  const cards=[[-.58,.405],[.58,.405],[-.58,-.49],[.58,-.49]].map(([x,y])=>card(root,464,124,x,y,.43));
  const icon=card(root,146,126,0,.405,.134);
  const list=card(root,560,600,-.535,0,.54);
  const slider=card(root,720,192,0,-.49,.69);
  const picker=card(root,880,686,0,0,.85);
  let enabled=false,menu=false;
  let picking:VrHand|null=null;
  try{enabled=localStorage.getItem("quest.hud")==="on";}catch{}
  function toggle(){
    enabled=!enabled;statusAt=0;picking=null;
    try{localStorage.setItem("quest.hud",enabled?"on":"off");}catch{}
  }
  const ray=new T.Raycaster();
  let offset=0,precision=1,previous=false,selected="",refresh=0,statusAt=0;
  let items:ReturnType<XrContext["templates"]>=[];
  const scrolling={left:false,right:false};
  const capture:Record<VrHand,T.Object3D|null>={left:null,right:null};
  const hits:Record<VrHand,T.Intersection|null>={left:null,right:null};
  const values=["","","",""];
  let hover=-1,level=0,choice=-1;
  const hot=new Set<T.Object3D>();
  const targets:T.Mesh[]=[];
  function begin(open:boolean,place:boolean,carve:boolean,left:string,right:string){
    root.visible=ctx.renderer.xr.isPresenting;
    const head=ctx.renderer.xr.getCamera();
    // Three copies the first XR view into the array camera before the frame callback.
    // Both individual eye poses are in the same local space as the rig's controllers.
    const eyes=head.cameras;
    if(eyes?.length===2){
      root.position.lerpVectors(eyes[0].position,eyes[1].position,.5);
      root.quaternion.slerpQuaternions(eyes[0].quaternion,eyes[1].quaternion,.5);
    }else{
      root.position.copy(head.position);root.quaternion.copy(head.quaternion);
    }
    menu=open;
    if(menu)picking=null;
    icon.mesh.position.set(menu ? .68 : 0,menu?0:.405,-1.35);
    picker.mesh.visible=!!picking;
    picker.mesh.position.x=picking==="left"?-.37:.37;
    list.mesh.visible=!menu && !picking && place;
    slider.mesh.visible=!menu && !picking && carve;
    hover=choice=-1;level=0;hot.clear();
    const now=performance.now();
    for(const [i,c] of cards.entries()){
      c.mesh.visible=enabled;
      c.mesh.position.x=(i%2?1:-1)*(menu ? .725 : .58);
    }
    if(enabled && now>=statusAt){
      const {time,weather}=ctx.menuStatus();
      values[0]=time;values[1]=weather;
      statusAt=now+200;
    }
    values[2]=left;values[3]=right;
    if(list.mesh.visible){
      const id=ctx.getTemplateId();
      if(!previous || now>=refresh || selected!==id){
        items=ctx.templates();
        refresh=now+500;
        if(!previous || selected!==id)offset=Math.floor(Math.max(0,items.findIndex(t=>t.id===id))/rows)*rows;
        selected=id;
        offset=Math.min(offset,lastPage());
      }
    }
    previous=place;
    targets.length=0;
    targets.push(icon.mesh);
    if(enabled && !menu)targets.push(cards[0].mesh,cards[1].mesh,cards[2].mesh,cards[3].mesh);
    if(picker.mesh.visible)targets.push(picker.mesh);
    if(list.mesh.visible)targets.push(list.mesh);
    if(slider.mesh.visible)targets.push(slider.mesh);
    root.updateWorldMatrix(true,true);
  }
  function lastPage(){return Math.floor(Math.max(0,items.length-1)/rows)*rows;}
  function aim(hand:VrHand,controller:T.Object3D|null,y:number,down:boolean,press:boolean){
    hits[hand]=null;
    if(!down)capture[hand]=null;
    if(Math.abs(y)<.3 || !list.mesh.visible || !controller)scrolling[hand]=false;
    if(!controller)return;
    controller.updateWorldMatrix(true,false);
    ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    ray.ray.direction.set(0,0,-1).transformDirection(controller.matrixWorld);
    const hit=ray.intersectObjects(targets,false)[0];
    if(!hit?.uv){
      // Dismiss the equipment panel without firing through it.
      if(press && picking){picking=null;capture[hand]=picker.mesh;}
      return;
    }
    hits[hand]=hit;
    hot.add(hit.object);
    if(press)capture[hand]=hit.object;
    if(hit.object===icon.mesh){
      if(press)toggle();
    }else if(hit.object===cards[0].mesh || hit.object===cards[1].mesh){
      if(press)ctx.changeSky(hit.object===cards[0].mesh?"time":"weather");
    }else if(hit.object===cards[2].mesh || hit.object===cards[3].mesh){
      const target=hit.object===cards[2].mesh?"left":"right";
      if(press)picking=picking===target?null:target;
    }else if(hit.object===picker.mesh){
      const x=hit.uv.x*880,py=(1-hit.uv.y)*686;
      const row=Math.floor((py-90)/82);
      const col=x<440?0:1;
      const within=x-18-col*428;
      choice=py<90 && x>770 ? 6 : row>=0 && row<7 && (py-90)%82<74 && within>=0 && within<416 ? row+col*7 : -1;
      if(press && choice>=0 && picking){
        const entry=choices[choice];
        if(entry!=="Close")equip?.(picking,entry);
        picking=null;
      }
    }else if(hit.object===list.mesh){
      if(Math.abs(y)>.5 && !scrolling[hand]){
        scrolling[hand]=true;
        offset=T.MathUtils.clamp(offset+Math.sign(y)*rows,0,lastPage());
      }
      hover=listRow(hit.uv.y);
      const item=items[offset+hover];
      if(press && hover>=0 && item){
        selected=item.id;
        ctx.setTemplateId(selected);
      }
    }else{
      level=sliderLevel(hit.uv.x);
      if(capture[hand]===slider.mesh && precision!==level){
        precision=level;
        ctx.setPrecision(precision);
      }
    }
  }
  function draw(){
    const iconHot=hot.has(icon.mesh);
    icon.mesh.material.opacity=iconHot?1:0.38;
    if(icon.redraw(String(enabled),iconHot)){
      const g=icon.g;
      g.strokeStyle=iconHot?(enabled?mint:ice):"rgba(169,220,255,0.55)";g.lineWidth=iconHot?5:3;
      g.beginPath();
      g.moveTo(34,48);g.quadraticCurveTo(73,5,112,48);g.quadraticCurveTo(73,91,34,48);
      g.moveTo(85,48);g.arc(73,48,12,0,Math.PI*2);
      if(!enabled){g.moveTo(41,76);g.lineTo(105,20);}
      g.stroke();
      icon.label("HUD",38,106,iconHot?28:22,iconHot?white:"rgba(247,252,255,0.62)");
    }
    if(enabled)cards.forEach((c,i)=>badge(c,i,values[i],hot.has(c.mesh)));
    if(picking){
      const current=values[picking==="left"?2:3].split(" · ")[0];
      if(!picker.redraw(picking+choice+current))return;
      picker.label(picking==="left"?"LEFT HAND":"RIGHT HAND",32,56,35,mint);
      picker.label("×",810,59,48);
      choices.forEach((v,i)=>{
        const x=i<7?18:446,y=90+i%7*82;
        const active=title(v)===current || (v==="select" && current==="Bare");
        pill(picker.g,x,y,416,74,17,choice===i?"#80511d":active?"#15574f":"#1c3349");
        picker.label((active?"✓  ":"")+title(v),x+22,y+49,34,v==="Close"?gold:i>=7?mint:white,372);
      });
      return;
    }
    if(list.mesh.visible){
      const shown=items.slice(offset,offset+rows);
      if(!list.redraw([offset,hover,selected,items.length,...shown.map(t=>t.name+t.department)].join("|")))return;
      list.label("PLACE",24,50,32,mint);
      list.label(items.length?"Page "+(1+offset/rows)+" / "+Math.ceil(items.length/rows):"Empty",315,50,29,gold);
      shown.forEach((t,i)=>{
        const y=top+i*stride;
        pill(list.g,15,y,530,stride-4,14,i===hover?"#80511d":t.id===selected?"#15574f":"#1c3349");
        list.label(t.department,31,y+25,22,mint);
        list.label((t.id===selected?"✓  ":"")+t.name,31,y+59,31);
      });
      list.label("Stick to page   ·   Trigger to select",24,577,26,gold);
    }
    if(slider.mesh.visible && slider.redraw(precision+"/"+level)){
      slider.label("CARVE    "+precision+" / 10",26,43,29,mint);
      slider.label(carveRadius(precision).toFixed(2)+" m radius",480,43,26,gold);
      const g=slider.g;
      g.fillStyle="#749399";g.fillRect(63,92,594,6);
      g.fillStyle=mint;g.fillRect(63,92,(precision-1)*66,6);
      for(let i=1;i<=10;i++){
        g.fillStyle=i===level?gold:i<=precision?mint:"#abbfc2";
        g.beginPath();g.arc(63+(i-1)*66,95,i===precision?18:10,0,2*Math.PI);g.fill();
      }
      slider.label("Smooth",26,165,27);
      slider.label("Trigger + drag",263,165,25,mint);
      slider.label("Precise",593,165,27);
    }
  }
  return {root,toggle,enabled:()=>enabled,begin,aim,draw,hits,
    busy:(hand:VrHand)=>!!capture[hand] || !!hits[hand],scrolling};
}

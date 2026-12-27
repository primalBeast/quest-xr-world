import * as T from "three";
import type {XrContext} from "./xr.ts";
import {carveRadius} from "../shared/terrain.ts";
import type {VrHand} from "../shared/vrControllerConfig.ts";

const rows=6, top=78, stride=76;
export function listRow(v:number){
  const row=Math.floor(((1-v)*600-top)/stride);
  return row>=0 && row<rows ? row : -1;
}
export function sliderLevel(u:number){
  return 1+Math.round(T.MathUtils.clamp((u*720-63)/594,0,1)*9);
}

// Each card uploads only when the displayed value changes.
function card(parent:T.Group,w:number,h:number,x:number,y:number,width:number){
  const canvas=document.createElement("canvas");
  canvas.width=w; canvas.height=h;
  const g=canvas.getContext("2d")!;
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;
  const mesh=new T.Mesh(new T.PlaneGeometry(width,width*h/w),new T.MeshBasicMaterial({
    map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,fog:false
  }));
  mesh.position.set(x,y,-1.35);
  mesh.renderOrder=1000;
  mesh.userData.ui=true;
  parent.add(mesh);
  let last="";
  function redraw(key:string){
    if(last===key)return false;
    last=key;
    g.clearRect(0,0,w,h);
    g.fillStyle="rgba(6,22,31,.9)";
    g.beginPath();g.roundRect(0,0,w,h,24);g.fill();
    texture.needsUpdate=true;
    return true;
  }
  function label(text:string,x:number,y:number,size:number,color="#fff",width=w-x-22){
    g.fillStyle=color;g.font="600 "+size+"px sans-serif";
    g.fillText(text,x,y,width);
  }
  return {mesh,g,redraw,label};
}

export function xrHud(ctx:XrContext){
  const root=new T.Group();
  ctx.xrRig.add(root);
  root.visible=false;
  const mint="#8deed5",gold="#ffd391";
  const cards=[[-.69,.62],[.69,.62],[-.69,-.62],[.69,-.62]].map(([x,y])=>card(root,448,104,x,y,.46));
  const list=card(root,560,600,-.665,0,.59);
  const slider=card(root,720,192,0,-.53,.79);
  let enabled=false;
  try{enabled=localStorage.getItem("quest.hud")==="on";}catch{}
  function toggle(){
    enabled=!enabled;statusAt=0;
    try{localStorage.setItem("quest.hud",enabled?"on":"off");}catch{}
  }
  const ray=new T.Raycaster();
  let offset=0,precision=1,previous="",selected="",refresh=0,statusAt=0;
  let items:ReturnType<XrContext["templates"]>=[];
  const scrolling={left:false,right:false};
  const capture={left:false,right:false},repeat={left:0,right:0};
  const hits:Record<VrHand,T.Intersection|null>={left:null,right:null};
  let hover=-1,level=0;
  function begin(open:boolean,tool:string,left:string,right:string){
    root.visible=ctx.renderer.xr.isPresenting;
    const head=ctx.renderer.xr.getCamera();
    root.position.copy(head.position);root.quaternion.copy(head.quaternion);
    list.mesh.visible=!open && tool==="place";
    slider.mesh.visible=!open && tool==="carve";
    hover=-1;level=0;
    const now=performance.now();
    for(const c of cards)c.mesh.visible=enabled;
    if(enabled && now>=statusAt){
      const {time,weather}=ctx.menuStatus();
      [time,weather,left,right].forEach((value,i)=>{
        const c=cards[i];
        if(!c.redraw(value))return;
        c.label(["TIME","WEATHER","LEFT","RIGHT"][i],23,33,23,mint);
        c.label(value,22,81,39);
      });
      statusAt=now+150;
    }
    if(list.mesh.visible){
      const id=ctx.getTemplateId();
      if(previous!==tool || now>=refresh || selected!==id){
        items=ctx.templates();
        refresh=now+500;
        if(previous!==tool || selected!==id)offset=items.findIndex(t=>t.id===id)-2;
        selected=id;
        offset=T.MathUtils.clamp(offset,0,Math.max(0,items.length-rows));
      }
    }
    previous=open?"":tool;
    if(list.mesh.visible || slider.mesh.visible)root.updateWorldMatrix(true,true);
  }
  function aim(hand:VrHand,controller:T.Object3D|null,y:number,down:boolean,press:boolean){
    hits[hand]=null;
    if(!down)capture[hand]=false;
    if(Math.abs(y)<.35 || !list.mesh.visible || !controller)scrolling[hand]=false;
    const panel=list.mesh.visible?list:slider.mesh.visible?slider:null;
    if(!controller || !panel){repeat[hand]=0;return;}
    controller.updateWorldMatrix(true,false);
    ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    ray.ray.direction.set(0,0,-1).transformDirection(controller.matrixWorld);
    const hit=ray.intersectObject(panel.mesh,false)[0];
    if(!hit?.uv){repeat[hand]=0;return;}
    hits[hand]=hit;
    if(press)capture[hand]=true;
    if(panel===list){
      const now=performance.now();
      if(Math.abs(y)<.35)repeat[hand]=0;
      else if(now>=repeat[hand]){
        scrolling[hand]=true;
        offset=T.MathUtils.clamp(offset+Math.sign(y),0,Math.max(0,items.length-rows));
        repeat[hand]=now+(repeat[hand]?190:350);
      }
      hover=listRow(hit.uv.y);
      const item=items[offset+hover];
      if(press && hover>=0 && item){
        selected=item.id;
        ctx.setTemplateId(selected);
      }
    }else{
      level=sliderLevel(hit.uv.x);
      if(capture[hand] && precision!==level){
        precision=level;
        ctx.setPrecision(precision);
      }
    }
  }
  function draw(){
    if(list.mesh.visible){
      const shown=items.slice(offset,offset+rows);
      if(!list.redraw([offset,hover,selected,items.length,...shown.map(t=>t.name+t.department)].join("|")))return;
      list.label("PLACE",24,50,32,mint);
      list.label(items.length?(offset+1)+"–"+(offset+shown.length)+" / "+items.length:"Empty",334,50,29,gold);
      shown.forEach((t,i)=>{
        const y=top+i*stride;
        list.g.fillStyle=i===hover?"#835624":t.id===selected?"#21645d":"#193441";
        list.g.fillRect(12,y,536,stride-3);
        list.label(t.department,28,y+25,21,mint);
        list.label((t.id===selected?"✓  ":"")+t.name,28,y+59,30);
      });
      list.label("Stick to scroll   ·   Trigger to select",24,577,26,gold);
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
    busy:(hand:VrHand)=>capture[hand] || !!hits[hand],scrolling};
}

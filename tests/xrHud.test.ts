import {expect,it,vi} from "vitest";
import * as T from "three";
import {listRow,sliderLevel,xrHud} from "../src/client/xrHud.ts";
import type {XrContext} from "../src/client/xr.ts";

it("aligns all ten thumb stops and six list rows with the panel texture",()=>{
  for(let i=0;i<10;i++)expect(sliderLevel((63+i*66)/720)).toBe(i+1);
  for(let i=0;i<6;i++)expect(listRow(1-(78+i*76+38)/600)).toBe(i);
  expect(listRow(.98)).toBe(-1);
  expect(listRow(.03)).toBe(-1);
});

it("scrolls only over Place, takes either trigger, and follows headset orientation with the menu open",()=>{
  const g=new Proxy({},{get:()=>()=>{}});
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>g})});
  const saved=new Map();
  vi.stubGlobal("localStorage",{getItem:(k:string)=>saved.get(k),setItem:(k:string,v:string)=>saved.set(k,v)});
  try{
    const rig=new T.Group(),camera=new T.PerspectiveCamera(),wand=new T.Group();
    const items=Array.from({length:10},(_,i)=>({id:String(i),name:"Design "+i,department:"Plants"}));
    let selected="0";
    const ctx={xrRig:rig,renderer:{xr:{isPresenting:true,getCamera:()=>camera}},
      menuStatus:()=>({time:"12:00",weather:"Clear"}),templates:()=>items,
      getTemplateId:()=>selected,setTemplateId:(s:string)=>{selected=s;}} as unknown as XrContext;
    const hud=xrHud(ctx);
    expect(hud.enabled()).toBe(false);
    hud.begin(false,"place","Place","Place");
    hud.aim("right",wand,1,false,false);
    expect(hud.busy("right")).toBe(false);
    wand.lookAt(-.665,.19,-1.35);wand.rotateY(Math.PI);
    hud.aim("left",wand,1,false,false);
    hud.aim("left",wand,0,true,true);
    expect(selected).toBe("1");
    hud.aim("right",wand,1,true,true);
    hud.draw();
    expect(selected).toBe("2");
    camera.rotation.y=1;
    hud.toggle();
    hud.begin(true,"place","Place","Place");
    expect(hud.root.quaternion.equals(camera.quaternion)).toBe(true);
    expect(hud.root.children.filter(m=>m.visible)).toHaveLength(4);
    expect(xrHud(ctx).enabled()).toBe(true);
  }finally{vi.unstubAllGlobals();}
});

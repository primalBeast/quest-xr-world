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
    const items=Array.from({length:15},(_,i)=>({id:String(i),name:"Design "+i,department:"Plants"}));
    let selected="0";
    const ctx={xrRig:rig,renderer:{xr:{isPresenting:true,getCamera:()=>camera}},
      menuStatus:()=>({time:"12:00",weather:"Clear"}),templates:()=>items,
      getTemplateId:()=>selected,setTemplateId:(s:string)=>{selected=s;}} as unknown as XrContext;
    const hud=xrHud(ctx);
    expect(hud.enabled()).toBe(false);
    hud.begin(false,true,false,"Place","Place");
    hud.aim("right",wand,1,false,false);
    expect(hud.busy("right")).toBe(false);
    wand.lookAt(-.535,.175,-1.35);wand.rotateY(Math.PI);
    hud.aim("left",wand,1,false,false);
    hud.aim("left",wand,1,false,false); // Holding the stick must not skip a page.
    hud.aim("left",wand,0,true,true);
    expect(selected).toBe("6");
    hud.aim("right",wand,1,true,true);
    hud.draw();
    expect(selected).toBe("12"); // The last partial page starts at 12, never 9.
    hud.aim("right",wand,0,false,false);
    hud.aim("right",wand,-1,true,true);
    expect(selected).toBe("6");
    camera.rotation.y=1;
    hud.toggle();
    hud.begin(true,true,false,"Place","Place");
    expect(hud.root.quaternion.equals(camera.quaternion)).toBe(true);
    expect(hud.root.children.filter(m=>m.visible)).toHaveLength(5);
    expect(xrHud(ctx).enabled()).toBe(true);
  }finally{vi.unstubAllGlobals();}
});

it("uses the stereo midpoint and keeps a readable toggle when the other cards are hidden",()=>{
  const g=new Proxy({},{get:()=>()=>{}});
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>g})});
  try{
    const eyes=[new T.PerspectiveCamera(),new T.PerspectiveCamera()];
    eyes[0].position.set(.168,1.6,-.2);eyes[1].position.set(.232,1.6,-.2);
    eyes[0].rotation.y=-.05;eyes[1].rotation.y=.05;
    const head=new T.ArrayCamera(eyes);
    head.position.copy(eyes[0].position);
    const ctx={xrRig:new T.Group(),renderer:{xr:{isPresenting:true,getCamera:()=>head}},
      menuStatus:()=>({time:"00:00",weather:"Clear"})} as unknown as XrContext;
    const hud=xrHud(ctx);
    const begin=()=>hud.begin(false,false,false,"Gravity","Pulse");
    begin();
    expect(hud.root.position.x).toBeCloseTo(.2);
    expect(hud.root.quaternion.angleTo(new T.Quaternion())).toBeCloseTo(0);
    const visible=()=>hud.root.children.filter(c=>c.visible) as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>[];
    expect(visible()).toHaveLength(1);
    const wand=new T.Group();
    wand.position.copy(hud.root.position);
    wand.lookAt(.2,2.005,-1.55);wand.rotateY(Math.PI);
    hud.aim("right",wand,0,true,true);
    begin();hud.draw();
    expect(visible()).toHaveLength(5);
    for(const c of visible()){
      expect(c.material.toneMapped || c.material.fog || c.material.depthTest).toBe(false);
      expect(c.position.y).toBeLessThan(.45);
      expect(Math.abs(c.position.x)+c.geometry.parameters.width/2).toBeLessThan(.81);
    }
    hud.aim("left",wand,0,true,true);
    begin();
    expect(visible()).toHaveLength(1);
  }finally{vi.unstubAllGlobals();}
});

it("randomizes time or weather when a HUD card is triggered",()=>{
  const g=new Proxy({},{get:()=>()=>{}});
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>g})});
  try{
    const changeSky=vi.fn();
    const camera=new T.PerspectiveCamera();
    camera.position.set(0,1.6,0);
    const ctx={xrRig:new T.Group(),renderer:{xr:{isPresenting:true,getCamera:()=>camera}},
      menuStatus:()=>({time:"10:30",weather:"Clear"}),changeSky} as unknown as XrContext;
    const hud=xrHud(ctx);
    hud.toggle();
    hud.begin(false,false,false,"Gravity","Gravity");
    const wand=new T.Group();
    wand.position.set(0,1.6,0);
    wand.lookAt(-.58,2.005,-1.35);wand.rotateY(Math.PI);
    hud.aim("right",wand,0,true,true);
    wand.lookAt(.58,2.005,-1.35);wand.rotateY(Math.PI);
    hud.aim("left",wand,0,true,true);
    expect(changeSky.mock.calls).toEqual([["time"],["weather"]]);
  }finally{vi.unstubAllGlobals();}
});

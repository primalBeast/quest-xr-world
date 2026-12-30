import {animateShopkeeper} from "../src/client/shopkeepers.ts";
import { expect,it,vi } from "vitest";
import * as T from "three";
import { Powder,snowfall } from "../src/client/winter.ts";
import { marketStall } from "../src/client/market.ts";
import { market } from "../src/shared/market.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";

it("adds four stalls to old island saves and respects placement, broken posts and repair",()=>{
  const db=openSqlite(":memory:");
  const world=openWorld(db);
  const old=world.getState();
  old.objects=old.objects.filter(o=>!o.id.startsWith("xmas-market-"));
  world.restoreFromState(old);
  expect(world.objects.size).toBe(old.objects.length+4);
  for(const {id,x,z} of market) {
    const o=world.objects.get(id)!;
    expect(o.position.y).toBeGreaterThan(world.biomeRules.waterLevel);
    for(const other of old.objects) {
      const p=other.position;
      expect(Math.hypot(x-p.x,z-p.z)).toBeGreaterThan(other.templateId==="cabin"?4.7:2.1);
    }
  }
  const {id,yaw}=market[0];
  const position={x:-52,y:14,z:13};
  world.moveObject(id,position);
  function breakPost(x:number){
    const point={x:position.x+x*Math.cos(yaw)+.83*Math.sin(yaw),y:15,z:position.z+.83*Math.cos(yaw)-x*Math.sin(yaw)};
    return world.applyForce(id,{kind:"blast",force:65,point});
  }
  expect(breakPost(1.46).destroyed).toBe(false);
  world.restoreFromState(world.getState());
  expect(world.objects.get(id)?.props.brokenPosts).toBe(8);
  expect(breakPost(-1.46).destroyed).toBe(true);
  world.restoreFromState(world.getState());
  expect(world.objects.get(id)?.props.destroyed).toBe(true);
  world.restoreDestroyedObjects();
  expect(world.objects.get(id)?.position).toEqual(position);
  expect(world.objects.get(id)?.props.destroyed).toBe(false);
  old.biomeRules.preset="archipelago";
  world.restoreFromState(old);
  expect(world.objects.has(id)).toBe(false);
  db.close();
});

it("renders four distinct, batched counters with aimable supports",()=>{
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})});
  const loader=vi.spyOn(T.TextureLoader.prototype,"load").mockReturnValue(new T.Texture());
  try {
    market.forEach(({id,name},i)=>{
      const stall=marketStall(i);
      expect(stall.userData.objectId).toBe(id);
      expect(stall.getObjectByName(name)).toBeTruthy();
      expect(stall.children.filter(c=>c.userData.post!==undefined)).toHaveLength(4);
      expect(stall.children.length).toBeLessThan(13);
      expect(stall.getObjectByName("Powder")!.position.y).toBeGreaterThan(2);
      expect(new T.Box3().setFromObject(stall).max.y).toBeGreaterThan(3);
    });
  } finally {loader.mockRestore();vi.unstubAllGlobals();}
});

it("alternates feet, skips teleport and airborne segments, and fills the prints",()=>{
  const powder=new Powder();
  powder.walk(6,158,true);
  powder.walk(6,158.6,true);
  const first=powder.marks.findIndex(value=>value>0);
  expect(first).toBeGreaterThan(0);
  expect(first%1536).toBeLessThan(768);
  powder.walk(6,159.2,true);
  const next=powder.marks.findIndex((value,i)=>value>0 && i%1536>768);
  expect(next).toBeGreaterThan(first);
  const stamp=powder.texture.version;
  powder.walk(12,159,true);
  powder.walk(12.7,159,false);
  powder.walk(13.3,159,true);
  expect(powder.texture.version).toBe(stamp);
  powder.advance(25,false);
  expect(powder.cover.value).toBe(.25);
  expect(powder.marks.some(value=>value>0)).toBe(true);
  powder.advance(30,true);
  expect(powder.marks.some(value=>value>0)).toBe(false);
  expect(powder.cover.value).toBe(1);
  powder.reset();
  expect(powder.cover.value).toBe(0);
});

it("does not let flakes block controller rays",()=>{
  const flakes=snowfall();
  expect(flakes.geometry.attributes.position.count).toBe(5200);
  expect(new T.Raycaster().intersectObject(flakes)).toHaveLength(0);
});

it("uses the fine Christmas flake shader for world snowfall",()=>{
  const flakes=snowfall();
  const material=flakes.material as T.ShaderMaterial;
  expect(material.vertexShader).toContain("gl_PointSize=clamp(size*32.");
  expect(material.fragmentShader).toContain("1.-smoothstep(.07,.5,r)");
});

it("animates counter work, looks toward the aisle and follows the booth through a move and restore",()=>{
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})});
  const loader=vi.spyOn(T.TextureLoader.prototype,"load").mockReturnValue(new T.Texture());
  try {
    market.forEach(({yaw},i)=>{
      const booth=marketStall(i);
      const worker=booth.getObjectByName(["Cinnamon","Tinker","Opal","Wick"][i])!;
      const prop=worker.getObjectByName(["Spoon","Work","Cloth","Taper"][i])!;
      const positions=new Set<string>();
      booth.position.set(24,0,-7);
      const x=24+2*Math.sin(yaw), z=-7+2*Math.cos(yaw);
      let lookedUp=false;
      for(let frame=0;frame<90;frame++){
        animateShopkeeper(booth,frame/12,x,z);
        positions.add(prop.position.toArray().map(n=>n.toFixed(2)).join(","));
        if(worker.getObjectByName("Head")!.rotation.x<0) lookedUp=true;
        for(const side of [-1,1]){
          const a=worker.getObjectByName("Sleeve"+side)!;
          const b=worker.getObjectByName("Mitten"+side)!;
          const end=new T.Vector3(0,.25,0).applyQuaternion(a.quaternion).add(a.position);
          expect(end.distanceTo(b.position)).toBeLessThan(.001);
        }
      }
      expect(lookedUp).toBe(true);
      expect(positions.size).toBeGreaterThan(8);
      expect(worker.getWorldPosition(new T.Vector3())).toEqual(booth.position);
      booth.visible=false;
      animateShopkeeper(booth,9,x,z);
      let visible=0;
      booth.traverseVisible(()=>visible++);
      expect(visible).toBe(0);
      booth.visible=true;
      animateShopkeeper(booth,10,x,z);
      expect(worker.getObjectByName("Near")!.visible).toBe(true);
      animateShopkeeper(booth,11,24,10);
      expect(worker.getObjectByName("Distant")!.visible).toBe(true);
      animateShopkeeper(booth,12,24,65);
      expect(worker.visible).toBe(false);
    });
  } finally {loader.mockRestore();vi.unstubAllGlobals();}
});

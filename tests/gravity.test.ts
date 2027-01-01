import { collapseField } from "../src/client/debris.ts";
import { LocalPhysics } from "../src/client/localPhysics.ts";
import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { Flight, grabOffset, ballisticStep, launchVelocity, preview, targetId } from "../src/client/gravity.ts";
import { createXrSystem, menuCommand, type XrContext } from "../src/client/xr.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";

it("distinguishes placement and throws, rotates tracking velocity and integrates gravity",()=>{
  const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2);
  expect(launchVelocity(new THREE.Vector3(0,0,-.8),yaw)).toBeNull();
  const velocity = launchVelocity(new THREE.Vector3(0,0,-10),yaw)!;
  expect(velocity.x).toBeCloseTo(-24);
  const p = new THREE.Vector3(0,8,0);
  for(let i=0;i<100;i++) ballisticStep(p,velocity,.01);
  expect(p.x).toBeCloseTo(-24);
  expect(p.y).toBeCloseTo(8-4.905);
});

it("moves one instance across batches without moving its neighbour",()=>{
  const root = new THREE.Group();
  for (const height of [1,3]) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),2);
    mesh.userData.ids = ["veg:a","veg:b"];
    mesh.userData.offsets = [new THREE.Vector3(),new THREE.Vector3(0,height,0)];
    root.add(mesh);
    expect(targetId({object:mesh,instanceId:1,distance:1,point:new THREE.Vector3()})).toBe("veg:b");
  }
  expect(preview([root],"veg:b",new THREE.Vector3(5,6,7))).toBe(true);
  root.children.forEach((mesh,i)=>{
    const m = new THREE.Matrix4();
    (mesh as THREE.InstancedMesh).getMatrixAt(0,m);
    expect(m.equals(new THREE.Matrix4())).toBe(true);
    (mesh as THREE.InstancedMesh).getMatrixAt(1,m);
    expect(m.elements.slice(12,15)).toEqual([5,7+i*2,7]);
  });
});

it("persists moved vegetation and village decor, destroys and restores them in place",()=>{
  const db = openSqlite(":memory:");
  const world = openWorld(db);
  const position = {x:-123,y:45,z:300};
  for (const id of ["veg:pine:1.0,2.0","xmas-tree","xmas-cottage-1"]) {
    world.moveObject(id,position,{x:0,y:1,z:0,w:0});
    expect(world.applyForce(id,{kind:"throw",force:500}).destroyed).toBe(true);
  }
  world.restoreDestroyedObjects();
  const saved = openWorld(db);
  for (const id of ["veg:pine:1.0,2.0","xmas-tree","xmas-cottage-1"]) {
    expect(saved.objects.get(id)?.position).toEqual(position);
    expect(saved.objects.get(id)?.rotation).toEqual({x:0,y:1,z:0,w:0});
    expect(saved.objects.get(id)?.props.destroyed).toBe(false);
  }
  db.close();
});

it("grabs with either controller, saves world coordinates and routes menu clicks only to the selected hand",async ()=>{
  const fillText = vi.fn();
  const g = new Proxy({}, {get:(_, key)=>key === "fillText" ? fillText : ()=>{}});
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>g})});
  try {
    const scene = new THREE.Scene(), xrRig = new THREE.Group(), objectGroup = new THREE.Group();
    scene.add(xrRig,objectGroup);
    const camera = new THREE.PerspectiveCamera();
    camera.position.y=1.6;
    const inputSources = ["left","right"].map(handedness=>({handedness,gamepad:{hapticActuators:[{pulse:vi.fn()}],axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}));
    const group = ()=>new THREE.Group();
    const commitMove = vi.fn(), applyForce = vi.fn();
    const explode=vi.fn(async()=>{});
    let writable = true, snap = false, mode = "playing", tool = "select";
    const undo = vi.fn(async()=>{}), applyTool = vi.fn(async()=>{});
    const raycastGround = vi.fn<XrContext["raycastGround"]>(()=>null);
    const effect = vi.fn();
    const status={location:"Starter Island",time:"13:00",weather:"Clear"};
    const changeSky=vi.fn(),setTemplateId=vi.fn();
    const visitMall=vi.fn(async()=>{}),visitIsland=vi.fn(async()=>{});
    const player={yaw:0,x:80,z:-70};
    const setPrecision=vi.fn();
    const debris=collapseField(scene);
    const system = createXrSystem({debris,setVignette:vi.fn(),setPrecision,visitMall,visitIsland,changeSky,menuStatus:()=>status,explode, undo, applyTool, effect,
      snapGrid:()=>snap, toggleSnap:()=>{snap = !snap;},
      setMode:(value:string)=>{mode=value;}, setTool:(value:string)=>{tool=value;},
      scene,xrRig,objectGroup,terrainGroup:new THREE.Group(),camera,commitMove,applyForce,
      renderer:{xr:{isPresenting:true,getSession:()=>({inputSources}),getController:group,getControllerGrip:group,getHand:group,getCamera:()=>camera}},
      rotationFor:()=>new THREE.Quaternion(), worldId:()=>"a",canWrite:()=>writable,getMode:()=>mode,getTool:()=>tool,
      getPaint:()=>"grass",templates:()=>[{id:"starlight-stag",name:"Bramble",department:"Animals"}],getTemplateId:()=>"starlight-stag",setTemplateId,paints:()=>[],getPlayer:()=>player,setPlayer:()=>{},getOrigin:()=>({x:80,z:-70}),
      displaySigns:()=>[],interactRoots:()=>[],groundY:()=>0,raycastGround,localFloor:()=>true,selectedId:()=>null,setSelectedId:()=>{},
    } as unknown as XrContext);
    const tick=()=>system.update(.01);
    const click=(i:number,b:number)=>{
      if (b===5) {
        const end=Date.now()+150;
        while (Date.now()<end) { /* Let the menu-button debounce expire. */ }
      }
      const button=pad(i).buttons[b];
      button.pressed=true; tick(); button.pressed=false; tick();
    };
    system.controllers.forEach(({controller},i)=>{
      controller.dispatchEvent({type:"connected",data:inputSources[i] as unknown as XRInputSource});
      const x=i?1:-1;
      controller.position.set(x,1.6,0);
      const cube = new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
      cube.userData.objectId="building"+i;
      cube.position.set(x,1.6,-5);
      objectGroup.add(cube);
    });
    scene.updateMatrixWorld(true);
    // Session enumeration may differ from Three's controller slots after reconnect.
    inputSources.reverse();
    const pad = (i:number)=>inputSources[1-i].gamepad;
    tick();
    for (const { controller } of system.controllers) {
      expect(controller.getObjectByName("Gravity")?.visible).toBe(true);
    }
    for (let i=0;i<2;i++) {
      objectGroup.children[i].position.z=-27;
      objectGroup.children[i].updateMatrixWorld(true);
      pad(i).buttons[0].pressed=true;
      for(let frame=0;frame<120;frame++) tick();
      expect(objectGroup.children[i].position.z).toBeCloseTo(-27);
      expect(objectGroup.children[i].position.y).toBeCloseTo(1.9048);
      const helper = system.controllers[1-i].controller;
      const tether=scene.children.filter(c=>c.name==="weapon-beam")[i];
      expect(tether.visible).toBe(true);
      pad(1-i).buttons[1].pressed=true;
      tick();
      expect(scene.children.filter(c=>c.name==="weapon-beam" && c.visible)).toHaveLength(2);
      helper.rotateY(.5);
      tick();
      expect(objectGroup.children[i].quaternion.y).toBeCloseTo(Math.sin(.25));
      pad(1-i).buttons[1].pressed=false;
      tick();
      helper.quaternion.identity();
      tick();
      expect(objectGroup.children[i].quaternion.y).toBeCloseTo(Math.sin(.25));
      pad(i).buttons[0].pressed=false;
      tick();
      expect(tether.visible).toBe(false);
      for(let j=0;j<10;j++) tick();
      expect(objectGroup.children[i].position.y).toBeCloseTo(1.9048-.04905);
      expect(commitMove).toHaveBeenCalledTimes(i);
      for(let j=0;j<60;j++) tick();
      expect(commitMove).toHaveBeenCalledWith("building"+i,
        expect.objectContaining({x:i?81:79,y:expect.closeTo(.5,5),z:expect.closeTo(-97,4)}),
        expect.objectContaining({y:expect.closeTo(Math.sin(.25),5)}),
        false,
        "",
        expect.any(Number));
      expect(applyForce).not.toHaveBeenCalled();
      // Return the fixtures to eye level for the shooting and throw tests.
      objectGroup.children[i].quaternion.identity();
      objectGroup.children[i].position.set(i?1:-1,1.6,-5);
      objectGroup.children[i].updateMatrixWorld(true);
      await Promise.resolve();
    }
    expect(menuCommand(.75,1-899/1280)).toBe("Weapons");
    const projectile=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
    projectile.userData.objectId="projectile";
    projectile.position.set(1,1.6,-1.5);
    objectGroup.add(projectile);
    scene.updateMatrixWorld(true);
    pad(1).buttons[0].pressed=true;
    tick();
    click(1,1);
    pad(1).buttons[0].pressed=false;
    for(let frame=0;frame<400;frame++) tick();
    expect(commitMove).toHaveBeenCalledWith("projectile",expect.objectContaining({z:expect.any(Number)}),expect.any(THREE.Quaternion),false,"",expect.any(Number));
    expect(applyForce.mock.calls.map(call=>call.slice(0,2))).toEqual([["building1","throw"]]);
    projectile.position.set(1,1.6,-1.5);
    projectile.quaternion.identity();
    projectile.updateMatrixWorld(true);
    await Promise.resolve();
    applyForce.mockClear();
    click(0,5);
    status.location="Christmas Island";
    status.weather="Snow Flurry";
    status.time="13:01";
    for(let i=0;i<30;i++) tick();
    for (const value of Object.values(status)) expect(fillText.mock.calls.some(([text,,y])=>text===value && y<78)).toBe(true);
    const right=system.controllers[1].controller;
    const choose = (x:number,y:number)=>{
      right.lookAt((x/1024-.5)*2.1,1.6+(.5-(y+60)/1280)*2.13*1280/1040,-3);
      right.rotateY(Math.PI);
      click(1,0);
    };
    for (const [x,command] of [[263,visitMall],[753,visitIsland]] as const) {
      choose(263,839);
      choose(x,47);
      await Promise.resolve();
      expect(command).toHaveBeenCalledTimes(1);
      click(0,5);
    }
    choose(263,839); // Worlds
    choose(263,113); // Browse Designs
    choose(263,47); // Animals
    choose(263,47); // Bramble
    expect(setTemplateId).toHaveBeenCalledExactlyOnceWith("starlight-stag");
    writable=false;
    effect.mockClear();
    choose(391,-18); // Clock icon in the header above the button grid.
    expect(changeSky.mock.calls).toEqual([["time"]]);
    choose(263,509); // Grid Snap
    expect(snap).toBe(true);
    fillText.mockClear();
    choose(753,575); // Undo
    expect(undo).not.toHaveBeenCalled();
    expect(fillText).toHaveBeenCalledWith(expect.stringContaining("read-only"),46,1042,930);
    choose(753,839);
    choose(581,-18); // Weather remains independent on the weapons page.
    expect(changeSky.mock.calls).toEqual([["time"],["weather"]]);
    choose(753,47);
    choose(263,47);
    expect(applyForce).not.toHaveBeenCalled();
    expect(system.controllers[0].controller.getObjectByName("Pulse")?.visible).toBe(true);
    expect(right.getObjectByName("Pulse")?.visible).toBe(false);
    expect(right.getObjectByName("Gravity")?.visible).toBe(true);
    expect(system.controllers[0].controller.getObjectByName("Gravity")?.visible).toBe(false);
    expect(effect).not.toHaveBeenCalled();
    const left = system.controllers[0].controller;
    const leftPulse = pad(0).hapticActuators[0].pulse.mockClear();
    const rightPulse = pad(1).hapticActuators[0].pulse.mockClear();
    const aim = left.quaternion.clone();
    const selectEvent = (type:"selectstart"|"selectend") => {
      left.dispatchEvent({type,data:inputSources[1] as unknown as XRInputSource});
    };
    selectEvent("selectstart");
    selectEvent("selectend");
    tick(); tick();
    expect(leftPulse).toHaveBeenCalledExactlyOnceWith(.62,42);
    expect(rightPulse).not.toHaveBeenCalled();
    expect(left.getObjectByName("Pulse")!.rotation.x).toBeGreaterThan(0);
    expect(left.quaternion.equals(aim)).toBe(true);
    expect(effect).toHaveBeenCalledExactlyOnceWith("pulse",expect.any(THREE.Vector3));
    expect(applyForce).toHaveBeenCalledWith("building0","blast",65,expect.any(THREE.Vector3),expect.any(THREE.Vector3));
    expect(scene.getObjectByName("weapon-beam")?.visible).toBe(true);
    applyForce.mockClear();
    right.quaternion.identity();
    commitMove.mockClear();
    const original = projectile.position.clone();

    pad(1).buttons[0].value=.85;
    tick();
    expect(system.controllers[1].grabId).toBe("projectile");
    pad(1).buttons[0].value=0;
    tick();
    expect(projectile.position.z).toBeCloseTo(original.z);
    for(let j=0;j<60;j++) tick();
    expect(commitMove).toHaveBeenCalledWith("projectile", expect.objectContaining({y:expect.closeTo(.5,5),z:projectile.position.z-70}),expect.any(THREE.Quaternion),false,"",expect.any(Number));
    projectile.position.y=1.6;
    projectile.updateMatrixWorld(true);
    expect(scene.children.some(c=>c instanceof THREE.BoxHelper)).toBe(false);
    await Promise.resolve();
    writable=true;
    selectEvent("selectstart");
    tick();
    pad(0).buttons[0].pressed=true;
    tick(); tick();
    selectEvent("selectend");
    pad(0).buttons[0].pressed=false;
    tick();
    expect(applyForce).toHaveBeenCalledTimes(1);
    expect(applyForce).toHaveBeenCalledWith("building0","blast",65,expect.any(THREE.Vector3),expect.any(THREE.Vector3));
    const broken=new THREE.Mesh(new THREE.SphereGeometry(.48),new THREE.MeshBasicMaterial());
    broken.position.set(-1,1.6,-2);
    debris.drop(broken,0,{x:80,z:-70});
    const before=debris.targets.length;
    click(0,0);
    expect(debris.targets.length).toBeGreaterThan(before);
    expect(applyForce).toHaveBeenCalledTimes(1); // No repeat damage to the wall behind it.
    debris.clear();
    click(0,5);
    for(const [x,y] of [[753,839],[753,113],[753,47]]) {
      right.lookAt((x/1024-.5)*2.1,1.6+(.5-(y+60)/1280)*2.13*1280/1040,-3);
      right.rotateY(Math.PI);
      click(1,0);
    }
    expect(right.getObjectByName("Rocket Launcher")?.visible).toBe(true);
    expect(system.controllers[0].controller.getObjectByName("Pulse")?.visible).toBe(true);
    expect(explode).not.toHaveBeenCalled();
    right.quaternion.identity();
    rightPulse.mockClear();
    leftPulse.mockClear();
    projectile.position.z=-3.5;
    projectile.updateMatrixWorld(true);
    const now=vi.spyOn(performance,"now").mockReturnValue(10000);
    click(1,0);
    now.mockReturnValue(10499);
    click(1,0);
    expect(rightPulse).toHaveBeenCalledExactlyOnceWith(.95,135);
    expect(leftPulse).not.toHaveBeenCalled();
    expect(right.getObjectByName("Rocket Launcher")!.position.z).toBeGreaterThan(.045);
    expect(explode).not.toHaveBeenCalled();
    now.mockReturnValue(10500);
    click(1,0);
    now.mockRestore();
    expect(rightPulse).toHaveBeenCalledTimes(2);
    for(let i=0;i<20;i++) tick();
    expect(effect.mock.calls.map(c=>c[0])).toEqual(["pulse","gravity","pulse","pulse","launch","launch","boom","boom"]);
    expect(explode).toHaveBeenCalledTimes(2);
    expect(explode).toHaveBeenCalledWith(expect.objectContaining({x:81}),"projectile");
    projectile.position.z=-1.5;
    projectile.updateMatrixWorld(true);
    click(0,5);
    choose(753,575);
    expect(undo).toHaveBeenCalledTimes(1);
    choose(263,905); // HUD
    expect(fillText.mock.calls.some(([value])=>value==="WEATHER")).toBe(true);
    choose(753,113); // Place
    expect([mode,tool]).toEqual(["building","place"]);
    const aimAt=(controller:THREE.Object3D,x:number,y:number)=>{
      controller.lookAt(x,1.6+y,-1.35);
      controller.rotateY(Math.PI);
    };
    setTemplateId.mockClear();
    aimAt(left,-.535,.175);
    click(0,0);
    expect(setTemplateId).toHaveBeenCalledExactlyOnceWith("starlight-stag");
    left.quaternion.identity();
    right.quaternion.identity();
    expect(applyTool).not.toHaveBeenCalled();
    raycastGround.mockReturnValue({x:1,y:0,z:-1,distance:1});
    click(1,0);
    expect(applyTool).toHaveBeenCalledExactlyOnceWith(new THREE.Vector3(1,0,-1),false,undefined,undefined,"place");
    writable=false;
    applyTool.mockClear();
    click(0,5);
    choose(263,245); // Carve
    aimAt(right,-.095,-.49);
    pad(1).buttons[0].pressed=true;
    pad(1).axes[3]=-1;
    tick();
    expect(setPrecision).toHaveBeenLastCalledWith(4);
    aimAt(right,.29,-.49);
    tick();
    expect(setPrecision).toHaveBeenLastCalledWith(10);
    right.quaternion.identity();
    tick(); // Dragging off the slider must not start carving.
    expect(applyTool).not.toHaveBeenCalled();
    pad(1).buttons[0].pressed=false;
    pad(1).axes[3]=0;
    tick();
    click(0,5);
    choose(263,179); // Raise/Lower
    raycastGround.mockReturnValue({x:1,y:0,z:-1,distance:1});
    click(1,0);
    expect(applyTool).not.toHaveBeenCalled();
    pad(1).buttons[0].pressed=true;
    pad(1).axes[3]=-1;
    tick();
    expect(applyTool).toHaveBeenCalled();
    pad(1).buttons[0].pressed=false;
    pad(1).axes[3]=0;
    writable=true;
    raycastGround.mockReturnValue(null);
    right.quaternion.identity();
    click(0,5);
    choose(263,113); // Select
    click(0,5);
    right.quaternion.identity();
    writable=false;
    commitMove.mockClear();
    applyForce.mockClear();
    pad(1).buttons[0].pressed=true;
    tick();
    expect(system.controllers[1].grabId).toBe("projectile");
    right.rotateY(-.09); // Wrist-only flick with a delayed trigger release.
    for (let i=0;i<5;i++) tick();
    pad(1).buttons[0].pressed=false;
    tick();
    expect(commitMove).not.toHaveBeenCalled();
    for(let i=0;i<600;i++) tick();
    expect(applyForce).not.toHaveBeenCalled();
    expect(commitMove).toHaveBeenCalledTimes(1);
    expect(commitMove.mock.calls[0][1].x).toBeGreaterThan(83);
    click(0,5);
    choose(753,839);
    choose(263,179); // Torch
    choose(753,47);
    expect(system.torches.map(t=>t.visible)).toEqual([false,true]);
    effect.mockClear();
    click(1,0);
    expect(effect).not.toHaveBeenCalled();
    expect(system.controllers[1].grabId).toBeNull();
    for(let i=0;i<40;i++) tick();
    applyForce.mockClear().mockResolvedValue(undefined);
    right.quaternion.identity();
    projectile.position.set(1,1.6,-1.5);
    projectile.quaternion.identity();
    projectile.updateMatrixWorld(true);
    pad(1).buttons[0].value=.85;
    for(let i=0;i<50;i++) tick();
    expect(applyForce).toHaveBeenCalledExactlyOnceWith("projectile","torch",24,
      expect.any(THREE.Vector3),expect.objectContaining({x:81,z:-71}));
    expect(system.torches[1].flame.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(-.957);
    projectile.position.set(1,2.25,-1.35);
    projectile.userData.objectId="overhang";
    projectile.updateMatrixWorld(true);
    for(let i=0;i<10;i++) tick();
    expect(applyForce).toHaveBeenCalledTimes(2);
    expect(applyForce.mock.calls[1][0]).toBe("overhang");
    pad(1).buttons[0].value=0;
    for(let i=0;i<20;i++) tick();
    expect(system.torches[1].flame.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(-.3);
    click(0,5);
    choose(753,839);
    choose(753,179); // Unequip
    choose(753,47);
    expect(system.torches[1].visible).toBe(false);
    // Change the opposite hand through the HUD. The pointing hand keeps
    // its original equipment and its trigger cannot also shoot or build.
    effect.mockClear();
    applyTool.mockClear();
    aimAt(left,.58,-.49);
    click(0,0);
    aimAt(left,.16,.104); // Right hand, weapon column, Pulse.
    click(0,0);
    expect(right.getObjectByName("Pulse")!.visible).toBe(true);
    aimAt(right,-.58,-.49);
    click(1,0);
    aimAt(right,-.16,.205); // Left hand, tool column, Place.
    click(1,0);
    expect(right.getObjectByName("Pulse")!.visible).toBe(true);
    expect(left.getObjectByName("Pulse")!.visible).toBe(false);
    expect(effect).not.toHaveBeenCalled();
    expect(applyTool).not.toHaveBeenCalled();
    left.quaternion.identity();
    raycastGround.mockReturnValue({x:-1,y:0,z:-1,distance:1});
    click(0,0);
    expect(applyTool).toHaveBeenCalledExactlyOnceWith(new THREE.Vector3(-1,0,-1),false,undefined,undefined,"place");
    aimAt(right,0,.405);
    click(1,0);
    click(1,0);
    expect(effect).not.toHaveBeenCalled();
    // A physical step away from the room origin must not offset world arrivals.
    camera.position.set(.7,1.6,-.2);
    Object.assign(player,{x:6,z:68,yaw:Math.PI});
    system.arrive();
    const head=xrRig.localToWorld(camera.position.clone());
    expect(head.x+80).toBeCloseTo(6);
    expect(head.z-70).toBeCloseTo(68);
  } finally { vi.unstubAllGlobals(); }
});

it("keeps visitor moves and damage across polls and tab reloads without changing shared objects",()=>{
  const db=openSqlite(":memory:");
  const storage=new Map<string,string>();
  vi.stubGlobal("sessionStorage",{getItem:storage.get.bind(storage),setItem:storage.set.bind(storage)});
  try {
    const shared=openWorld(db).getState();
    const local=new LocalPhysics();
    local.merge(shared);
    const id="xmas-tree", tree=shared.objects.find(o=>o.id===id)!;
    const before=structuredClone(tree);
    const point={x:100,y:40,z:-500};
    local.move(id,point,{x:0,y:1,z:0,w:0});
    local.move("veg:rock:1.0,2.0",{...point,x:101});
    const moved=local.merge(shared);
    expect(moved.objects.find(o=>o.id===id)?.position).toEqual(point);
    local.hit(moved,id,{kind:"heat",force:48});
    const burnt=new LocalPhysics().merge(shared);
    expect(burnt.objects.find(o=>o.id===id)?.rotation).toEqual({x:0,y:1,z:0,w:0});
    expect(burnt.objects.find(o=>o.id===id)?.props.burning).toBe(true);
    local.explode(burnt,point,id,new Set(["veg:pine:100.0,-500.0"]),()=>40);
    const after=local.merge(shared);
    expect(after.objects.find(o=>o.id===id)?.props.destroyed).toBe(true);
    expect(after.objects.find(o=>o.id==="veg:rock:1.0,2.0")?.props.destroyed).toBe(true);
    expect(after.destroyedVeg).toContain("veg:pine:100.0,-500.0");
    expect(local.merge({...shared,worldId:"other"}).objects.find(o=>o.id===id)).toEqual(before);
    expect(tree).toEqual(before);
  } finally { vi.unstubAllGlobals(); db.close(); }
});

it("keeps an off-centre grip on the original pivot and lifts it exactly a foot",()=>{
  const group=new THREE.Group(), house=new THREE.Group();
  house.position.set(2,5,-12);
  house.userData.objectId="house";
  group.add(house);
  const contact=new THREE.Vector3(1,8,-10);
  const held=contact.clone().add(grabOffset([group],"house",contact,true));
  expect(held.toArray()).toEqual([2,5.3048,-12]);
});

it("drops from 100 m without rolling and skids, tumbles and rests after a throw",()=>{
  const V=THREE.Vector3;
  const bounds=new THREE.Box3(new V(-.5,0,-.5),new V(.5,1,.5));
  const drop=new Flight(new V(9,100,5),new THREE.Quaternion(),null,bounds);
  const floor=()=>0;
  let done=false;
  for(let i=0;i<700 && !done;i++) done=drop.step(1/120,floor);
  expect(done).toBe(true);
  expect(drop.position.toArray()).toEqual([9,0,5]);
  const shot=new Flight(new V(0,1,0),new THREE.Quaternion(),new V(9,2,0),bounds);
  let contact=0,turned=false;
  done=false;
  for(let i=0;i<600 && !done;i++){
    const incoming=shot.velocity.y;
    done=shot.step(1/120,floor);
    if(!contact && incoming<0 && shot.velocity.y>=0) contact=shot.center.x;
    if(Math.abs(shot.rotation.z)>.3) turned=true;
  }
  expect(contact).toBeGreaterThan(4);
  expect(shot.center.x).toBeGreaterThan(contact+1);
  expect(turned && done).toBe(true);
  expect(shot.center.y).toBeCloseTo(.5,2);
  expect(shot.rotation.length()).toBeCloseTo(1);
});

it("walks with both Gravity triggers held, reattaches on arrival and drops only in the new world",async()=>{
  const g=new Proxy({}, {get:()=>()=>{}});
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>g})});
  try {
    const scene=new THREE.Scene(),xrRig=new THREE.Group(),objectGroup=new THREE.Group();
    const camera=new THREE.PerspectiveCamera();
    camera.position.y=1.6;
    xrRig.add(camera);
    scene.add(xrRig,objectGroup);
    const sources=["left","right"].map(handedness=>({handedness,gamepad:{axes:[0,0,0,0],
      buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}));
    const group=()=>new THREE.Group();
    const player={x:0,y:0,z:0,yaw:0};
    let world="island";
    const saved:string[]=[];
    const system=createXrSystem({
      scene,xrRig,objectGroup,terrainGroup:new THREE.Group(),camera,renderer:{xr:{isPresenting:true,getSession:()=>({inputSources:sources}),
        getController:group,getControllerGrip:group,getHand:group,getCamera:()=>camera}},
      menuStatus:()=>({location:"Starter Island",time:"13:00",weather:"Clear"}),
      worldId:()=>world,canWrite:()=>true,getMode:()=>"playing",getTool:()=>"select",getPaint:()=>"grass",
      snapGrid:()=>false,templates:()=>[],getPlayer:()=>player,setPlayer:(patch:object)=>Object.assign(player,patch),
      rotationFor:()=>new THREE.Quaternion(),setSelectedId:()=>{},getOrigin:()=>({x:0,z:0}),groundY:()=>0,
      effect:()=>{},interactRoots:()=>[],raycastGround:()=>null,localFloor:()=>true,
      comfortVignette:()=>false,setVignette:()=>{},commitMove:async(id:string)=>{saved.push(world+":"+id);}
    } as unknown as XrContext);
    function fixture(i:number) {
      const cube=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
      cube.userData.objectId="cube"+i;
      cube.position.set(i?1:-1,1.6,-5);
      objectGroup.add(cube);
    }
    system.controllers.forEach(({controller},i)=>{
      controller.dispatchEvent({type:"connected",data:sources[i] as unknown as XRInputSource});
      controller.position.set(i?1:-1,1.6,0);
      fixture(i);
    });
    scene.updateMatrixWorld(true);
    const tick=()=>system.update(.01);
    tick();
    for (const s of sources) s.gamepad.buttons[0].pressed=true;
    tick();
    sources[0].gamepad.axes[3]=-1;
    for(let i=0;i<10;i++) tick();
    expect(player.z).toBeLessThan(0);
    sources[0].gamepad.axes[3]=0;
    const grips=system.beginPortal();
    expect(grips.map(g=>g.id)).toEqual(["cube0","cube1"]);
    expect(grips[0].offset.z).toBeCloseTo(5);
    sources[0].gamepad.buttons[0].pressed=false;
    for(let i=0;i<80;i++) tick();
    expect(saved).toEqual([]);
    world="mall";
    objectGroup.clear();
    fixture(0);fixture(1);
    Object.assign(player,{x:0,z:8,yaw:Math.PI});
    system.arrive();
    tick();
    expect(system.controllers[1].grabId).toBe("cube1");
    expect(objectGroup.children[1].position.z).toBeCloseTo(13);
    for(let i=0;i<80;i++) tick();
    expect(saved).toEqual(["mall:cube0"]);
    sources[1].gamepad.buttons[0].pressed=false;
    for(let i=0;i<80;i++) tick();
    expect(saved).toEqual(["mall:cube0","mall:cube1"]);
  } finally {vi.unstubAllGlobals();}
});

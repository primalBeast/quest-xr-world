import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { ballisticStep, launchVelocity, preview, targetId } from "../src/client/gravity.ts";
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
    world.moveObject(id,position);
    expect(world.applyForce(id,{kind:"throw",force:500}).destroyed).toBe(true);
  }
  world.restoreDestroyedObjects();
  const saved = openWorld(db);
  for (const id of ["veg:pine:1.0,2.0","xmas-tree","xmas-cottage-1"]) {
    expect(saved.objects.get(id)?.position).toEqual(position);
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
    const inputSources = ["left","right"].map(handedness=>({handedness,gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}));
    const group = ()=>new THREE.Group();
    const commitMove = vi.fn(), applyForce = vi.fn();
    const explode=vi.fn(async()=>{});
    let writable = true, snap = false, mode = "playing", tool = "select";
    const undo = vi.fn(async()=>{}), applyTool = vi.fn(async()=>{});
    const raycastGround = vi.fn<XrContext["raycastGround"]>(()=>null);
    const effect = vi.fn();
    const savedPosition = vi.fn(()=>new THREE.Vector3(-1,1.6,-3));
    const system = createXrSystem({explode, undo, applyTool, effect, savedPosition,
      snapGrid:()=>snap, toggleSnap:()=>{snap = !snap;},
      setMode:(value:string)=>{mode=value;}, setTool:(value:string)=>{tool=value;},
      scene,xrRig,objectGroup,camera,commitMove,applyForce,
      renderer:{xr:{isPresenting:true,getSession:()=>({inputSources}),getController:group,getControllerGrip:group,getHand:group,getCamera:()=>camera}},
      worldId:()=>"a",canWrite:()=>writable,getMode:()=>mode,getTool:()=>tool,
      getPaint:()=>"grass",templates:()=>[],paints:()=>[],getPlayer:()=>({yaw:0}),setPlayer:()=>{},getOrigin:()=>({x:80,z:-70}),
      interactRoots:()=>[],groundY:()=>0,raycastGround,localFloor:()=>true,selectedId:()=>null,setSelectedId:()=>{},
    } as unknown as XrContext);
    const tick=()=>system.update(.01);
    const click=(i:number,b:number)=>{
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
      pad(i).buttons[0].pressed=true;
      for(let frame=0;frame<120;frame++) tick();
      pad(i).buttons[0].pressed=false;
      tick();
    }
    expect(commitMove).toHaveBeenCalledWith("building0",expect.objectContaining({x:79,y:1.6,z:expect.closeTo(-73,4)}));
    expect(commitMove).toHaveBeenCalledWith("building1",expect.objectContaining({x:81,y:1.6,z:expect.closeTo(-73,4)}));
    expect(menuCommand(.75,1-707/980)).toBe("Weapons");
    const projectile=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
    projectile.userData.objectId="projectile";
    projectile.position.set(1,1.6,-1.5);
    objectGroup.add(projectile);
    scene.updateMatrixWorld(true);
    pad(1).buttons[0].pressed=true;
    tick();
    click(1,1);
    pad(1).buttons[0].pressed=false;
    for(let frame=0;frame<20;frame++) tick();
    expect(commitMove).toHaveBeenCalledWith("projectile",expect.objectContaining({z:expect.closeTo(-72.38,1)}));
    await vi.waitFor(()=>expect(applyForce).toHaveBeenCalledTimes(2));
    expect(applyForce.mock.calls.map(call=>call.slice(0,2))).toEqual([["projectile","throw"],["building1","throw"]]);
    applyForce.mockClear();
    click(0,5);
    const right=system.controllers[1].controller;
    const choose = (x:number,y:number)=>{
      right.lookAt((x/1024-.5)*2.1,1.6+(.5-y/980)*2.01,-3);
      right.rotateY(Math.PI);
      click(1,0);
    };
    writable=false;
    effect.mockClear();
    choose(263,509); // Grid Snap
    expect(snap).toBe(true);
    fillText.mockClear();
    choose(753,575); // Undo
    expect(undo).not.toHaveBeenCalled();
    expect(fillText).toHaveBeenCalledWith(expect.stringContaining("Read-only"),46,786,930);
    choose(753,707);
    choose(753,47);
    choose(263,47);
    expect(applyForce).not.toHaveBeenCalled();
    expect(system.controllers[0].controller.getObjectByName("Pulse")?.visible).toBe(true);
    expect(right.getObjectByName("Pulse")?.visible).toBe(false);
    expect(right.getObjectByName("Gravity")?.visible).toBe(true);
    expect(system.controllers[0].controller.getObjectByName("Gravity")?.visible).toBe(false);
    expect(effect).not.toHaveBeenCalled();
    const left = system.controllers[0].controller;
    const selectEvent = (type:"selectstart"|"selectend") => {
      left.dispatchEvent({type,data:inputSources[1] as unknown as XRInputSource});
    };
    selectEvent("selectstart");
    selectEvent("selectend");
    tick(); tick();
    expect(effect).toHaveBeenCalledExactlyOnceWith("pulse",expect.any(THREE.Vector3));
    expect(applyForce).not.toHaveBeenCalled();
    right.quaternion.identity();
    commitMove.mockClear();
    const original = projectile.position.clone();
    savedPosition.mockReturnValue(original);
    pad(1).buttons[0].value=.85;
    tick();
    expect(system.controllers[1].grabId).toBe("projectile");
    pad(1).buttons[0].value=0;
    tick();
    expect(savedPosition).toHaveBeenCalledWith("projectile");
    expect(projectile.position).toEqual(original);
    expect(commitMove).not.toHaveBeenCalled();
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
    click(0,5);
    for(const [x,y] of [[753,707],[753,113],[753,47]]) {
      right.lookAt((x/1024-.5)*2.1,1.6+(.5-y/980)*2.01,-3);
      right.rotateY(Math.PI);
      click(1,0);
    }
    expect(right.getObjectByName("Rocket Launcher")?.visible).toBe(true);
    expect(system.controllers[0].controller.getObjectByName("Pulse")?.visible).toBe(true);
    expect(explode).not.toHaveBeenCalled();
    right.quaternion.identity();
    click(1,0);
    click(1,0);
    for(let i=0;i<20;i++) tick();
    expect(effect.mock.calls.map(c=>c[0])).toEqual(["pulse","gravity","pulse","launch","boom"]);
    expect(explode).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({x:81}),"projectile");
    click(0,5);
    choose(753,575);
    expect(undo).toHaveBeenCalledTimes(1);
    choose(753,113); // Place
    expect([mode,tool]).toEqual(["building","place"]);
    expect(applyTool).not.toHaveBeenCalled();
    click(0,5);
    raycastGround.mockReturnValue({x:1,y:0,z:-1,distance:1});
    click(1,0);
    expect(applyTool).toHaveBeenCalledExactlyOnceWith(new THREE.Vector3(1,0,-1),false);
  } finally { vi.unstubAllGlobals(); }
});

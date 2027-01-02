import { expect, it } from "vitest";
import {
  ALIEN_RADIUS,
  collectObstacles,
  ensureAlienBody,
  overlapsObstacle,
  stepAlien,
  type Obstacle,
} from "../src/shared/alienAvoidance.ts";

it("steers a running alien around an obstacle before contact", () => {
  const body = ensureAlienBody("steer-alien", 0, 0, 0, 0, 0);
  const obstacles: Obstacle[] = [{ id: "rock", x: 0, z: 2.1, radius: 0.8 }];
  let closest = Infinity;
  for (let i = 0; i < 40; i++) {
    stepAlien(body, 0.05, 0, 3.15, obstacles);
    closest = Math.min(closest, Math.hypot(body.x - 0, body.z - 2.1));
    expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(false);
  }
  expect(Math.abs(body.x)).toBeGreaterThan(0.35);
  expect(closest).toBeGreaterThan(0.8 + ALIEN_RADIUS - 0.02);
  expect(body.z).toBeGreaterThan(1.2);
});

it("bounces a colliding alien off an obstacle and keeps it outside", () => {
  const body = ensureAlienBody("bounce-alien", 0, 0, 0, 0, 0);
  body.x = 0;
  body.z = 0.7;
  body.heading = 0;
  const obstacles: Obstacle[] = [{ id: "crate", x: 0, z: 1.15, radius: 0.55 }];
  expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(true);
  stepAlien(body, 0.05, 0, 3.15, obstacles);
  expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(false);
  expect(body.z).toBeLessThan(1.15 - 0.55 - ALIEN_RADIUS + 0.05);
  const away = Math.cos(body.heading);
  expect(away).toBeLessThan(0);
  const zAfter = body.z;
  for (let i = 0; i < 6; i++) stepAlien(body, 0.05, 0, 3.15, obstacles);
  expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(false);
  expect(body.z).toBeLessThan(zAfter + 0.35);
});

it("treats buildings, trees and other aliens as solid footprints", () => {
  const obstacles = collectObstacles([
    { id: "xmas-cottage-0", templateId: "cabin", name: "Village Cottage", position: { x: -2, z: 152 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
    { id: "pine", templateId: "pine-tree", name: "Pine", position: { x: 4, z: 4 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
    { id: "gone", templateId: "crate", name: "Crate", position: { x: 1, z: 1 }, scale: { x: 1, y: 1, z: 1 }, props: { destroyed: true } },
    { id: "tuft", templateId: "tuft", name: "Tuft", position: { x: 2, z: 2 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
  ], [{ id: "other-alien", x: 8, z: 8, radius: 0.4 }]);
  expect([...new Set(obstacles.map((item) => item.id))]).toEqual(["xmas-cottage-0", "pine", "other-alien"]);
  expect(obstacles[0].radius).toBeGreaterThan(1.8);
  expect(obstacles.find(o=>o.id==="pine")!.radius).toBeGreaterThan(0.7);
});

it("routes around a rotated wall and replans when a crate lands in its path",()=>{
  const wall=collectObstacles([{id:"wall",templateId:"cafe-fence",name:"fence",
    position:{x:0,z:3},rotation:{x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2},
    scale:{x:1,y:1,z:1},props:{}}]);
  expect(overlapsObstacle(1.9,3,wall)).toBe(true);
  expect(overlapsObstacle(0,2,wall)).toBe(false);
  const goal={x:0,z:7};
  const a=ensureAlienBody("detour",0,0,0,0,0);
  for(let i=0;i<160;i++){
    if(i===12)wall.push({id:"crate",x:Math.sign(a.x)*2.9,z:3,radius:.71});
    stepAlien(a,.04,0,3.15,wall,goal);
    expect(overlapsObstacle(a.x,a.z,wall)).toBe(false);
    expect(a.bounce).toBe(0);
  }
  expect(Math.hypot(a.x,a.z-7)).toBeLessThan(.25);
});

// Two chalets with their backs facing the lane. Rotate the lane away from
// the grid axes and approach it from one side to exercise the search.
function chaletLane(id:string,width:number,yaw:number,offset:number){
  const point=(u:number,v:number)=>({
    x:u*Math.cos(yaw)+v*Math.sin(yaw),z:v*Math.cos(yaw)-u*Math.sin(yaw)
  });
  const walls=collectObstacles([-1,1].map(side=>{
    const angle=yaw+side*Math.PI/2;
    return {id:id+side,templateId:"lodge-0",name:"Chalet",
      position:point(side*(1.78+width/2),0),
      rotation:{x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)},
      scale:{x:1,y:1,z:1},props:{}};
  }));
  const start=point(offset,-4),goal=point(0,4);
  const body=ensureAlienBody(id,start.x,start.z,yaw,start.x,start.z);
  let passed=false,contacts=0;
  for(let i=0;i<400;i++){
    stepAlien(body,1/60,yaw,3.15,walls,goal);
    const u=body.x*Math.cos(yaw)-body.z*Math.sin(yaw);
    const v=body.z*Math.cos(yaw)+body.x*Math.sin(yaw);
    if(Math.abs(v)<.1 && Math.abs(u)<width/2)passed=true;
    if(body.bounce || overlapsObstacle(body.x,body.z,walls))contacts++;
  }
  return {passed,contacts,arrived:Math.hypot(goal.x-body.x,goal.z-body.z)<.25};
}

it("takes the open lane between chalet walls instead of avoiding their roofs",()=>{
  expect(chaletLane("straight",1.5,0,0)).toEqual({passed:true,contacts:0,arrived:true});
});

it("finds a narrow off-axis passage from an offset approach",()=>{
  for(const angle of [0,.19,.57,.79,1.24,1.47]){
    expect(chaletLane("angle"+angle,.9,angle,.84)).toEqual({passed:true,contacts:0,arrived:true});
  }
});

it("does not squeeze through a gap narrower than the runner",()=>{
  expect(chaletLane("closed",.5,.51,.6)).toEqual({passed:false,contacts:0,arrived:true});
});

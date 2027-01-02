import { market } from "./market.ts";
import { cottageYaw, posts } from "./structure.ts";
// The unscaled running animation reaches 0.301 m either side of its root.
// Use the same envelope for waypoints, shortcuts and grid occupancy.
export const ALIEN_RADIUS = .31;
export const PASSAGE_MARGIN = .025;
type Point = {x:number;z:number};
type Box = {halfX:number;halfZ:number;cos:number;sin:number};
const BOUNCE_TIME = 0.22;

export type Obstacle = { id: string; x: number; z: number; radius: number; box?:Box };

export type AlienBody = {
  id: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  bounce: number;
  stuck: number;
  homeX: number;
  homeZ: number;
  route: Point[];
  goal?: Point;
  exploration?: {
    recent: Point[];
    cruise: number;
    elapsed: number;
    stride: number;
    roam?: Point;
  };
  pause: number;
  retry: number;
};

export type FootprintSource = {
  id: string;
  templateId: string;
  name: string;
  position: { x: number; z: number };
  scale: { x: number; y: number; z: number };
  rotation?: {x:number;y:number;z:number;w:number};
  props: Record<string, unknown>;
};

const bodies = new Map<string, AlienBody>();
const GROUND_DETAIL = new Set(["tuft", "flower", "pebble"]);

export function alienPose(id: string) {
  return bodies.get(id);
}

export function dropAlienBody(id: string) {
  bodies.delete(id);
}

export function clearAlienBodies() {
  bodies.clear();
}

export function ensureAlienBody(id: string, x: number, z: number, heading: number, homeX: number, homeZ: number) {
  let body = bodies.get(id);
  if (!body || body.homeX!==homeX || body.homeZ!==homeZ) {
    body = { id, x, z, heading, speed: 0, bounce: 0, stuck: 0, homeX, homeZ, route:[],pause:0,retry:0 };
    bodies.set(id, body);
  } else {
    body.homeX = homeX;
    body.homeZ = homeZ;
  }
  return body;
}

export function footprintRadius(object: Pick<FootprintSource, "id" | "templateId" | "name" | "scale">) {
  const span = Math.max(object.scale.x, object.scale.z, 0.35);
  const id = object.templateId;
  const name = object.name.toLowerCase();
  if (GROUND_DETAIL.has(id)) return 0;
  if (object.id.startsWith("xmas-market-") || name.endsWith(" stall")) return 1.15 * span;
  if (object.id.startsWith("xmas-lamp-") || id === "lantern") return 0.28 * span;
  if (object.id.startsWith("xmas-fire-")) return 0.72 * span;
  if (id === "village-grey") return 0.4 * span;
  if (id === "santa_claus" || id === "starlight-rowan" || id === "starlight-rowan-v2" || id === "starlight-rowan-v3" || id === "starlight-rowan-v4" || id.startsWith("worker-") || name.includes("elf") || name.includes("santa")) return 0.5 * span;
  if (id === "cabin" || id.startsWith("cafe-") || id.startsWith("lodge-") || id.startsWith("booth-") || name.includes("cottage") || name.includes("cabin") || name.includes("chalet")) return 2.15 * span;
  if (id.includes("tree") || name.includes("tree")) return 0.9 * span;
  if (id.includes("rock") || name.includes("rock") || name.includes("boulder")) return 0.85 * span;
  return 0.52 * span;
}

export function collectObstacles(objects: FootprintSource[], extras: Obstacle[] = []) {
  const out: Obstacle[] = [];
  for (const object of objects) {
    if (object.props.destroyed === true) continue;
    const radius = footprintRadius(object);
    if (radius <= 0) continue;
    const {templateId:id,rotation:q,scale}=object;
    const stall=market.find(s=>s.id===object.id);
    const cottage=object.id.startsWith("xmas-cottage-");
    // Wall and foundation extents at runner height. Overhead roofs don't
    // block passage. Front steps and porch posts are separate obstacles.
    const chalet=cottage || id.startsWith("lodge-");
    const dims=stall || id.startsWith("booth-") ? [1.63,1.06]
      : id==="cafe-fence" ? [.18,2.14]
      : /^cafe-(shop|inn|porch|chapel)$/.test(id) ? [3.57,3.58]
      : chalet ? [2.18,1.78] : id==="cabin" ? [2.3,1.8] : null;
    const obstacle:Obstacle={id:object.id,x:object.position.x,z:object.position.z,radius};
    if(dims){
      const authored=stall?.yaw ?? (cottage ? cottageYaw[Number(object.id.slice(13))] ?? 0 : 0);
      const yaw=authored+(q?Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y)):0);
      const cos=Math.cos(yaw),sin=Math.sin(yaw);
      function part(x:number,z:number,w:number,d:number):Obstacle{
        const halfX=w*scale.x,halfZ=d*scale.z;
        return {id:object.id, x:object.position.x+x*scale.x*cos+z*scale.z*sin,
          z:object.position.z+z*scale.z*cos-x*scale.x*sin,
          box:{halfX,halfZ,cos,sin},radius:Math.hypot(halfX,halfZ)};
      }
      out.push(part(0,0,dims[0],dims[1]));
      if(chalet)out.push(part(0,2.19,.85,.42));
      if(!stall && (chalet || id==="cabin")){
        const broken=Number(object.props.brokenPosts ?? 0);
        for(const [i,post] of posts(false,chalet).entries()){
          if(!(broken & (1<<i)))out.push(part(post.x,post.z,.13,.13));
        }
      }
      if(/^cafe-(inn|porch|chapel)$/.test(id)){
        for(const x of [-2.94,-1.23,1.23,2.94])out.push(part(x,-4.85,.105,.105));
        out.push(part(0,-3.77,.8,.22));
      }
      continue;
    }else if(id==="cafe-elm" || id==="cafe-maple" || id==="cafe-spruce")obstacle.radius=.8*Math.max(scale.x,scale.z);
    else if(id==="cafe-lamp")obstacle.radius=.26*Math.max(scale.x,scale.z);
    out.push(obstacle);
  }
  for (const extra of extras) out.push(extra);
  return out;
}

function wrapAngle(delta: number) {
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

// Signed clearance from a disc or an oriented building, in world metres.
function clearance(x:number,z:number,o:Obstacle){
  const dx=x-o.x,dz=z-o.z,b=o.box;
  if(!b)return Math.sqrt(dx*dx+dz*dz)-o.radius;
  const u=Math.abs(dx*b.cos-dz*b.sin)-b.halfX;
  const v=Math.abs(dx*b.sin+dz*b.cos)-b.halfZ;
  if(u<0 || v<0)return Math.max(u,v);
  return Math.sqrt(u*u+v*v);
}

function clearLine(a:Point,b:Point,near:Obstacle[],margin:number){
  const dx=b.x-a.x,dz=b.z-a.z;
  const steps=Math.ceil(Math.sqrt(dx*dx+dz*dz)/.16);
  for(let i=1;i<=steps;i++){
    for(const o of near){
      if(clearance(a.x+dx*i/steps,a.z+dz*i/steps,o)<ALIEN_RADIUS+margin)return false;
    }
  }
  return true;
}

// Bounded flood fill only when the shortcut is blocked. Scratch buffers are
// shared across runners. Retain the nearest reachable cell for blocked goals.
const cell=.12, half=90, side=half*2+1, centre=half*side+half;
const parent=new Int16Array(side*side),queue=new Int16Array(side*side);
const neighbors=[1,-1,side,-side,side+1,side-1,-side+1,-side-1];
export function planRoute(start:Point,goal:Point,near:Obstacle[]){
  if(clearLine(start,goal,near,PASSAGE_MARGIN))return [goal];
  // Start with just the corridor and 1.2 m on either side. Only rasterize
  // the full 21.6 m square for a detour outside the local search.
  const gx=half+Math.round((goal.x-start.x)/cell);
  const gz=half+Math.round((goal.z-start.z)/cell);
  const local=search(start,goal,near,Math.max(0,Math.min(half,gx)-10),
    Math.min(side-1,Math.max(half,gx)+10),Math.max(0,Math.min(half,gz)-10),
    Math.min(side-1,Math.max(half,gz)+10));
  return local ?? search(start,goal,near,0,side-1,0,side-1) ?? [];
}

function search(start:Point,goal:Point,near:Obstacle[],left:number,right:number,top:number,bottom:number){
  parent.fill(-1);
  for(const o of near){
    const cx=(o.x-start.x)/cell+half,cz=(o.z-start.z)/cell+half;
    const r=(o.radius+ALIEN_RADIUS+PASSAGE_MARGIN)/cell;
    for(let z=Math.max(top,Math.ceil(cz-r));z<=Math.min(bottom,cz+r);z++)
      for(let x=Math.max(left,Math.ceil(cx-r));x<=Math.min(right,cx+r);x++)
        if(clearance(start.x+(x-half)*cell,start.z+(z-half)*cell,o)<ALIEN_RADIUS+PASSAGE_MARGIN)
          parent[z*side+x]=-2;
  }
  queue[0]=centre;
  parent[centre]=centre;
  let best=centre,score=Infinity,count=1;
  for(let k=0;k<count;k++){
    const i=queue[k],x=i%side,z=Math.floor(i/side);
    const d=(start.x+(x-half)*cell-goal.x)**2+(start.z+(z-half)*cell-goal.z)**2;
    if(d<score){score=d;best=i;if(d<=.08)break;}
    if(x===left || z===top || x===right || z===bottom)continue;
    for(const step of neighbors){
      const j=i+step;
      if(parent[j]!==-1)continue;
      if(Math.abs(step)>1 && Math.abs(step)!==side){
        const vertical=Math.sign(step)*side;
        // A rotated passage may have no axis-aligned steps. Check the
        // actual diagonal rather than requiring both adjacent cells.
        if(parent[i+vertical]===-2 || parent[j-vertical]===-2){
          const mx=start.x+(x-half+.5*(step-vertical))*cell;
          const mz=start.z+(z-half+.5*Math.sign(step))*cell;
          if(near.some(o=>clearance(mx,mz,o)<ALIEN_RADIUS+.02))continue;
        }
      }
      parent[j]=i;
      queue[count++]=j;
    }
  }
  if(score>.08 && (left>0 || top>0 || right<side-1 || bottom<side-1))return null;
  const path:Point[]=[];
  for(let i=best;i!==centre;i=parent[i]){
    const point={x:start.x+(i%side-half)*cell,z:start.z+(Math.floor(i/side)-half)*cell};
    path.push(point);
    if(clearLine(start,point,near,PASSAGE_MARGIN))break;
  }
  return path.reverse();
}

function separate(body: AlienBody, obstacles: Obstacle[]) {
  let hits = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (const obstacle of obstacles) {
      if (obstacle.id === body.id) continue;
      const gap=clearance(body.x,body.z,obstacle)-ALIEN_RADIUS;
      if(gap>=0)continue;
      hits++;
      // Gradient gives the nearest outward normal, including box corners.
      const dx=clearance(body.x+.001,body.z,obstacle)-clearance(body.x-.001,body.z,obstacle);
      const dz=clearance(body.x,body.z+.001,obstacle)-clearance(body.x,body.z-.001,obstacle);
      const dist=Math.hypot(dx,dz);
      const nx=dist<1e-6 ? Math.sin(body.heading) : dx/dist;
      const nz=dist<1e-6 ? Math.cos(body.heading) : dz/dist;
      body.x+=nx*(.012-gap);
      body.z+=nz*(.012-gap);
      const vx = Math.sin(body.heading) * Math.max(body.speed, 0.8);
      const vz = Math.cos(body.heading) * Math.max(body.speed, 0.8);
      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        const rx = vx - 2 * vn * nx + nx * 1.15;
        const rz = vz - 2 * vn * nz + nz * 1.15;
        body.heading = Math.atan2(rx, rz);
        body.bounce = BOUNCE_TIME;
        body.speed = Math.max(body.speed, Math.hypot(rx, rz) * 0.92);
      }
    }
  }
  return hits;
}

export function stepAlien(body:AlienBody,dt:number,desiredHeading:number,cruise:number,obstacles:Obstacle[],target?:Point,canStep?:(x:number,z:number)=>boolean){
  const step=Math.min(.05,Math.max(0,dt));
  const near=obstacles.filter(o=>o.id!==body.id && Math.abs(body.x-o.x)<12+o.radius && Math.abs(body.z-o.z)<12+o.radius);
  if(separate(body,near)){
    body.route.length=0;
    body.retry=0;
  }
  body.retry-=step;
  body.bounce=Math.max(0,body.bounce-step);
  if(body.bounce>0)return body;
  const goal=target ?? {x:body.x+5*Math.sin(desiredHeading),z:body.z+5*Math.cos(desiredHeading)};
  const distance=(p:Point)=>Math.hypot(p.x-body.x,p.z-body.z);
  if(body.goal!==target || body.retry<=0){
    body.route=planRoute(body,goal,near);
    body.goal=target;
    body.retry=.65;
  }
  // Do not cut a tight corner just because the next cell is close.
  while(body.route.length && distance(body.route[0])<(body.route.length===1 ? .13 : .01))body.route.shift();
  while(body.route.length>1 && clearLine(body,body.route[1],near,PASSAGE_MARGIN))body.route.shift();
  const next=body.route[0];
  if(!next){
    body.stuck+=step;
    body.speed=0;
    return body;
  }
  const angle=Math.atan2(next.x-body.x,next.z-body.z);
  const turn=wrapAngle(angle-body.heading);
  body.heading+=Math.max(-6*step,Math.min(6*step,turn));
  body.speed=cruise*Math.max(0,Math.cos(turn));
  const travel=Math.min(distance(next),body.speed*step);
  // On open ground follow the turning body through a curve. Keep the
  // planner's exact line for tight corners and short final approaches.
  let x=body.x+Math.sin(angle)*travel,z=body.z+Math.cos(angle)*travel;
  if(body.exploration && body.route.length===1 && distance(next)>1 && Math.abs(turn)>.01){
    const arc={x:body.x+Math.sin(body.heading)*travel,z:body.z+Math.cos(body.heading)*travel};
    if(!overlapsObstacle(arc.x,arc.z,near,body.id,PASSAGE_MARGIN) &&
       clearLine(arc,next,near,PASSAGE_MARGIN)){
      x=arc.x;z=arc.z;
    }
  }
  if(canStep && !canStep(x,z)){
    body.speed=0;
    body.stuck=.5;
    return body;
  }
  // Reject an unsafe step even if an object has moved since the last search.
  if(near.some(o=>clearance(x,z,o)<ALIEN_RADIUS+.006)){
    body.retry=0;
    body.stuck+=step;
    return body;
  }
  body.x=x;body.z=z;
  body.stuck=0;
  return body;
}

export function overlapsObstacle(x: number, z: number, obstacles: Obstacle[], selfId = "",margin=0) {
  for (const obstacle of obstacles) {
    if (obstacle.id === selfId) continue;
    if (clearance(x,z,obstacle) < ALIEN_RADIUS+margin - 1e-4) return true;
  }
  return false;
}

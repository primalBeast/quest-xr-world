import * as T from "three";
import type { HobbitAppearance, HobbitProfile, HobbitProp } from "../shared/shireHobbits.ts";
import { acquireMaterial, releaseMaterial, tile, type Finish } from "./shireHobbitMaterials.ts";

export type { HobbitProp };
type Tier=0|1|2;
type Point=[number,number,number];
type Ring=[y:number,rx:number,rz:number,z?:number,x?:number];
type BoneName="root"|"pelvis"|"spine"|"chest"|"neck"|"head"|
  `${"shoulder"|"upperArm"|"forearm"|"hand"|"thigh"|"shin"|"foot"}${"L"|"R"}`;
type Bones=Record<BoneName,T.Bone>;
type Weight=BoneName|((y:number,x:number)=>[BoneName,BoneName,number]);
type Sculpt=(p:T.Vector3,color:T.Color,angle:number,row:number)=>void;
const sides=[1,-1] as const;
const clamp=(x:number)=>T.MathUtils.clamp(x,0,1);
const tau=Math.PI*2;
const brass=0xeab457, leather=0x61391e, wood=0x885231;

// All dimensions are in thousandths of standing height, facing +Z.
// Rings share indices around the seam and terminate in single pole vertices.
class Surface {
  positions:number[]=[]; colors:number[]=[]; uv:number[]=[]; indices:number[]=[];
  joints:number[]=[]; weights:number[]=[]; blink:number[]=[];
  readonly scale:number;
  readonly names:BoneName[];
  constructor(scale:number,names:BoneName[]){this.scale=scale;this.names=names;}
  rings(bone:Weight,color:number,finish:Finish,n:number,rows:Ring[],sculpt?:Sculpt){
    const t=tile(finish);
    let prev=0,count=0;
    rows.forEach(([y,w,d,z=0,x=0],j)=>{
      const start=this.positions.length/3, size=w||d?n:1;
      for(let i=0;i<size;i++){
        const a=tau*i/n;
        const p=new T.Vector3(x+w*Math.sin(a),y,z+d*Math.cos(a));
        const c=new T.Color(color);
        sculpt?.(p,c,a,j);
        const [b,next,f]=typeof bone==="string"?[bone,bone,0]:bone(p.y,p.x);
        this.joints.push(this.names.indexOf(b),this.names.indexOf(next),0,0);
        this.weights.push(1-f,f,0,0);
        this.positions.push(...p.multiplyScalar(this.scale).toArray());
        this.colors.push(...c.toArray());
        this.blink.push(0,0,0);
        this.uv.push((t%4+.5+.43*Math.sin(a))/4,(3-Math.floor(t/4)+.07+.86*j/(rows.length-1))/4);
      }
      if(j)for(let i=0;i<n;i++){
        const l=prev+i%count,r=prev+(i+1)%count,u=start+i%size,v=start+(i+1)%size;
        if(count>1)this.indices.push(l,r,u);
        if(size>1)this.indices.push(r,v,u);
      }
      prev=start;count=size;
    });
  }
  oval(b:Weight,c:number,f:Finish,[x,y,z]:Point,[w,h,d]:Point,n=6,k=2,sculpt?:Sculpt){
    const rows:Ring[]=[[y-h,0,0,z,x]];
    for(let i=1;i<=k;i++){
      const a=Math.PI*i/(k+1);
      rows.push([y-h*Math.cos(a),w*Math.sin(a),d*Math.sin(a),z,x]);
    }
    rows.push([y+h,0,0,z,x]);
    this.rings(b,c,f,n,rows,sculpt);
  }
  // Tapered sweep between arbitrary anchors, including horizontal trim.
  rod(b:Weight,c:number,f:Finish,from:Point,to:Point,r:number,end=r,n=5){
    const origin=new T.Vector3(...from),delta=new T.Vector3(...to).sub(origin);
    const len=delta.length();
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    this.rings(b,c,f,n,[[-r*.4,0,0],[0,r,r],[len,end,end],[len+end*.4,0,0]],
      p=>p.applyQuaternion(q).add(origin));
  }
  build(blink=false){
    const g=new T.BufferGeometry();
    g.setIndex(this.indices);
    for(const [key,data,width] of [["position",this.positions,3],["color",this.colors,3],["uv",this.uv,2],
      ["skinWeight",this.weights,4]] as const)g.setAttribute(key,new T.Float32BufferAttribute(data,width));
    g.setAttribute("skinIndex",new T.Uint16BufferAttribute(this.joints,4));
    if(blink){
      g.morphTargetsRelative=true;
      g.morphAttributes.position=[new T.Float32BufferAttribute(this.blink,3)];
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

function skeletonFor(a:HobbitAppearance){
  const bones={} as Bones, list:T.Bone[]=[];
  function joint(name:BoneName,parent:BoneName|null,x:number,y:number,z=0){
    const b=bones[name]=new T.Bone();
    b.name=name;
    b.position.set(x,y,z).multiplyScalar(a.height/1000);
    if(parent){
      bones[parent].worldToLocal(b.position);
      bones[parent].add(b);
    }
    list.push(b);
  }
  joint("root",null,0,0);
  joint("pelvis","root",0,449);
  joint("spine","pelvis",0,547);
  joint("chest","spine",0,681);
  joint("neck","chest",0,786);
  joint("head","neck",0,836,6);
  for(const s of sides){
    const l=s===1?"L":"R", x=s*a.shoulderWidth*500;
    joint(`shoulder${l}`,"chest",s*63,749);
    joint(`upperArm${l}`,`shoulder${l}`,x,730);
    joint(`forearm${l}`,`upperArm${l}`,x+s*41,571);
    joint(`hand${l}`,`forearm${l}`,x+s*51,442,47);
    joint(`thigh${l}`,"pelvis",s*65,443);
    joint(`shin${l}`,`thigh${l}`,s*72,251,8);
    joint(`foot${l}`,`shin${l}`,s*76,59);
  }
  bones.root.updateMatrixWorld(true);
  return {bones,skeleton:new T.Skeleton(list)};
}

// One curved strip from the lower lid to the brow. The eye tile holds
// the iris and catchlight so the upper lid can slide over them on a blink.
function eye(g:Surface,a:HobbitAppearance,s:number){
  const start=g.positions.length/3,head=g.names.indexOf("head"),w=a.faceWidth;
  const rows=[-10,-3.6,0,4,5,11,15,17,23];
  for(const [j,y] of rows.entries())for(let i=0;i<=8;i++){
    const u=i/4-1,arch=1-u*u;
    const x=28+u*(j<5?13:19),base=883+1.1*u;
    const height=base+y*(j>0&&j<5?.06+.94*arch:1)+Math.max(0,j-5)*(1.8*arch-1.4*u);
    const z=8+66*Math.sqrt(1-(x/71)**2)+[-3,2,4,3,3,2,3,3,-2][j]*arch
      +(j>=5?4:1)-(j<5?3:6)*u**4;
    const exposed=j>=1&&j<=3,brow=j===6||j===7;
    const t=tile("eye");
    const color=new T.Color(exposed?0xffffff:brow?a.hairColor:a.skinTone);
    color.multiplyScalar([.98,.76,1,.65,.56,1,.66,.95,1][j]);
    if(brow)color.lerp(new T.Color(a.skinTone),u**4);
    if(!exposed&&!brow)color.lerp(new T.Color(a.skinTone),u*u);
    g.positions.push(s*x*w*g.scale,height*g.scale,z*g.scale);
    g.colors.push(...color.toArray());
    g.joints.push(head,0,0,0);g.weights.push(1,0,0,0);
    g.uv.push((t%4+.5+.43*s*u)/4,(3-Math.floor(t/4)+.5+(exposed?(height-base)*.033:j===0?-.4:.4))/4);
    g.blink.push(0,j>=2&&j<=4?-(height-base+3*arch)*g.scale:0,0);
    if(i&&j){
      const k=start+j*9+i;
      const quad=[k-10,k-9,k,k-10,k,k-1];
      g.indices.push(...(s>0?quad:quad.reverse()));
    }
  }
}

function face(g:Surface,a:HobbitAppearance,t:Tier){
  const w=a.faceWidth, skin=a.skinTone, hair=a.hairColor, h="head";
  const blush=new T.Color(0xc44b3a);
  if(t===2){
    g.oval(h,skin,"skin",[0,897,9],[79*w,87,78],6,2);
    g.oval(h,hair,"hair",[0,950,-14],[96,50,91],6,1);
    return;
  }
  g.rings(h,skin,"skin",t?9:20,[
    [809,0,0,39],[817,34*w,39,31],...(t?[]:[[827,46*w,51,25]] as Ring[]),
    [838,55*w,57,18],...(t?[]:[[850,63*w,63,14]] as Ring[]),[865,69*w,68,10],
    [887,71*w,65,8],[908,72*w,72,7],[942,70*w,70,5],[977,0,0,0]
  ],(p,c,angle)=>{
    const cheek=Math.exp(-(((Math.abs(p.x)-36)/20)**2+((p.y-865)/17)**2));
    if(Math.cos(angle)>0){
      p.z+=cheek*6;
      if(!t){
        const socket=Math.exp(-(((Math.abs(p.x)-28*w)/18)**2+((p.y-886)/10)**2));
        const nose=Math.exp(-((p.x/13)**2+((p.y-855)/10)**2));
        p.z-=socket*3;
        c.multiplyScalar(1-.24*socket-.26*nose-.24*clamp((830-p.y)/18));
      }
      c.lerp(blush,cheek*a.cheekRosiness);
    }
  });
  g.rings(h,skin,"skin",t?5:10,[[855,0,0,79],[860,14*a.noseSize,10,80],
    [867,12*a.noseSize,14*a.noseSize,82],...(t?[]:[[875,8,10,79]] as Ring[]),
    [895,6,6,74],[906,0,0,74]],(p,c,u,j)=>{
      if(j===1){
        const nostril=Math.sin(2*u)**2;
        p.y-=nostril*1.8;p.z+=nostril*2;
        c.multiplyScalar(.78-.56*nostril);
      }else if(!j)c.multiplyScalar(.48);
    });
  g.oval(h,hair,"hair",[0,930,-16],[84*w,64,80],t?8:11,t?2:4,(p,c,u,j)=>{
    p.y+=4*Math.sin(5*u+j);
    c.multiplyScalar(.88+.22*Math.cos(5*u-j));
  });
  if(t)return;
  for(const s of sides){
    g.rings(h,skin,"skin",6,[[853,0,0,3,s*68*w],[865,11,10,2,s*72*w],
      [883,12,12,-2,s*76*w],[904,0,0,-11,s*91*w]],(p,c,angle)=>c.lerp(blush,.32*Math.max(0,Math.cos(angle))));
    eye(g,a,s);
    g.oval(h,0x6a3327,"skin",[s*7*a.noseSize,860,89],[3.2,1.6,1.7],5,1);
    g.rod(h,0x893f32,"skin",[0,841,77],[s*20,843,72],2.1,.6);
    if(a.sideburns)g.oval(h,hair,"hair",[s*64*w,882,32],[11,34,13],6,2);
  }
  g.oval(h,0xd87d69,"skin",[0,839,76],[17,3,3],8,2);
  // Stagger the fringe and nape. Twist each lock and lighten its ridges.
  for(let i=0;i<16&&a.hat==="none";i++){
    const u=i*2.4,r=Math.sqrt((i+1)/16);
    if(a.hairStyle==="receding"&&Math.cos(u)>.3)continue;
    g.oval(h,hair,"hair",[63*r*Math.sin(u)*w,981-31*r*r,68*r*Math.cos(u)-9],
      [30,22,30],6,1,(p,c,v,j)=>{
        p.x+=6*Math.sin(u+j*2);
        c.multiplyScalar(.99+.32*Math.sin(2*v-j+u));
      });
  }
  for(let i=0;i<22;i++){
    const angle=i*tau/22, front=Math.cos(angle);
    const fringe=Math.max(0,front),part=a.hairStyle==="parted"?Math.max(0,1-Math.abs(Math.sin(angle)-.28)*3):0;
    if(a.hairStyle==="receding"&&front>.64)continue;
    const y=900+fringe*33+Math.min(0,front)*24+part*21+Math.sin(i*17)*(a.hairStyle==="tousled"?14:7);
    g.oval(h,hair,"hair",[Math.sin(angle)*71*w,y,front*73-5],[24,24+i%3*3,24],5,2,(p,c,u,j)=>{
      p.x+=7*Math.sin(i+j*1.7);p.z+=6*Math.cos(j*1.7+i);
      p.y+=i%2?6:-4;
      if(j===1||j===2){
        const curl=3*Math.sin(u*2+i+j);
        p.y+=curl;p.z+=curl*front;
      }
      c.multiplyScalar(.95+.26*Math.cos(u*3+j+i));
    });
  }
  if(a.hairStyle==="pinned")g.oval(h,hair,"hair",[0,940,-84],[52,48,42],9,3);
  if(a.hat!=="none"){
    const straw=a.hat==="straw",bonnet=a.hat==="bonnet";
    const color=straw?0xdeb56b:bonnet?a.apronColor:a.bottomColor;
    g.oval(h,color,straw?"wicker":"tweed",[0,968,bonnet?-26:0],[93,43,97],10,3);
    g.oval(h,color,straw?"wicker":"linen",[0,952,straw?0:40],[straw?135:89,8,straw?135:76],12,1);
  }
}

function body(g:Surface,a:HobbitAppearance,t:Tier){
  const female=a.sex==="female",skin=a.skinTone,shirt=a.shirtColor,pants=a.bottomColor;
  const vest=a.hasBraces?shirt:a.waistcoatColor,outer=a.hasJacket?a.jacketColor:shirt;
  const w=a.shoulderWidth*500,b=88+a.belly*38,waist=99+a.belly*28;
  const torso:Weight=y=>y>610?["spine","chest",clamp((y-610)/104)]:["pelvis","spine",clamp((y-455)/100)];
  const cloth:Sculpt=(p,c,u,j)=>{
    if(a.hasJacket&&Math.cos(u)<.74)c.set(outer);
    if(t&&j>=4&&Math.cos(u)>.84)c.set(shirt);
    if(a.hasShawl&&p.y>=700)c.set(a.shawlColor);
  };
  g.rings(torso,vest,a.hasBraces?"linen":a.waistcoatPattern,[14,9,6][t],t===2?
    [[423,0,0],[483,waist,b],[717,w,81],[797,0,0]]:
    [[422,0,0],[453,waist,b-11,8],[530,waist+8,b,12],[626,waist-4,87,5],
      [706,w,83],[750,w-9,65],[782,49,42],[783,0,0]],cloth);
  if(t===2)g.oval("neck",skin,"skin",[0,796,0],[45,44,44],5,1);
  else g.rings(y=>["chest","neck",clamp((y-770)/45)],skin,"skin",7,
    [[757,45,40],[800,40,38],[841,44,42]]);
  if(!t){
    // Inset shirt front follows the depth of the chest to the V.
    if(!a.hasBraces)g.rings(torso,shirt,"linen",8,[[631,0,0,95],[706,39,12,81],[751,57,14,62],[774,0,0,42]]);
    g.oval("chest",shirt,"linen",[0,775,3],[68,23,59],10,2);
    for(const s of sides){
      g.rod("chest",shirt,"linen",[s*27,780,52],[s*45,733,70],19,3);
      const trim=a.hasBraces?leather:a.hasShawl?a.shawlColor:a.hasJacket?outer:a.waistcoatColor;
      const x=a.hasBraces?66:13;
      g.rod(torso,trim,a.hasBraces?"leather":"tweed",[s*(a.hasBraces?83:54),750,64],[s*x,630,a.hasBraces?72:95],
        a.hasShawl?34:18,a.hasShawl?18:6,6);
      if(!female&&!a.hasBraces){
        // Slanted welt following the belly.
        const depth=(x:number)=>12+b*Math.sqrt(1-(x/(waist+8))**2);
        g.rod(torso,trim,"tweed",[s*32,523,depth(32)],[s*78,531,depth(78)],5,4,4);
      }
      if(a.hasBraces){
        const front=12+b*Math.sqrt(1-(x/(waist+8))**2);
        g.rod(torso,trim,"leather",[s*x,630,72],[s*x,530,front],8);
        g.rod(torso,trim,"leather",[s*x,530,front],[s*x,461,front-15],8);
      }
      if(female)for(let i=0;i<3;i++){
        const y=490+44*i,z=b+17-i*6;
        g.rod(torso,0xe4c08c,"linen",[s*20,y,z],[-s*20,y+36,z-5],2,2,4);
      }
    }
    if(!female&&!a.hasBraces)for(const [y,z] of [[478,b+4],[530,b+14],[583,b*.45+59],[626,95]])
      g.oval(torso,brass,"metal",[0,y,z],[6,6,5],7,2);
  }
  if(female){
    const skirt:Weight=(y,x)=>["pelvis",x>0?"thighL":"thighR",
      .45*clamp((460-y)/300)*clamp(Math.abs(x)/90)];
    g.rings(skirt,pants,"linen",[30,10,8][t],t===2?[[100,173,130],[330,142,115],[475,108,96]]:
      [[93,0,0],[104,185,148],[162,181,144],[368,141,116],[490,waist+4,b,7]],(p,c,u)=>{
        const fold=1+.045*Math.sin(9*u);
        p.x*=fold;p.z*=fold;
        if(a.hasApron&&Math.cos(u)>.62)c.set(a.apronColor);
        if(!t)c.multiplyScalar(.92+.16*Math.sin(9*u));
        if(p.y<150)c.multiplyScalar(.73);
      });
  }
  for(const s of sides){
    const l=s===1?"L":"R",x=w*s,e=x+s*41,h=x+s*51;
    const arm:Weight=y=>y>690?[`upperArm${l}`,`shoulder${l}`,clamp((y-690)/94)]:
      y>500?[`forearm${l}`,`upperArm${l}`,clamp((y-535)/75)]:[`hand${l}`,`forearm${l}`,clamp((y-412)/56)];
    const n=[8,6,4][t], hand=`hand${l}` as const;
    g.rings(arm,outer,a.hasJacket?"tweed":"linen",n,t===2?
      [[557,31,32,0,e],[720,49,50,0,x],[756,0,0,0,x]]:
      [[551,31,35,0,e],[578,42,41,0,e],[659,45,49,0,x+21*s],[713,50,52,0,x],[744,40,43,0,x-s*8],[758,0,0,0,x-s*21]],
      (p,c,u)=>{if(a.hasShawl&&p.y>680)c.set(a.shawlColor);p.z+=3*Math.sin(u*4);});
    g.rings(arm,skin,"skin",n,t===2?[[358,0,0,64,h],[434,28,30,50,h],[572,32,32,0,e]]:
      [[411,20,22,55,h],[454,21,24,42,h],[519,32,33,16,e],[577,30,32,0,e]]);
    if(t<2){
      g.oval(hand,skin,"skin",[h,407,58],[26,43,32],n,2);
      if(!t){
        g.oval(arm,shirt,"linen",[e,570,0],[48,21,48],8,2);
        g.rod(hand,skin,"skin",[h-s*13,425,75],[h-s*25,397,88],12,9);
        for(let i=0;i<3;i++)g.oval(hand,skin,"skin",[h,380+2*i,43+i*16],[17,20,11],5,1);
      }
    }
    const thigh=`thigh${l}` as const,shin=`shin${l}` as const,foot=`foot${l}` as const;
    const leg:Weight=y=>y>395?[thigh,"pelvis",clamp((y-395)/91)]:
      y>145?[shin,thigh,clamp((y-208)/86)]:[foot,shin,clamp((y-40)/59)];
    const k=s*72,f=s*76;
    if(!female)g.rings(leg,pants,"tweed",n,t===2?[[217,42,44,8,k],[455,61,75,0,s*59]]:
      [[204,37,40,6,k],[226,45,48,7,k],[267,54,55,8,k],[403,65,78,0,s*57],[475,61,79,0,s*55],[493,0,0,0,s*55]]);
    if(!female||t!==2)g.rings(leg,skin,"skin",n,t===2?[[39,23,24,0,f],[234,39,39,8,k]]:
      [[32,27,28,0,f],[89,24,27,0,f],[164,39,42,-4,k],[230,34,36,8,k]]);
    g.rings(foot,skin,"skin",n,t?
      [[0,0,0,41,f],[22,55,99,46,f],[75,0,0,0,f]]:
      [[0,0,0,41,f],[5,49,89,40,f],[24,56,96,43,f],[48,46,77,28,f],[80,31,38,0,f],[86,0,0,0,f]],
      (p,c,u,j)=>{
        p.x=f+(p.x-f)*(.89+.19*Math.cos(u));
        if(j<2)c.multiplyScalar(.66);
      });
    if(!t){
      for(let i=0;i<5;i++)g.oval(foot,skin,"skin",[f+s*(i*19-36),18,132-i*i*1.15],
        [16-i*1.5,17-i,26-i*2],6,2);
      for(let i=0;i<7;i++){
        const x=(i-3)*10;
        g.oval(foot,a.hairColor,"down",[f+x,60-.009*x*x,75+Math.sin(i*5)*9],
          [10,10,45+i%3*5],5,1,(p,c,u)=>{
            p.y+=.36*(74-p.z)+3*Math.sin(u*2+i);
            p.x+=.14*x*Math.sin((p.z-74)*.04)+4*Math.cos(i+u*3);
            c.multiplyScalar(.68+.32*Math.cos(2*u+i));
          });
      }
    }
  }
}

const bowl:Point=[0,51,177];
function accessory(prop:HobbitProp,scale:number){
  const g=new Surface(scale,["root"]),b="root",iron=0x8c8981;
  const shaft=(from:Point,to:Point,r:number,end=r)=>g.rod(b,wood,"wood",from,to,r,end,6);
  switch(prop){
    case "pipe":
      shaft([0,0,-24],[0,14,177],4,7);
      g.rings(b,0x66311c,"wood",9,[[1,0,0,177],[12,16,16,177],[45,23,23,177],[52,21,21,177],[47,0,0,177]]);
      g.oval(b,0xff6727,"ember",bowl,[16,3,16],8,1);
      break;
    case "stick":
      shaft([0,-398,43],[6,-180,12],11,14);
      shaft([6,-180,12],[0,51,0],14,11);
      shaft([0,49,0],[0,63,-55],15,18);
      break;
    case "hoe":
      shaft([0,-363,100],[0,443,-122],11);
      g.rod(b,iron,"metal",[0,-363,100],[0,-377,180],14,10);
      g.oval(b,iron,"metal",[0,-376,179],[61,9,46],8,2);
      break;
    case "trowel":
      shaft([0,64,-29],[0,-66,30],15,10);
      g.rings(b,iron,"metal",8,[[-210,0,0,94],[-148,41,9,70],[-95,34,8,47],[-58,0,0,29]],
        p=>{p.z+=p.x*p.x*.009;});
      break;
    case "basket":
    case "watering-can":{
      const can=prop==="watering-can",c=can?0xbf7242:0xc48b46,f=can?"metal":"wicker";
      for(let i=0;i<5;i++){
        const pt=(j:number):Point=>[0,106*Math.sin(j*Math.PI/5)-106,97*Math.cos(j*Math.PI/5)];
        g.rod(b,c,f,pt(i),pt(i+1),7,7,4);
      }
      g.rings(b,c,f,10,[[-234,0,0],[-228,can?83:68,90],[-107,86,112],[-97,90,116],[-93,78,103],[-204,0,0]],
        (p,col,u,j)=>{if(j===5)col.multiplyScalar(.15);});
      if(can){
        g.rod(b,c,f,[0,-196,67],[0,-72,241],23,12,4);
        g.rod(b,iron,"metal",[0,-72,241],[0,-55,264],12,34,4);
      }
      break;
    }
    case "wheelbarrow":{
      for(const side of [0,1]){
        shaft([side*370,8,-44],[110*side+130,-295,710],16);
        shaft([side*324+23,-118,274],[side*324+23,-394,240],14);
      }
      g.rings(b,wood,"wood",10,[[-240,0,0,429,185],[-214,143,201,429,185],
        [-49,204,280,429,185],[-45,183,252,429,185],[-201,0,0,429,185]],
        (p,c,u,j)=>{if(j===4)c.multiplyScalar(.34);});
      g.rod(b,leather,"wood",[160,-293,707],[210,-293,707],106,106,12);
      g.rod(b,iron,"metal",[119,-293,707],[251,-293,707],17,17,6);
      break;
    }
  }
  return g.build();
}

function label(name:string){
  let map:T.CanvasTexture|null=null;
  if(typeof document!=="undefined"){
    const canvas=document.createElement("canvas");
    canvas.width=512;canvas.height=80;
    const ctx=canvas.getContext("2d");
    if(ctx){
      ctx.font="600 40px Georgia, serif";
      ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.strokeStyle="#291a10";ctx.lineWidth=7;ctx.lineJoin="round";
      ctx.strokeText(name,256,40,490);ctx.fillStyle="#fff4d5";ctx.fillText(name,256,40,490);
      map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    }
  }
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
  sprite.scale.set(.84,.131,1);sprite.visible=false;sprite.name=name;
  return sprite;
}

export interface HobbitVisual {
  root:T.Group; skeleton:T.Skeleton; bones:Bones;
  lod0:T.SkinnedMesh; lod1:T.SkinnedMesh; lod2:T.SkinnedMesh;
  propR:T.Group; propL:T.Group; nameplate:T.Sprite;
  setLod(tier:Tier):void;
  setBlink(amount:number):void;
  setNameplateVisible(visible:boolean,opacity?:number):void;
  updateNameplate(distanceMetres:number):void;
  setPropVisible(prop:HobbitProp):void;
  smokePuff(target?:T.Vector3):T.Vector3|null;
  dispose():void;
}

export function createHobbitRig(profile:HobbitProfile):HobbitVisual {
  const a=profile.appearance,scale=a.height/1000;
  const root=new T.Group(),{bones,skeleton}=skeletonFor(a);
  root.name=profile.id;root.add(bones.root);
  const material=acquireMaterial();
  function mesh(t:Tier){
    const g=new Surface(scale,skeleton.bones.map(b=>b.name as BoneName));
    body(g,a,t);face(g,a,t);
    const m=new T.SkinnedMesh(g.build(!t),material);
    m.name=profile.id+"-lod"+t;
    root.add(m);m.bind(skeleton);
    // Allow for swinging limbs without CPU reskinning during frustum tests.
    m.boundingSphere=new T.Sphere(new T.Vector3(0,a.height*.5,0),a.height*.85);
    return m;
  }
  const lod0=mesh(0),lod1=mesh(1),lod2=mesh(2);
  function socket(hand:T.Bone,name:string){
    const group=new T.Group();
    group.name=name;group.position.set(0,-43,14).multiplyScalar(scale);
    hand.add(group);return group;
  }
  const propR=socket(bones.handR,"propR"),propL=socket(bones.handL,"propL");
  const nameplate=label(profile.name);
  bones.head.add(nameplate);nameplate.position.y=a.height*.31;
  let current:HobbitProp="none",held:T.Mesh|undefined,disposed=false;
  function setPropVisible(prop:HobbitProp){
    if(current===prop)return;
    held?.removeFromParent();held?.geometry.dispose();
    held=undefined;current=prop;
    if(prop==="none")return;
    held=new T.Mesh(accessory(prop,scale),material);
    held.name=prop;held.visible=lod0.visible;
    if(prop==="wheelbarrow")held.scale.x=(a.shoulderWidth*1000+102)/370;
    (prop==="basket"?propL:propR).add(held);
  }
  function setLod(t:Tier){
    lod0.visible=t===0;lod1.visible=t===1;lod2.visible=t===2;
    if(held)held.visible=t===0;
    if(t)nameplate.visible=false;
  }
  setLod(0);setPropVisible(a.prop);
  return {root,skeleton,bones,lod0,lod1,lod2,propR,propL,nameplate,setLod,setPropVisible,
    setBlink(amount){lod0.morphTargetInfluences![0]=clamp(amount);},
    updateNameplate(distanceMetres){
      this.setNameplateVisible(distanceMetres<7,T.MathUtils.smoothstep(7-distanceMetres,0,1.5));
    },
    setNameplateVisible(visible,opacity=1){
      nameplate.material.opacity=clamp(opacity);
      nameplate.visible=visible&&lod0.visible&&opacity>0;
    },
    smokePuff(target=new T.Vector3()){
      return current==="pipe"&&held?.visible?held.localToWorld(target.set(...bowl).multiplyScalar(scale)):null;
    },
    dispose(){
      if(disposed)return;
      disposed=true;root.removeFromParent();
      for(const m of [lod0,lod1,lod2,held])m?.geometry.dispose();
      nameplate.material.map?.dispose();nameplate.material.dispose();
      skeleton.dispose();releaseMaterial();root.clear();
    }
  };
}

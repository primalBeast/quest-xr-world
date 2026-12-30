import * as T from "three";
import type { OrcProfile, OrcAppearance } from "../shared/mordorOrcs.ts";
import { ResidentSurface, label, type Point, type Ring, type Weight } from "./residentSurface.ts";
import { acquireMaterial, releaseMaterial, tile, type Finish } from "./mordorOrcMaterials.ts";

type Tier=0|1|2;
type BoneName="root"|"pelvis"|"spine"|"chest"|"neck"|"head"|"jaw"|
  `${"shoulder"|"upperArm"|"forearm"|"hand"|"thigh"|"shin"|"foot"}${"L"|"R"}`;
type Bones=Record<BoneName,T.Bone>;
type Surface=ResidentSurface<BoneName,Finish>;
const sides=[1,-1] as const;
const clamp=(x:number)=>T.MathUtils.clamp(x,0,1);
const hide=0x573a2b,strap=0x392a25,mail=0x69655e,edge=0xa8a094,ivory=0xd4bc83,black=0x211b19;

// Bind coordinates are thousandths of height. Keep the head ahead of the
// shoulders even at rest, with more forward reach on the smaller frames.
function frame(a:OrcAppearance){
  const width=a.build==="hulking"?1.13:a.build==="wiry"?.81:1;
  const h=a.hunch*1000+32;
  return {width,h,shoulder:144*width,wrist:749-1000*a.armLength,reach:121+h*.49};
}
function skeletonFor(a:OrcAppearance){
  const {h,shoulder,wrist,reach}=frame(a);
  const bones={} as Bones,list:T.Bone[]=[];
  function joint(name:BoneName,parent:BoneName|null,x:number,y:number,z=0){
    const b=bones[name]=new T.Bone();
    b.name=name;b.position.set(x,y,z).multiplyScalar(a.height/1000);
    if(parent){
      bones[parent].worldToLocal(b.position);
      bones[parent].add(b);
    }
    list.push(b);
  }
  joint("root",null,0,0);
  joint("pelvis","root",0,472);
  joint("spine","pelvis",0,570,-12);
  joint("chest","spine",0,690);
  joint("neck","chest",0,806,h*.44);
  joint("head","neck",0,864,h-18);
  joint("jaw","head",0,887,h+14);
  for(const s of sides){
    const l=s===1?"L":"R";
    joint(`shoulder${l}`,"chest",s*66,790,h*.31);
    joint(`upperArm${l}`,`shoulder${l}`,s*shoulder,770,h*.43);
    joint(`forearm${l}`,`upperArm${l}`,s*(shoulder+51),580,26);
    joint(`hand${l}`,`forearm${l}`,s*(shoulder+53),wrist,reach);
    joint(`thigh${l}`,"pelvis",s*62,470);
    joint(`shin${l}`,`thigh${l}`,s*115,252,34);
    joint(`foot${l}`,`shin${l}`,s*93,62);
  }
  bones.root.updateMatrixWorld(true);
  return {bones,skeleton:new T.Skeleton(list)};
}

function trunk(g:Surface,a:OrcAppearance,t:Tier){
  const {width:w,h}=frame(a),iron=a.armourTint;
  const n=[12,8,5][t];
  const torso:Weight<BoneName>=y=>y<610?["pelvis","spine",clamp((y-475)/95)]:
    y<795?["spine","chest",clamp((y-610)/100)]:["chest","neck",clamp((y-795)/58)];
  const leather=a.armour==="lamellar";
  const material=leather?"hide":a.armour==="chainmail"?"mail":"iron";
  const rows:Ring[]=t===2?[[339,0,0],[390,125*w,90],[570,98*w,76,-12],[770,184*w,100,h*.25],[851,78,68,h*.6],[884,0,0,h]]:
    [[426,0,0],[478,115*w,85],[550,97*w,75,-12],[621,108*w,86,-10],
     [710,145*w,105,0],[765,158*w,97,h*.22],[803,119*w,77,h*.33],[839,57,54,h*.6],[867,0,0,h]];
  g.rings(torso,leather?hide:iron,material,n,rows,(p,c,u,j)=>{
    if(!t&&j>=3&&j<=5)p.z+=Math.max(0,Math.cos(u))**8*9;
    c.multiplyScalar(.76+.22*Math.sin(j*1.6)+.08*Math.cos(u*3));
  });
  if(t===2)return;
  g.rings("pelvis",a.armour==="chainmail"?mail:strap,a.armour==="chainmail"?"mail":"hide",n,
    [[350,0,0],[369,137*w,101],[487,122*w,94],[523,100*w,80],[530,0,0]],
    (p,c,u,j)=>{if(j===1)p.y+=14*Math.sin(5*u);});
  g.rings("pelvis",hide,"hide",n,[[490,0,0],[493,124*w,97],[527,114*w,89,-7],[529,0,0]]);
  if(t)return;

  // Flared, overlapping breast lames with a central point and a turned lip.
  const scales=a.armour==="scale"||leather;
  const layers=scales?5:4,skew=Math.sin(a.tuskSize)*2;
  for(let i=0;i<layers;i++){
    const y=550+i*216/layers,r=114+(y-550)*.29,d=96+(y-550)*.22;
    const salvaged=i===layers-1||i===1;
    g.rings(torso,salvaged?iron:leather?hide:iron,salvaged?"iron":material,12,
      [[y,(r-6)*w,d-7,-6],[y+5,r*w,d,-6],[y+70,(r+4)*w,d-7,-3]],(p,c,u,j)=>{
        const tooth=(scales?17:10)*Math.cos(5*u+i+skew)+7*Math.sin(3*u+i*4);
        p.y+=Math.sin(u+i*3)*16-(j===2?0:tooth+22*Math.max(0,Math.cos(u))**8);
        if(j===1)c.lerp(new T.Color(edge),.41);
        c.multiplyScalar(j===2?.46:j===1?1.25:.35);
      });
  }
  // Raised gorget and a worn, folded rim around the throat.
  g.rings("chest",a.furCollar?strap:iron,a.furCollar?"hide":"iron",12,[[746,136*w,112,h*.21],[796,103*w,95,h*.36],
    [837,97*w,86,h*.46],[840,91*w,80,h*.46],[803,61,58,h*.46]],(p,c,u,j)=>{
      p.y-=Math.max(0,Math.cos(u))**4*(a.furCollar?58:32)+9*Math.sin(3*u+skew);
      c.multiplyScalar([.46,.88,1.85,.55,.24][j]);
    });
  for(const s of sides){
    for(let i=0;i<4;i++){
      const u=s*(.18+i*.57);
      const x=122*w*Math.sin(u),z=96*Math.cos(u);
      g.rings("pelvis",i%2?hide:a.armour==="mixed"?iron:strap,i%2||a.armour!=="mixed"?"hide":"iron",4,
        [[330+i*13,0,0,z*1.19,x*1.19],[363+i*10,26,6,z*1.16,x*1.16],[498,29,7,z,x],[505,0,0,z,x]],
        (p,c,angle,j)=>{const offset=p.x-x*(j===1?1.16:1);if(j===1||j===2){p.x+=offset*(Math.cos(u)-1);p.z-=offset*Math.sin(u);}});
      g.oval("pelvis",edge,"iron",[x,490,z+6],[5,5,4],4,1);
    }
    g.rod("pelvis",edge,"iron",[s*23,495,99],[s*23,525,94],4);
    g.rod("pelvis",edge,"iron",[-23,510+s*15,97-s*2],[23,510+s*15,97-s*2],4);
    for(let i=0;i<3;i++)g.oval(torso,edge,"iron",[s*(37+i*8)*w,562+i*57,87+i*13],[6,6,5],4,1);
  }
  g.rod(torso,strap,"hide",[-77*w,540,62],[0,665,122],15,17,7);
  g.rod(torso,strap,"hide",[0,665,122],[112*w,793,h*.43+75],17,16,7);
  if(a.furCollar)for(let i=0;i<23;i++){
    const u=i*2.4,x=Math.sin(u)*121*w,z=h*.39+Math.cos(u)*76;
    g.rings("chest",i%3?0x55483c:0x726452,"fur",4,[
      [765+28*Math.sin(i*7),0,0,z*1.4,x*1.19+11*Math.cos(i)],
      [796,22,25,z*1.22,x*1.13],[824,0,0,z,x]]);
  }
}

function limbs(g:Surface,a:OrcAppearance,t:Tier,grip:number[]){
  const {width:w,h,shoulder,wrist:y,reach:z}=frame(a),iron=a.armourTint;
  const n=[8,5,4][t];
  for(const s of sides){
    const l=s===1?"L":"R",x=s*(shoulder+53),b=s*shoulder;
    const hand=`hand${l}` as const,foot=`foot${l}` as const;
    const arm:Weight<BoneName>=v=>v>720?[`upperArm${l}`,`shoulder${l}`,clamp((v-720)/120)]:
      v>520?[`forearm${l}`,`upperArm${l}`,clamp((v-535)/90)]:[hand,`forearm${l}`,clamp((v-y+32)/64)];
    const leg:Weight<BoneName>=v=>v>407?[`thigh${l}`,"pelvis",clamp((v-407)/104)]:
      v>160?[`shin${l}`,`thigh${l}`,clamp((v-214)/76)]:[foot,`shin${l}`,clamp((v-36)/64)];
    g.rings(leg,strap,"hide",n,t===2?
      [[14,0,0,0,s*93],[42,45,54,14,s*93],[251,47,54,34,s*115],[422,67,67,0,s*67],[474,0,0,0,s*60]]:
      [[28,0,0,0,s*93],[70,34,39,0,s*93],[165,46,49,1,s*112],[225,40,43,24,s*114],
       [258,46,51,34,s*115],[312,53,61,21,s*94],[394,65,74,0,s*74],[453,66,71,0,s*62],[496,0,0,0,s*62]]);
    g.rings(foot,a.boots==="iron"?iron:strap,a.boots==="iron"?"iron":"hide",n,t===2?
      [[0,0,0,45,s*93],[31,53,95,45,s*93],[97,0,0,0,s*93]]:
      [[0,0,0,42,s*93],[1,49,93,42,s*93],[22,51,94,42,s*93],[53,45,83,37,s*93],[84,38,46,0,s*93],[93,0,0,0,s*93]]);
    g.rings(arm,a.skinTone,"skin",n,t===2?
      [[y-84,0,0,z,x],[y,34,41,z,x],[571,46,47,26,x],[755,67,69,h*.3,b],[811,0,0,h*.24,b]]:
      [[y-45,0,0,z,x],[y,26,30,z,x],[y+43,32*w,35,z*.82,x+s*5],[522,43*w,47,53,x+s*9],
       [578,34*w,37,25,x],[647,48*w,52,33,b+s*39],[703,45*w,48,30,b+s*19],
       [756,60*w,62,h*.43,b],[805,39,41,h*.45,b-s*9],[820,0,0,h*.45,b-s*15]],
      (p,c,u,j)=>{c.multiplyScalar(.89+.11*Math.cos(3*u+j));});
    if(t===2)continue;
    g.oval(hand,a.skinTone,"skin",[x,y-32,z+14],[30,38,49],n,t?2:3);
    if(a.pauldron!=="none"||(!t&&s===1)){
      const layers=!t&&a.pauldron==="jagged"?3:!t&&s===1?2:1;
      for(let i=0;i<layers;i++){
        const v=721-i*35+s*8,r=85-i*7;
        g.rings(`upperArm${l}`,iron,"iron",n,[[v,r-8,r-6,h*.43,b+s*(14+i*14)],
          [v+4,r,r,h*.43,b+s*(14+i*14)],[v+68,r*.84,r*.85,h*.43,b+s*i*14],[v+109,0,0,h*.43,b+s*(i*14-22)]],
          (p,c,u,j)=>{if(j<2){p.y+=s*Math.sin(u)*-18+19*Math.cos(u*4+i)+9*Math.sin(u*3+s);c.multiplyScalar(j?1.88:.35);}});
      }
    }
    if(t)continue;
    if(a.pauldron==="spiked")for(let i=0;i<3;i++)
      g.rod(`upperArm${l}`,edge,"iron",[b+s*(21+26*i),801-i*22,h*.43+28],[b+s*(44+43*i),868-i*38,h*.43+46],16,1,6);
    g.rings(`shin${l}`,a.greaves?iron:hide,a.greaves?"iron":a.boots==="wrapped"?"wrap":"hide",8,
      [[65,0,0,0,s*93],[71,42,44,0,s*93],[173,51,54,6,s*112],[221,49,48,23,s*114],[236,0,0,24,s*114]],
      (p,c,u,j)=>{if(j===3)p.y+=22*Math.cos(u);});
    g.rings(`forearm${l}`,a.bracers?iron:0x897458,a.bracers?"iron":"wrap",8,
      [[y,0,0,z,x],[y+8,33,36,z-3,x],[y+44,38*w,40,z*.82,x+s*5],[524,48*w,51,53,x+s*9],[533,0,0,51,x]]);
    if(a.pauldron!=="none"||s===1)for(const offset of [-25,24])
      g.oval(`upperArm${l}`,edge,"iron",[b+s*14+offset,750+s*8,h*.43+78],[6,6,6],4,1);
    const fingers=g.positions.length;
    for(let i=0;i<4;i++){
      const f=z-23+i*25,k=y-105+Math.abs(i-1)*9;
      const spread=(i-1.5)*5;
      g.rings(hand,a.skinTone,"skin",5,[[k-5,0,0,f+spread,x+s*9],[k,9,9,f+spread,x+s*13],
        [k+25,12,11,f+spread*.67,x+s*25],[y-40,13,11,f,x+s*15],[y-23,0,0,f,x]]);
      g.rings(hand,0xb09e77,"bone",4,[[k-17,0,0,f+spread,x-s*14],
        [k-6,8,7,f+spread,x+s*10],[k+10,0,0,f+spread,x+s*20]]);
    }
    // Curl the distal fingers inward without moving the weapon or adding joints.
    if(l==="R")for(let i=fingers;i<g.positions.length;i+=3){
      const curl=clamp((y-37-g.positions[i+1]/g.scale)/50)**2*g.scale;
      grip[i]=14*curl;
      grip[i+1]=11*curl;
    }
    g.rod(hand,a.skinTone,"skin",[x-s*13,y-17,z+32],[x-s*30,y-65,z+34],17,9);
  }
}

// Sliding upper lid. Collapse the exposed rows onto the lower lid while
// keeping the brow fixed. The eye tile supplies a dark pupil and catchlight.
function eye(g:Surface,a:OrcAppearance,s:number,h:number){
  const start=g.positions.length/3,slot=tile("eye");
  const rows=[-13,-3.5,0,4,5,12,19];
  for(const [j,v] of rows.entries())for(let i=0;i<=8;i++){
    const u=i/4-1,arch=1-u*u,exposed=j>=1&&j<=3;
    const x=26+u*(exposed||j===4?11:20),y=920+u*4+v*(j>=1&&j<=4?arch:1);
    const z=h+64*Math.sqrt(1-(x/65)**2)+[4,5,6,5,8,10,2][j]+arch*2-7*u**4;
    const color=new T.Color(exposed?Math.abs(u)>.6?0x705d46:a.eyeColor:a.skinTone);
    color.multiplyScalar([.39,.62,1,.65,.09,.28,.58][j]);
    g.positions.push(s*x*g.scale,y*g.scale,z*g.scale);
    g.colors.push(...color.toArray());g.joints.push(g.names.indexOf("head"),0,0,0);g.weights.push(1,0,0,0);
    g.uv.push((slot%4+.5+.31*u*s)/4,(3-Math.floor(slot/4)+.5+(exposed?v*.035:j===0?-.4:.4))/4);
    g.blink.push(0,j>=2&&j<=4?-(v+3.5)*arch*g.scale:0,0);
    if(i&&j){
      const k=start+j*9+i,q=[k-10,k-9,k,k-10,k,k-1];
      g.indices.push(...(s===1?q:q.reverse()));
    }
  }
}

function head(g:Surface,a:OrcAppearance,t:Tier){
  const {h}=frame(a),skin=a.skinTone,iron=a.armourTint;
  const first=g.positions.length;
  const n=[20,8,5][t];
  const gaunt=a.kind==="snaga"||a.kind==="tracker";
  const skew=Math.sin(a.tuskSize)*3;
  // Share the fold vertices with the skull so no seams show in profile.
  const folds:Ring[]=!t&&a.helmet==="none"?
    [[951,67,74,h-4],[958,66,69,h-4],[974,60,64,h-6]]:[];
  g.rings("head",skin,"skin",n,t===2?
    [[844,0,0,h],[873,53,68,h+14],[943,68,71,h],[1000,0,0,h]]:
    [[850,0,0,h],[870,51,58,h+20],[889,59,68,h+12],[906,65,69,h+2],[922,64,64,h],
     [937,68,72,h-2],...folds.slice(0,2),[963,65,70,h-5],...folds.slice(2),[987,49,56,h-8],[999,0,0,h-8]],
    (p,c,u,j)=>{
      const front=Math.max(0,Math.cos(u));
      if(j===4){p.z-=front*6;c.multiplyScalar(1-front*.67);}
      if(j===3)p.z+=4*Math.sin(u*3)**2;
      if(j>=5){
        const ridge=Math.sin(7*u+j*.48+skew)+.55*Math.sin(4*u);
        p.y+=ridge*2;p.z+=ridge*3;
        const crown=(j-5)/(3+folds.length);
        p.x+=skew*3*crown;
        if(folds.length&&j>=6&&j<=9){
          p.y+=3*Math.sin(3*u+skew)+1.5*Math.sin(6*u+j);
          c.multiplyScalar(1+front*(j%2?-.42:.14));
        }
        if(gaunt)p.z-=front*crown*15;
        c.multiplyScalar(.85+.26*ridge);
        if(a.warPaint&&front>.55+.14*Math.sin(5*u+j))c.set(0xe2ddd0);
      }
      if(j===5)p.y+=Math.abs(p.x)*.17-5;
      if(j===2)p.z+=Math.sin(3*u)**2*6;
      c.multiplyScalar(.9+.09*Math.sin(u*5+j));
    });
  if(t===2)return;
  g.oval("neck",skin,"skin",[0,843,h*.67],[57,66,61],t?6:12,t?2:3);
  g.oval("jaw",skin,"skin",[0,861,h+39],[53,25,56],t?4:12,t?2:3);
  g.oval("head",black,"solid",[0,878,h+80],[42,8,12],t?5:10,2);
  const nose=a.nose==="broad"?27:a.nose==="flat"?24:19;
  g.rings("head",skin,"skin",t?5:10,[[a.nose==="hooked"?884:890,0,0,h+96],[896,nose,16,h+85],
    [904,nose,20,h+(a.nose==="flat"?81:90)],[927,13,15,h+69],[943,0,0,h+58]]);
  for(const s of sides){
    const tip=a.ears==="ragged"?943:961;
    g.rings("head",skin,"skin",t?4:8,[[885,0,0,h+15,s*54],[901,15,16,h+14,s*68],
      [924,22,13,h+13,s*81],[tip,0,0,h+3,s*((gaunt?123:105)+skew*s*3)]],
      (p,c,u,j)=>{
        if(j===2&&a.ears==="ragged")p.y+=10*Math.sin(3*u);
        if(Math.cos(u)>.9){p.z-=9;c.multiplyScalar(.24);}
      });
    g.oval("head",skin,"skin",[s*29,937,h+59],[36,12+3*a.brow,26],t?5:10,t?2:4,
      (p,c,u,j)=>{
        const x=s*p.x;
        p.y+=s*skew*.6+(.21+.43*(a.brow-.8))*(x-29)+2*Math.cos(x*.3+s);p.z+=6-.011*x*x+2*Math.sin(u*3+j);
        if(a.warPaint&&p.y>939)c.set(0xd9d6c7);
        c.multiplyScalar([.1,.24,.78,1.04,.91,.67][j]);
      });
    if(t){
      g.rings("jaw",ivory,"bone",4,[[862,0,0,h+84,s*27],[873,8,8,h+95,s*28],[886+a.tuskSize,0,0,h+95,s*33]]);
      continue;
    }
    eye(g,a,s,h);
    g.oval("head",black,"solid",[s*nose*.58,897,h+99],[8,4,4],6,2,p=>{p.y+=.33*(s*p.x-nose*.58);p.z-=.38*(s*p.x-nose*.58);});
    g.oval("head",skin,"skin",[s*41,900,h+51],[24,16,20],9,3,
      (p,c)=>{
        p.y+=.4*(s*p.x-42);p.z-=.76*(s*p.x-42);
        if(a.warPaint&&Math.abs(p.x)<41)c.set(0xd5d1c4);
        if(p.y<895)c.multiplyScalar(.71);
      });
    // The root is buried in the lower lip. Taper back towards the cheek.
    const fang=882+a.tuskSize*(gaunt?.91:1.38)+s*skew;
    g.rings("jaw",ivory,"bone",6,[[861,0,0,h+84,s*27],[870,8,7,h+92,s*28],
      [883,6,5,h+98,s*31],[fang,0,0,h+95,s*(32+skew)]],(_,c,u,j)=>c.multiplyScalar(.38+j*.25));
    for(let i=0;i<3;i++){
      const x=s*(4+i*7);
      g.rings("head",i===1?0x998563:ivory,"bone",4,[[875+(i+s)%3,0,0,h+93,x+s],
        [882,3.7,4,h+91,x],[886,0,0,h+88,x]]);
    }
  }
  if(!t){
    for(const upper of [true,false])g.oval(upper?"head":"jaw",0x685551,"skin",
      [0,upper?885:871,h+(upper?85:89)],[42,6,9],14,2,(p,c,u)=>{
        p.y-=Math.abs(p.x)*.12+1.5*Math.sin(5*u);p.z-=p.x*p.x*.009;
        c.multiplyScalar(.68+.37*Math.cos(7*u));
      });
    if(a.scar!=="cheek"){
      g.rod("head",0xc2b5a0,"skin",[-12,931,h+87],[-27,950,h+76],2.6,2);
      g.rod("head",0x635149,"skin",[-27,950,h+76],[-39,974,h+44],2,1);
    }
    if(a.scar!=="brow")g.rod("head",0xb6a08a,"skin",[32,906,h+74],[52,887,h+48],2,1);
  }
  if(a.hairStyle!=="bald"){
    const knot=a.hairStyle==="topknot",dreads=a.hairStyle==="dreadlocks";
    g.oval("head",a.hairColor,"hair",[0,944,h-37],[72,60,52],t?6:10,t?2:3);
    if(knot){
      g.rings("head",a.hairColor,"hair",7,[[966,0,0,h-38],[998,20,24,h-33],
        [1026,29,33,h-46],[1038,0,0,h-63]]);
      if(!t)g.oval("head",hide,"hide",[0,1001,h-33],[25,8,30],7,2);
    }
    if(!t&&!knot)for(const s of sides)for(let i=0;i<4;i++){
      const x=s*(65+5*i),z=h+26-i*9;
      g.rings("head",a.hairColor,"hair",4,[[754+42*Math.sin(i*4+s),0,0,z+64,x*1.32],
        [847+8*i,dreads?7:3,5,z+23,x*1.2],[920,dreads?8:4,6,z+6,x],
        [977-i*5,0,0,z-6,s*51]],(_,c,u,j)=>c.multiplyScalar(.62+.4*Math.sin(u+j+i)));
    }
    if(!t)for(let i=0;i<(knot?7:17);i++){
      const u=knot?(i-3)*.4:(i-8)*.23,x=(knot?53:70)*Math.sin(u),z=h-85*Math.cos(u)+23;
      g.rings("head",a.hairColor,"hair",4,[[769+71*Math.sin(i*6.7),0,0,z+39,x*1.39],
        [856,dreads?12:5,8,z+11,x*(1.15+.1*Math.sin(i*7))],[935,10,11,z,x],[knot?1026:987,0,0,h-25,x*.62]]);
    }
  }
  if(a.helmet!=="none"){
    g.rings("head",iron,"iron",n,[[939,72,79,h-5],[943,77,85,h-5],[958,75,79,h-6],
      [995,54,62,h-9],[1021,0,0,h-12]],(p,c,u,j)=>{if(j<2)p.y-=24*(1-Math.cos(u));if(j===1)c.multiplyScalar(1.42);});
    if(a.helmet==="horned")for(const s of sides)
      g.rings("head",0x988467,"bone",t?4:7,[[933,0,0,h,s*62],[963,27,31,h,s*80],
        ...(!t?[[982,24,28,h-6,s*99] as Ring]:[]),
        [1000,20,24,h-12,s*110],[1042,12,14,h-4,s*(104+6*s)],[1076+s*6,0,0,h+17,s*69]],
        (p,c,u,j)=>{p.y+=4*Math.sin(3*u+j);p.x+=3*Math.sin(4*u-j);c.multiplyScalar(.44+.16*j+.13*Math.sin(3*u));});
    if(a.helmet==="nasal"||a.helmet==="closed")g.rod("head",iron,"iron",[0,946,h+80],[0,893,h+106],13,9,6);
    if(a.helmet==="closed")g.rings("head",iron,"iron",n,[[837,0,0,h+82],[855,53,52,h+49],
      [908,65,63,h+48],[913,64,60,h+48]],(p,c,u,j)=>{if(j===1)p.y+=7*Math.sin(7*u);if(j>=2)p.y-=54*Math.max(0,Math.cos(u))**4;});
  }
  // A wider mandible for Uruks and a narrow, forward muzzle for trackers.
  for(let i=first;i<g.positions.length;i+=3){
    const low=clamp((931-g.positions[i+1]/g.scale)/70);
    const broad=a.kind==="uruk";
    // Crooked noses and offset jaws break the symmetry of the snarl.
    const y=g.positions[i+1]/g.scale;
    const front=clamp((g.positions[i+2]/g.scale-h-52)/32);
    g.positions[i]+=g.scale*skew*front*(low*2-1.7*Math.max(0,1-Math.abs(y-900)/20));
    g.positions[i]*=broad?1+.22*low:a.kind==="mordor-orc"?.96:1.04-.26*low;
    g.positions[i+2]+=low*g.scale*(broad?3:11);
  }
}

// The equipment shares the body draw and is weighted rigidly to its socket.
function equipment(g:Surface,a:OrcAppearance,t:Tier){
  const {shoulder,wrist,reach}=frame(a);
  const x=-shoulder-53,y=wrist-42,z=reach+18,n=t?4:7;
  const b="handR",weapon=a.weapon,spear=weapon==="spear";
  const long=spear?740:weapon==="axe"||weapon==="hammer"?284:80;
  if(t===2){
    const length=spear?862:weapon==="whip"?150:weapon==="hammer"||weapon==="axe"?293:406;
    g.rod(b,a.armourTint,"iron",[x,y-(spear?306:72),z],[x,y+length,z+length*.43],13,spear?8:21,4);
    if(a.shield!=="none")g.oval("forearmL",a.armourTint,"iron",[-x+47,y+91,z-22],[29,173,147],6,2);
    return;
  }
  const first=g.positions.length;
  const tip:Point=[x,y+long,z+long*.36];
  g.rod(b,hide,"hide",[x,y-(spear?306:82),z-(spear?110:30)],tip,12,9,n);
  if(weapon==="axe"||weapon==="hammer"){
    const axe=weapon==="axe";
    g.rings(b,a.armourTint,"iron",n,[[-66,0,0],[-61,24,29],[25,33,40],[74,axe?5:32,axe?84:42],[79,0,0]],
      p=>p.applyAxisAngle(new T.Vector3(1,0,0),Math.PI/2).add(new T.Vector3(...tip)));
  }else if(weapon==="whip"){
    let prev=tip;
    for(let i=1;i<=8;i++){
      const u=i*.76,next:Point=[x,y+80+98*Math.sin(u),z+130-101*Math.cos(u)];
      g.rod(b,strap,"hide",prev,next,7,5,4);prev=next;
    }
  }else{
    const curved=weapon==="scimitar",hook=weapon==="hook";
    if(!spear)g.rod(b,a.armourTint,"iron",[x,y+83,z-31],[x,y+62,z+95],11,8,n);
    const blade:Ring[]=spear?[[0,0,0],[32,10,31],[162,0,0]]:
      hook?[[0,0,0],[16,9,18],[174,10,23,44],[226,8,31,93],[203,6,18,156],[136,0,0,178]]:
      [[0,0,0],[12,9,22],[178,9,25,curved?31:0],[299,7,32,curved?97:0],[386,0,0,curved?184:13]];
    g.rings(b,edge,"iron",t?4:8,blade,(p,c,u,j)=>{
      p.x+=x;p.z+=tip[2]+p.y*.36;p.y+=tip[1];
      if(weapon==="sword"&&j===3&&Math.cos(u)>.5)p.y-=36;
      c.multiplyScalar(Math.abs(Math.cos(u))>.8?1.3:.64);
    });
  }
  // Cant the blade clear of the wrist and elbow, rotating about the grip.
  const angle=spear?.15:.61,cos=Math.cos(angle),sin=Math.sin(angle);
  for(let i=first;i<g.positions.length;i+=3){
    const dy=g.positions[i+1]-y*g.scale;
    g.positions[i]-=sin*dy;
    g.positions[i+1]+=(cos-1)*dy;
  }
  if(a.shield==="none")return;
  const round=a.shield==="round",r=round?154:118;
  const center=new T.Vector3(-x+51,y+91,z-22);
  g.rings("forearmL",a.armourTint,"iron",round?t?8:16:8,
    [[-22,0,0],[-14,r,r],[-4,r+4,r+4],[2,r,r],[27,0,0]],(p,c,u,j)=>{
      if(!round){p.x=T.MathUtils.clamp(p.x*1.5,-r,r);p.z=T.MathUtils.clamp(p.z*1.9,-169,169);}
      if(j===2)c.multiplyScalar(1.65);
      p.applyAxisAngle(new T.Vector3(0,0,1),-Math.PI/2).add(center);
    });
  if(!t)g.oval("forearmL",edge,"iron",[center.x+22,center.y,center.z],[25,43,43],9,3);
}

export interface OrcVisual {
  root:T.Group; bones:Bones; skeleton:T.Skeleton; nameplate:T.Sprite;
  lod0:T.SkinnedMesh; lod1:T.SkinnedMesh; lod2:T.SkinnedMesh;
  setLod(t:Tier):void;
  setBlink(amount:number):void;
  setGrip(amount:number):void;
  setJawOpen(amount:number):void;
  setNameplateVisible(visible:boolean,opacity?:number):void;
  updateNameplate(distanceMetres:number):void;
  dispose():void;
}

export function createOrcRig(profile:OrcProfile):OrcVisual{
  const a=profile.appearance,{bones,skeleton}=skeletonFor(a);
  const root=new T.Group(),material=acquireMaterial();
  root.name=profile.id;root.add(bones.root);
  function mesh(t:Tier){
    const g=new ResidentSurface(a.height/1000,skeleton.bones.map(b=>b.name as BoneName),tile);
    const grip:number[]=[];
    trunk(g,a,t);limbs(g,a,t,grip);head(g,a,t);
    equipment(g,a,t);
    const geometry=g.build(!t);
    if(!t){
      const delta=new Float32Array(g.positions.length);
      grip.forEach((v,i)=>delta[i]=v);
      geometry.morphAttributes.position!.push(new T.BufferAttribute(delta,3));
    }
    const m=new T.SkinnedMesh(geometry,material);
    root.add(m);m.name=profile.id+"-lod"+t;m.bind(skeleton);
    m.boundingSphere=new T.Sphere(new T.Vector3(0,a.height*.5,0),a.height*(a.weapon==="spear"?1.6:1.1));
    return m;
  }
  const lod0=mesh(0),lod1=mesh(1),lod2=mesh(2),nameplate=label(profile.name);
  bones.head.add(nameplate);nameplate.position.y=.29*a.height;
  nameplate.raycast=()=>{};
  let disposed=false;
  function setLod(t:Tier){
    lod0.visible=t===0;lod1.visible=t===1;lod2.visible=t===2;
    if(t)nameplate.visible=false;
  }
  setLod(0);
  return {root,bones,skeleton,lod0,lod1,lod2,nameplate,setLod,
    setBlink(amount){lod0.morphTargetInfluences![0]=clamp(amount);},
    setGrip(amount){lod0.morphTargetInfluences![1]=clamp(amount);},
    setJawOpen(amount){bones.jaw.rotation.x=.34*clamp(amount);},
    setNameplateVisible(visible,opacity=1){
      nameplate.material.opacity=clamp(opacity);
      nameplate.visible=visible&&lod0.visible&&opacity>0;
    },
    updateNameplate(distance){this.setNameplateVisible(distance<7,T.MathUtils.smoothstep(7-distance,0,1.5));},
    dispose(){
      if(disposed)return;
      disposed=true;root.removeFromParent();
      for(const m of [lod0,lod1,lod2])m.geometry.dispose();
      skeleton.dispose();nameplate.material.map?.dispose();nameplate.material.dispose();
      releaseMaterial();root.clear();
    }
  };
}

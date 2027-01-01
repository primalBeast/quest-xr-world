import { residentFade } from "./shireModelLod.ts";
import * as T from "three";
import { GANDALF_HEIGHT, GANDALF_ID } from "../shared/shireGandalf.ts";
import { ResidentSurface, label, type Point, type Ring, type Weight } from "./residentSurface.ts";
import { acquireMaterial, releaseMaterial, portraitUV, tile, type Finish } from "./shireGandalfMaterials.ts";

type Tier=0|1|2;
type Joint="hat"|"beard"|"hair"|"cloak"|"root"|"pelvis"|"spine"|"chest"|"neck"|"head"|"jaw"|"mouth"|"pipe"|"bowl"|"staff"|
  `${"eye"|"brow"|"shoulder"|"upperArm"|"forearm"|"hand"|"thigh"|"shin"|"foot"}${"L"|"R"}`;
type Skin=Weight<Joint>;
const sides=[-1,1] as const;
const {sin,cos,PI,abs,exp}=Math;
const clamp=(x:number)=>T.MathUtils.clamp(x,0,1);
const skin=0xd19c81,hair=0xbdbbb5,silver=0xe7e5de,robe=0x908f89,coat=0x93928d,
  cloak=0x81817e,scarf=0xaaa9a5,felt=0x8d8e8c,leather=0x654535,wood=0x62422f,steel=0xb7aea0;

// Bind positions in mm, facing +Z. The right arm bends forward to plant the staff.
function skeletonFor(){
  const bones={} as Record<Joint,T.Bone>,list:T.Bone[]=[];
  function joint(name:Joint,parent:Joint|null,x:number,y:number,z=0){
    const b=bones[name]=new T.Bone();
    b.name=name;b.position.set(x,y,z).multiplyScalar(.001);
    if(parent){
      bones[parent].worldToLocal(b.position);
      bones[parent].add(b);
    }
    list.push(b);
  }
  joint("root",null,0,0);
  joint("pelvis","root",0,965);
  joint("spine","pelvis",0,1130);
  joint("chest","spine",0,1380,26);
  joint("neck","chest",0,1580,57);
  joint("head","neck",0,1670,78);
  joint("hat","head",0,1810,70);
  joint("hair","head",0,1790,72);
  joint("cloak","chest",0,1500,-130);
  joint("jaw","head",0,1712,91);
  joint("beard","jaw",0,1650,157);
  joint("mouth","jaw",0,1676,174);
  joint("pipe","mouth",15,1676,174);
  joint("bowl","pipe",157,1518,443);
  for(const s of sides){
    const l=s>0?"L":"R";
    joint(`eye${l}`,"head",s*32,1754,145);
    joint(`brow${l}`,"head",s*32,1774,161);
    joint(`shoulder${l}`,"chest",s*92,1550,38);
    joint(`upperArm${l}`,`shoulder${l}`,s*196,1518,38);
    joint(`forearm${l}`,`upperArm${l}`,s*291,1230,48);
    joint(`hand${l}`,`forearm${l}`,s>0?282:-388,s>0?982:1290,s>0?159:321);
    joint(`thigh${l}`,"pelvis",s*95,953);
    joint(`shin${l}`,`thigh${l}`,s*104,508,22);
    joint(`foot${l}`,`shin${l}`,s*109,93);
  }
  joint("staff","handR",-403,1305,365);
  bones.root.updateMatrixWorld(true);
  return {bones,skeleton:new T.Skeleton(list)};
}

// Open cloth and hair surfaces need independent edges and continuous UVs.
class Surface extends ResidentSurface<Joint,Finish>{
  // Mirror a tile around closed cloth rings, keeping the seam continuous.
  cloth(bone:Skin,color:number,finish:"linen"|"wool",n:number,rows:Ring[],
    sculpt:Parameters<Surface["rings"]>[5]){
    const first=this.uv.length;
    this.rings(bone,color,finish,n,rows,sculpt);
    if(n<10)return;
    for(let k=first;k<this.uv.length;k+=2){
      const i=(k-first)/2;
      this.uv[k]=(tile(finish)+.07+.86*mirror(i%n*(n===14?3:2)/n))/4;
      this.uv[k+1]=(3.07+.86*(Math.floor(i/n)%2))/4;
    }
  }

  sheet(bone:Skin,color:number,finish:Finish,columns:number,rows:number,
    sample:(u:number,v:number)=>{p:Point;shade?:number;blink?:number;uv?:[number,number]}){
    const t=tile(finish),base=new T.Color(color);
    for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
      const u=i/columns,v=j/rows;
      const {p:[x,y,z],shade=1,blink=0,uv=[u,v]}=sample(u,v);
      const [a,b,f]=typeof bone==="string"?[bone,bone,0]:bone(y,x);
      const k=this.positions.length/3;
      this.positions.push(x*this.scale,y*this.scale,z*this.scale);
      this.colors.push(base.r*shade,base.g*shade,base.b*shade);
      this.joints.push(this.names.indexOf(a),this.names.indexOf(b),0,0);
      this.weights.push(1-f,f,0,0);
      this.blink.push(0,blink*this.scale,0);
      this.uv.push((t%4+.07+.86*uv[0])/4,(3-Math.floor(t/4)+.07+.86*uv[1])/4);
      if(i&&j)this.indices.push(k-columns-2,k-columns-1,k,k-columns-2,k,k-1);
    }
  }
}

function face(g:Surface,t:Tier){
  const h="head";
  if(t===2){
    g.oval(h,skin,"skin",[0,1752,85],[90,128,90],6,2);
    return;
  }
  const profile:Ring[]=[
    [1629,0,0,110],[1644,50,61,103],[1678,66,77,92],[1710,75,80,85],
    [1734,83,84,81],[1755,82,82,81],[1775,82,89,80],[1815,80,87,76],
    [1853,63,65,74],[1880,0,0,74]
  ];
  if(!t){
    profile.push([1694,70,79,89],[1722,80,82,83],[1743,83,83,81],
      [1749,82,82,81],[1762,82,84,81],[1769,82,87,80]);
    profile.sort((a,b)=>a[0]-b[0]);
  }
  const start=g.positions.length;
  g.rings(h,skin,"skin",t?8:24,profile,(p,c,a,row)=>{
    // Spend most of the ring on the visible face. Hair covers the rear.
    if(!t){
      const angle=a>PI?a-2*PI:a;
      const split=2*PI/3;
      const b=abs(angle)<=split?angle*.54:Math.sign(angle)*T.MathUtils.mapLinear(abs(angle),split,PI,split*.54,PI);
      p.x=profile[row][1]*sin(b);
      p.z=profile[row][3]!+profile[row][2]*cos(b);
      a=b;
    }
    if(cos(a)<=0)return;
    const x=abs(p.x),y=p.y;
    const mound=(cx:number,cy:number,w:number,d:number)=>exp(-(((x-cx)/w)**2+((y-cy)/d)**2));
    const socket=mound(32,1755,20,13),cheek=mound(45,1731,23,20);
    p.z+=11*cheek-13*socket+8*mound(25,1774,27,12)-6*mound(53,1695,15,26);
    c.lerp(new T.Color(0xc67961),cheek*.58).multiplyScalar(1-.44*socket-.19*clamp((y-1770)/44));
  });
  g.rings(h,0xd09278,"skin",t?5:12,[
    [1698,0,0,184],[1703,12,14,187],...(!t?[[1707,17,18,187] as Ring]:[]),[1714,18,20,185],[1726,16,18,178],
    [1755,13,14,163],[1776,0,0,165]
  ]);
  for(const s of sides){
    const l=s>0?"L":"R";
    if(t){
      g.oval(`eye${l}`,0x3a3331,"solid",[s*32,1754,157],[15,5,5],5,1);
      continue;
    }

    g.oval(h,skin,"skin",[s*80,1720,72],[14,34,19],5,1);
    g.oval(h,0xa66552,"skin",[s*90,1723,76],[6,22,11],4,1);
    g.oval(h,skin,"skin",[s*13,1709,180],[10,9,13],6,2);
    g.oval(h,0x502f27,"solid",[s*12,1704,190],[5,3,4],5,1);
    // A rounded sclera beneath stationary lid margins. Give the iris and
    // catchlight their own relief so even untextured previews retain depth.
    const globe=(x:number,y:number)=>145+Math.sqrt(Math.max(0,17**2-x*x-y*y));
    g.sheet(`eye${l}`,0xe6d6bd,"solid",6,2,(u,v)=>{
      const x=30*u-15,y=(v-.5)*15;
      return {p:[32*s+x,1754+y,globe(x,y)],shade:.82-.45*v};
    });
    g.sheet(`eye${l}`,0xffffff,"eye",10,1,(u,v)=>{
      const radius=6.05*v,x=radius*cos(2*PI*u),y=radius*sin(2*PI*u);
      return {p:[32*s+x,1754+y,globe(x,y)+.32],
        uv:[.5+x/27,.5+y/27],shade:1.21-.49*v};
    });
    g.oval(`eye${l}`,0x242a29,"solid",[32*s,1754,162.2],[2.5,2.5,.45],5,1);
    g.oval(`eye${l}`,0xffffff,"solid",[32*s-1.7,1755.4,163.1],[1,1,.58],4,1);
    for(const upper of [false,true]){
      g.sheet(h,skin,"skin",8,4,(u,v)=>{
        const q=2*u-1,arch=1-q*q,edge=(upper?3.8:-3.35)*arch;
        const x=(15+7*v)*q,y=-1.6*s*q+edge+(upper?14:-14)*v;
        const rim=163.1-7.8*q*q-1.4*s*q;
        return {p:[32*s+x,1754+y,
          rim+sin(PI*v)*(upper?2.7:3.3)+v*(upper?2:-2)-10*v**4-6*q**6*v-v*8*s*q],
          shade:v===0?.37:v<.5?1:v<.7?.81:.99,blink:upper?-8.6*arch*(1-v):0};
      });
    }
    // The lash fringe closes with the upper lid.
    g.sheet(h,0x513c32,"fibres",8,1,(u,v)=>{
      const q=2*u-1,arch=1-q*q;
      return {p:[32*s+15*q,1754-1.6*s*q+(3.65+v*1.55)*arch,
        163.6-7.8*q*q-1.4*s*q+v*2],blink:-8.6*arch};
    });
    for(let i=0;i<16;i+=2){
      g.sheet(`brow${l}`,i%4?0xc7bdab:0x968979,"fibres",1,3,(u,v)=>({
        p:[s*(6+i*.5+v*(40+9*sin(5*i))+u*3),1764+i*.43+v*10+3*sin(v*5+i*.51)+u*9*(1-v*.58),
          180-26*v*v+3*sin(i)+u*2],shade:.68+v*.45
      }));
    }
  }
  if(!t){
    for(let i=start;i<g.positions.length;i+=3){
      const j=i/3*2;
      if(Math.floor(g.uv[j]*4)!==tile("skin")%4 || Math.floor(g.uv[j+1]*4)!==3-Math.floor(tile("skin")/4))continue;
      const x=g.positions[i]*1000,y=g.positions[i+1]*1000;
      [g.uv[j],g.uv[j+1]]=portraitUV(x,Math.min(y,1828));
    }
    g.oval(h,0x542f2c,"solid",[0,1677,168],[28,4,6],9,2);
    g.oval(h,0xb37564,"skin",[0,1681,169],[26,4,7],9,2);
    g.oval("jaw",0xba796e,"skin",[0,1673,168],[25,5,8],9,2);
  }
}

// Overlap ridged, tapering locks in three depths. Tips lag the moving head.
function locks(g:Surface,t:Tier){
  const count=[25,11,5][t],rows=[6,3,2][t];
  const drape:Skin=y=>["chest","hair",.53+.47*clamp((y-1460)/216)];
  for(let i=0;i<count;i++){
    const a=.92+(2*PI-1.84)*i/(count-1),phase=i*17.73;
    const layer=t?0:i%3;
    g.sheet(drape,layer===2?0xd5d3cb:i%3?hair:0xa19e97,layer?"fibres":"hair",t || layer || cos(a)<0?1:2,rows,(u,v)=>{
      const q=2*u-1;
      const sweep=a+q*((t?3.6:10)/count)*(1-.92*(1-v)**7)+.085*sin(15*v+phase);
      // Sweep the temple locks away from the eyes on both sides.
      const edge=.78+.11*v+.065*sin(9*v+phase);
      const angle=T.MathUtils.clamp(sweep,edge,2*PI-edge);
      const r=99-21*v**5+layer*(8+10*(1-v))+75*(1-v)**2+9*sin(v*13+phase)+6*cos(phase)-q*q*5;
      return {p:[r*sin(angle),1820-(416+67*sin(phase))*(1-v),
        75+(r+12)*cos(angle)-12*(1-v)],shade:(1-.3*q*q)*(.72+.36*sin(PI*v))};
    });
  }
  const beard:Skin=y=>["chest","beard",.38+.62*clamp((y-1430)/225)];
  const n=[32,10,5][t];
  for(let i=0;i<n;i++){
    const a=2*i/(n-1)-1,phase=i*11.4;
    const layer=t?0:i%3;
    g.sheet(beard,layer===0?hair:i%4?silver:0xcccac3,layer?"fibres":"hair",t || layer?1:2,rows,(u,v)=>{
      const q=u*2-1,f=1-v,wave=sin(phase+f*16);
      const width=(t?235:880)/n*(1-.78*f**6);
      const x=a*(65+60*sin(PI*f)-5*f)+q*width+f*(15*wave-23)+6*sin(f*10+phase);
      const y=1661+51*a*a+5*sin(phase)+q*4-f*(385-92*a*a+57*cos(phase)+q*9);
      const z=165-55*a*a+f*67+sin(PI*f)*47+9*wave+layer*(9+22*sin(PI*f))-q*q*5;
      return {p:[x,y,z],shade:(.94-(layer?.06:.29)*q*q)*(.72+.26*sin(PI*f)+.1*wave)};
    });
  }
  // Fine flyaways interrupt the broad silhouette around the cheeks and tips.
  if(!t)for(let i=0;i<18;i++){
    const a=2*i/17-1,phase=i*7.31;
    g.sheet(beard,i%2?silver:hair,"fibres",1,6,(u,v)=>{
      const f=1-v;
      return {p:[a*(64+54*sin(PI*f)-14*f)+f*(17*sin(phase+13*f)+5*cos(phase+34*f)-15)+u*(15-9*f),
        1664+58*a*a-f*(402-90*a*a+42*cos(phase)),
        180-61*a*a+f*68+sin(PI*f)*104+10*sin(phase+12*f)],shade:.76+.22*sin(PI*f)};
    });
  }
  if(t===2)return;
  for(const s of sides)for(let i=0;i<(t?2:8);i+=t?1:2){
    g.sheet("head",i%4?hair:silver,t?"hair":"fibres",1,5,(u,v)=>{
      const f=1-v;
      return {p:[s*(i*1.2-12+u*22*(1-f**4)+(23+i*1.7+5*cos(i))*sin(f*1.84)),1708-i*2.3-f*(27+i*7)+5*sin(6*f+i),
        188+6*sin(PI*f)-11*f+i*.9],shade:.72+.25*sin(PI*f)};
    });
  }
}

function hat(g:Surface,t:Tier){
  // Underside, rolled edge and top share one profile with the crushed crown.
  const brim:Ring[]=[[1815,0,0,70],[1804,113,126,70],[1768,276,255,70],
    [1777,278,257,70],[1819,112,125,70]];
  const crown:Ring[]=[[1836,114,117,68],[1851,103,112,66,3],[1862,108,114,64,2],
    [1888,94,103,58,8],[1897,99,104,55,9],[1933,81,89,43,8],
    [1947,84,83,37,4],[1990,61,68,13,-9],[2039,43,45,-22,-35],
    [2060,29,26,-58,-69],[2054,19,18,-83,-97],[2022,0,0,-119,-122]];
  g.rings("hat",felt,"felt",[16,12,8][t],t===2?[brim[0],brim[3],brim[4],crown[7],crown[11]]:
    t?[brim[0],brim[3],brim[4],crown[5],crown[7],crown[9],crown[11]]:brim.concat(crown.filter((_,i)=>![1,4,6].includes(i))),
    (p,c,a,j)=>{
      const r=Math.hypot(p.x,p.z-70);
      if(r>180){
        p.y+=33*cos(a)+12*sin(3*a+.8)+9*sin(a);
        p.x*=1+.04*sin(3*a);
      }else if(j>4){
        p.y+=sin(2*a+j*.57)*6;
        p.z+=sin(a*4+j*.64)*4;
        c.multiplyScalar(j%2?.79:1);
      }
      if(j<3)c.multiplyScalar(.59);
    });
}

const body:Skin=y=>y>1140?["spine","chest",clamp((y-1140)/265)]:
  ["pelvis","spine",clamp((y-985)/155)];
// Split the leg influence across the centre line so the robe can open in stride.
const skirt:Skin=(y,x)=>{
  if(y>980)return body(y,x);
  const l=x>0?"L":"R",f=clamp(abs(x)/115);
  // Keep the long hem level with the boots when the shins pitch forward.
  if(y<100)return ["footR","footL",clamp(.5+x/340)];
  if(y<510 && f<1){
    const joint=y<300?"shin":"thigh";
    return [`${joint}R`,`${joint}L`,clamp(.5+x/230)];
  }
  if(y<510)return [`thigh${l}`,`shin${l}`,clamp((510-y)/460)];
  return ["pelvis",`thigh${l}`,f*clamp((980-y)/360)];
};

// Mirror at row boundaries to repeat the weave without crossing atlas tiles.
// Each half repeat must span whole columns. A triangle with equal U at
// both ends of an edge stretches one texel column across the whole fold.
const mirror=(x:number)=>1-abs(2*(x%1)-1);
function garments(g:Surface,t:Tier){
  g.rings(y=>["chest","head",clamp((y-1560)/102)],skin,"skin",t?5:10,[
    [1540,69,64,51],[1634,60,64,69],[1700,59,59,73]
  ]);
  const profile:Ring[]=[[54,348,283,0],[166,324,257],[490,260,209],[850,196,159],
    [1040,164,134],[1160,180,144,10],[1400,196,145,30],[1512,229,118,32],[1578,91,77,47]];
  const levels=t===2?[profile[0],profile[4],profile[7],profile[8]]:t?[profile[0],profile[3],profile[4],profile[6],profile[7],profile[8]]:profile;
  g.cloth(skirt,robe,"linen",[14,9,7][t],levels,(p,c,a)=>{
    const fold=sin(5*a+.001*p.y)+.4*cos(6*a-.002*p.y);
    const inset=t===2?1:.95;
    p.x*=inset+.026*fold;p.z*=inset+.029*fold;
    if(p.y<100)p.y+=14*sin(5*a+.5);
    c.multiplyScalar(.78+.17*fold);
  });
  if(t!==2){
    g.sheet(skirt,coat,"wool",t?12:30,levels.length-1,(u,v)=>{
      const [y,w,d,z=0]=levels[Math.round(v*(levels.length-1))];
      const opening=.08+.41*(1-v)**3+.19*v**4;
      const a=opening+u*(2*PI-2*opening);
      const fold=sin(8*a+1.4*v)+.41*sin(12*a-2*v);
      const r=19+fold*(8+9*(1-v)**2);
      return {p:[(w+r)*sin(a),y+12+16*sin(6*a)*(1-v)**5,z+(d+r)*cos(a)],
        shade:.84+.19*fold-.19*(1-v)**7,
        uv:t?[mirror(u*3),v]:[mirror(u*5),mirror(v*4)]};
    });
  }
  // Cloak flares behind the calves. The folded hood dips between the shoulders.
  g.sheet(y=>["cloak","chest",clamp((y-1050)/420)],cloak,"wool",[20,11,6][t],[4,3,2][t],(u,v)=>{
    const a=(u-.5)*(3.3+.86*v**5),f=1-v;
    const fold=sin(8*a+f*2)+.39*cos(13*a-f*3);
    const r=fold*(11+19*f);
    return {p:[(248+222*f*f+r)*sin(a)-49*f*f,1520-f*(1290+47*sin(4*a)+21*fold)-62*v**6*sin(a)**2,
      22-(180+234*f*f+r)*cos(a)-112*f],shade:.75+.18*fold+.2*f**6,
      uv:t?[u,v]:[mirror(u*5),mirror(v*2)]};
  });
  if(t===2)return;
  g.sheet("chest",coat,"wool",t?8:12,t?2:4,(u,v)=>{
    const a=(u-.5)*4.85,r=sin(PI*v)*42+7*sin(8*a)-109*v**4;
    return {p:[(268+r)*sin(a),1504+v*99-(1-v)*218*cos(a*.72)**2-36*sin(a)**2+10*sin(4*a+v),
      30-(240+r)*cos(a)],shade:.63+.33*sin(PI*v)};
  });
  g.rings("chest",scarf,"linen",t?8:10,[
    [1522,133,107,56],[1550,160,113,55],[1588,121,93,52],[1614,78,72,58]
  ],(p,c,a)=>{
    p.y+=10*sin(2*a)-18*cos(a);
    c.multiplyScalar(.75+.12*sin(3*a));
  });
  for(const s of sides){
    const end=s>0?1080:854;
    g.sheet(body,scarf,"linen",t?2:4,t?3:4,(u,v)=>{
      const q=2*u-1;
      return {p:[s*(114+28*sin(v*PI)+54*(1-v)**5)+q*48,end+(1559-end)*v+q*6,
        191+31*sin(v*PI)-62*v**6+8*cos(q*5+v*2)-s*q*17],shade:.81+.16*cos(q*5+v*2),uv:[u,t?v:mirror(v*2)]};
    });
    if(!t)for(let i=-6;i<=6;i++){
      const x=s*168+i*7;
      g.sheet(body,scarf,"linen",1,1,(u,v)=>({
        p:[x+i*2*v+(u-.5)*(6-4*v),end+7-v*(80-12*sin(i*3.9)),191+8*cos(i*5/6)-s*i*17/6+12*v]
      }));
    }
  }
}

function leatherwork(g:Surface,t:Tier){
  if(t===2)return;
  g.rings(body,leather,"braid",t?9:12,[
    [1028,189,159],[1031,202,171],[1072,204,173],[1076,185,158]
  ],(p,_,a)=>{p.y-=11*cos(a+.36);});
  g.rings("pelvis",0x966748,"leather",t?6:7,[
    [678,0,0,123,-211],[688,77,47,123,-211],[763,82,48,119,-206],
    [858,64,36,110,-195],[873,0,0,109,-192]
  ]);
  g.rod(body,leather,"leather",[-155,1049,115],[-210,839,135],15,17);
  if(t)return;
  g.oval("pelvis",leather,"leather",[-203,824,146],[78,48,20],6,1);
  g.oval("pelvis",steel,"metal",[-205,797,165],[7,7,4],4,1);
  const buckle:Point[]=[[-23,1021,176],[29,1019,176],[33,1064,176],[-20,1066,176],[-23,1021,176]];
  for(let i=1;i<buckle.length;i++)g.rod(body,steel,"metal",buckle[i-1],buckle[i],4,4,3);
  g.rod(body,steel,"metal",[-23,1045,180],[18,1041,181],3,3,3);
  g.rings(body,leather,"braid",5,[[689,0,0,211,-18],[706,17,9,210,-18],
    [880,21,10,191,28],[1015,20,14,181,46],[1041,29,24,170,47],[1062,0,0,168,44]]);
}

function limbs(g:Surface,t:Tier){
  for(const s of sides){
    const right=s<0,l=right?"R":"L",x=s*109;
    const arm=`upperArm${l}` as const,fore=`forearm${l}` as const,hand=`hand${l}` as const,foot=`foot${l}` as const;
    const boot=0x402b23;
    if(t===2){
      g.oval(foot,boot,"leather",[x,44,56],[83,44,162],4,1);
      g.rod(arm,coat,"wool",[s*183,1522,34],[s*291,1210,48],105,89,4);
      g.rod(fore,coat,"wool",[s*291,1230,48],right?[-388,1290,321]:[282,982,159],92,76,4);
      continue;
    }
    g.rings(foot,boot,"leather",t?6:7,[
      [13,65,144,52,x],[51,68,145,52,x],[81,62,119,37,x],[117,58,78,7,x],[204,66,72,0,x]
    ]);
    if(!t){
      g.rings(foot,0x271f1a,"leather",7,[[0,0,0,53,x],[0,69,150,53,x],[18,70,150,53,x]]);
    }
    g.cloth(y=>[fore,arm,clamp((y-1190)/175)],coat,"wool",t?6:12,[
      [1120,36,51,44,s*284],[1170,98,114,42,s*289],[1262,104,121,39,s*278],
      [1397,94,104,32,s*240],[1510,94,97,36,s*189],[1568,0,0,39,s*165]
    ],(p,c,a)=>{
      const fold=sin(a*4+p.y*.009);
      p.x+=s*7*fold;p.z+=9*fold;c.multiplyScalar(.86+.17*fold);
    });
    // Bell sleeves return into a dark cuff around the wrist.
    g.sheet(fore,coat,"wool",t?6:12,t?3:4,(u,v)=>{
      const a=2*PI*u,f=Math.min(1,v*1.25),fold=sin(a*4+f);
      const r=(v===1?43:86+fold*8+17*f),dy=r*cos(a);
      const p:Point=right?
        [-291-97*f+r*sin(a),1216+74*f+dy-(1-cos(a))*f*f*(v===1?10:104),48+f*275-(v===1?31:0)]:
        [291-9*f+r*sin(a),1230-252*f+(v===1?32:0)+f*f*(44*cos(a)+6*fold),48+110*f+dy-39*f*f];
      return {p,shade:v===1?.23:.85+.16*fold,uv:t?[mirror(3*u),v]:[mirror(3*u),mirror(2*v)]};
    });
    const palm:Point=right?[-414,1305,347]:[282,937,168];
    g.oval(hand,skin,"skin",palm,right?[46,55,38]:[34,63,45],t?5:6,t?1:2);
    if(t)continue;
    for(let i=0;i<4;i++){
      const y=1339-i*22,z=142+i*18;
      const knuckle:Point=right?[-436,y,381]:[276,896,z];
      g.rod(hand,skin,"skin",right?[-445,y,350]:[281,942,z],knuckle,13,11,3);
      g.rod(hand,skin,"skin",knuckle,right?[-387+i*2,y-6,390]:[264,846+6*abs(i-1),z+5],11,9,3);
    }
    if(right)g.rod(hand,skin,"skin",[-376,1316,345],[-383,1332,387],16,12,4);
    else g.rod(hand,skin,"skin",[283,942,195],[260,893,217],15,11,4);
  }
}

function props(g:Surface,t:Tier){
  const staff="staff";
  const shaft:Ring[]=[[0,15,15,394,-439],[353,19,17,388,-423],[751,18,20,379,-428],
    [1122,21,20,372,-406],[1305,18,18,365,-403],[1588,24,21,368,-394],
    [1755,23,24,356,-398],[1841,36,31,361,-387],[1910,43,38,369,-397],[1944,0,0,369,-403]];
  g.rings(staff,wood,"wood",[6,5,4][t],t===2?[shaft[0],shaft[4],shaft[8],shaft[9]]:t?[shaft[0],shaft[4],shaft[7],shaft[9]]:shaft,
    (p,c,a,j)=>{
      const grain=sin(5*a+j*.91);
      p.x+=grain*3;c.multiplyScalar(.85+.22*grain);
    });
  if(t===2)return;
  for(let i=0;i<(t?3:4);i++){
    const a=i*2.4;
    const fork:Ring[]=[[1765,0,0,356,-398]];
    for(let j=0;j<=5;j++){
      const r=j===5?0:16-j*1.4+3*sin(j*5+i),d=13+j*8+9*cos(j*2),b=a+j*.65;
      fork.push([1790+Math.min(j,4.26)*(51+9*cos(i*4)),r,r,363+d*sin(b),-390+d*cos(b)-j*j]);
    }
    g.rings(staff,i%2?0x73503a:wood,"wood",3,t?[fork[0],fork[3],fork[5],fork[6]]:fork);
  }
  g.rod("pipe",0x492d21,"wood",[15,1676,174],[145,1483,431],3,6,4);
  g.rings("bowl",0x783e24,"wood",t?6:7,[
    [1463,0,0,437,152],[1475,20,19,437,152],[1515,27,27,443,157],
    [1519,21,21,443,157],[1493,0,0,442,156]
  ],(_,c,__,j)=>{if(j>=3)c.multiplyScalar(.12);});
}

export type GandalfVisual=ReturnType<typeof createGandalfRig>;
export function createGandalfRig(){
  const {bones,skeleton}=skeletonFor();
  const root=new T.Group(),material=acquireMaterial();
  root.name=GANDALF_ID;root.add(bones.root);
  function mesh(t:Tier){
    const g=new Surface(.001,skeleton.bones.map(b=>b.name as Joint),tile);
    garments(g,t);leatherwork(g,t);limbs(g,t);
    const start=g.positions.length;
    face(g,t);
    const faceEnd=g.positions.length;
    locks(g,t);hat(g,t);props(g,t);
    const m=new T.SkinnedMesh(g.build(!t),material);
    if(!t){
      const smile=new Float32Array(g.positions.length);
      for(let i=start;i<faceEnd;i+=3){
        const x=g.positions[i],y=g.positions[i+1],z=g.positions[i+2];
        if(z<.15)continue;
        const lift=exp(-(((abs(x)-.027)/.015)**2+((y-1.677)/.018)**2));
        smile[i]=Math.sign(x)*.004*lift;
        smile[i+1]=.009*lift;
      }
      m.geometry.morphAttributes.position!.push(new T.BufferAttribute(smile,3));
      m.updateMorphTargets();
    }
    m.name=GANDALF_ID+"-lod"+t;
    root.add(m);m.bind(skeleton);
    m.boundingSphere=new T.Sphere(new T.Vector3(0,GANDALF_HEIGHT/2,0),2.4);
    return m;
  }
  const lod0=mesh(0),lod1=mesh(1),lod2=mesh(2),nameplate=label("Gandalf");
  bones.head.add(nameplate);nameplate.position.y=.54;nameplate.raycast=()=>{};
  let disposed=false;
  const fade=residentFade([lod0,lod1,lod2],material);
  function updateLod(distance:number,opacity=1){
    return fade.update(distance,opacity);
  }
  function setLod(t:Tier){
    lod0.material=lod1.material=lod2.material=material;
    lod0.visible=t===0;lod1.visible=t===1;lod2.visible=t===2;
    if(t)nameplate.visible=false;
  }
  function setNameplateVisible(visible:boolean,opacity=1){
    nameplate.visible=lod0.visible && visible && opacity>0;
    nameplate.material.opacity=clamp(opacity);
  }
  setLod(0);
  return {root,bones,skeleton,lod0,lod1,lod2,nameplate,setLod,updateLod,setNameplateVisible,
    updateNameplate(distance:number){setNameplateVisible(distance<7,T.MathUtils.smoothstep(7-distance,0,1.5));},
    setBlink(amount:number){lod0.morphTargetInfluences![0]=clamp(amount);},
    setSmile(amount:number){lod0.morphTargetInfluences![1]=clamp(amount);},
    setJawOpen(amount:number){bones.jaw.rotation.x=.18*clamp(amount);},
    dispose(){
      if(disposed)return;
      disposed=true;fade.dispose();root.removeFromParent();
      for(const m of [lod0,lod1,lod2])m.geometry.dispose();
      skeleton.dispose();nameplate.material.map?.dispose();nameplate.material.dispose();
      releaseMaterial();root.clear();
    }
  };
}

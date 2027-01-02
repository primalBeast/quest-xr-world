import * as T from "three";
import { arc, aspect, gates, gateSteps, homes, minasTirithPosts, minasTirithRanges, minasTirithSite,
  pool, prowWidth, steps, tiers, tower, tree } from "../shared/minasTirith.ts";
import { Kit, type Finish } from "./shireModels.ts";
import { stableRangeLod } from "../shared/lod.ts";
import { distant, iron, rock, slate, stone, water, windows } from "./minasTirithMaterials.ts";

const {sin,cos,PI}=Math,sides=[-1,1],ivory=0xf4eedc,ash=0xc7bfac,roof=0x51606b,
  bronze=0xb59660,shadow=0x302b28,navy=0x142036;
type Point={x:number;z:number;yaw:number};
const east=(x:number,z:number)=>({x,z,yaw:0});
// Offset along the facade normal and along its tangent.
function offset(p:Point,out:number,along=0){
  const {x,z,yaw}=p;
  return {x:x+out*cos(yaw)+along*sin(yaw),z:z-out*sin(yaw)+along*cos(yaw),yaw};
}
class City extends Kit {
  override material(k:Finish){
    switch(k){
      case "metal":return windows;
      case "slate":return slate;
      case "moss":return rock;
      case "cloth":return water;
      case "wood":return iron;
      case "produce":return distant;
      default:return stone;
    }
  }
  override add(g:T.BufferGeometry,k:Finish,c:number,x:number,y:number,z:number,rz=0,rx=0,ry=0){
    super.add(g,this.detail || k==="metal"?k:"produce",c,x,y,z,rz,rx,ry);
  }
  block(p:Point,y:number,d:number,h:number,w:number,c=ivory,k:Finish="stone",tilt=0){
    this.add(new T.BoxGeometry(d,h,w),k,c,p.x,y,p.z,tilt,0,p.yaw);
  }
  drum(p:{x:number;z:number},y:number,h:number,b:number,t=b,c=ivory,k:Finish="stone",n=this.near?12:8){
    this.add(new T.CylinderGeometry(t,b,h,n),k,c,p.x,y+h/2,p.z);
  }
  // Arched recesses share one emissive batch with the braziers.
  opening(p:Point,y:number,w:number,h:number,lit=true){
    const b=w/2;
    const shape=new T.Shape();
    shape.moveTo(-b,0);shape.lineTo(b,0);shape.lineTo(b,h-b);
    shape.absarc(0,h-b,b,0,PI,false);
    if(lit)this.nightLights.push({x:p.x,y:y+h*.45,z:p.z,nx:Math.sin(p.yaw),nz:Math.cos(p.yaw),flame:false});
    this.add(new T.ShapeGeometry(shape,this.near?3:1),lit?"metal":"stone",lit?0x523c2a:0x231f1c,p.x,y,p.z,0,0,p.yaw+PI/2);
  }
  lancet(p:Point,y:number,w:number,h:number){
    this.opening(p,y,w,h);
    const bar=offset(p,.035);
    this.add(new T.PlaneGeometry(w*.155,h),"stone",0x766f64,bar.x,y+h/2,bar.z,0,0,p.yaw+PI/2);
    if(this.near)this.block(offset(p,.055),y+h*.72,.1,.105,w,ash);
  }
  banner(p:Point,y:number){
    this.block(p,y,.07,3.6,1.24,navy,"slate");
    this.block(p,y+1.84,.14,.12,1.65,bronze,"wood");
    if(!this.near)return;
    this.block(offset(p,.05),y-.24,.04,1.6,.095,ivory);
    for(const sign of sides)for(let j=0;j<3;j++){
      const q=offset(p,.054,sign*(.21-.04*j));
      this.add(new T.BoxGeometry(.04,.62-.1*j,.065),"stone",ivory,q.x,y-.33+.35*j,q.z,0,-sign*.88,p.yaw);
    }
    for(let i=-3;i<=3;i++){
      const q=offset(p,.06,.5*sin(i*.44));
      this.add(new T.OctahedronGeometry(.065),"stone",ivory,q.x,y+.72+.42*cos(i*.44),q.z);
    }
  }
  brazier(p:Point,y:number){
    this.nightLights.push({x:p.x,y:y+2.18,z:p.z,nx:0,nz:0,flame:true});
    this.drum(p,y,1.5,.26,.15,bronze,"wood");
    this.drum(p,y+1.5,.36,.17,.46,bronze,"wood");
    this.add(new T.OctahedronGeometry(.34).scale(1,1.9,1),"metal",0xffac42,p.x,y+2.18,p.z);
  }
}

// Ruled bands keep the paving, parapets and battered wall faces concentric.
function band(k:City,a:number,b:number,r:number,y:number,end:number,top:number,c:number){
  const n=Math.ceil((b-a)*r/(k.near?2.35:k.detail?4:8));
  const g=new T.PlaneGeometry(1,1,n,1),{position:p,uv}=g.attributes;
  for(let j=0;j<p.count;j++){
    const t=uv.getX(j),v=uv.getY(j),angle=a+(b-a)*t;
    const q=arc(v?end:r,angle);
    p.setXYZ(j,q.x,v?top:y,q.z);
    uv.setXY(j,angle*r/2.8,(top===y?(v?end:r):(v?top:y))/2.8);
  }
  g.computeVertexNormals();g.userData.coursed=true;
  k.add(g,"stone",c,0,0,0);
  // Baked occlusion at street level survives the distant material merge.
  if(top-y>6){
    const tint=g.attributes.color;
    for(let j=n+1;j<p.count;j++)tint.setXYZ(j,.47*tint.getX(j),.49*tint.getY(j),.53*tint.getZ(j));
  }
}
function terrace(k:City,t:typeof tiers[number]){
  const {r,y,i,gate}=t,base=i?y-26:-4,crest=i?y+1.3:8;
  const gap=i===0||i===6?Math.asin(2.55/(r*aspect)):0;
  band(k,-PI/2,PI/2,r,y,tiers[i+1]?.r??0,y,0xd8cdb9);
  for(const sign of sides){
    const a=sign<0?-PI/2-4/r:gap,b=sign<0?-gap:PI/2+4/r;
    band(k,a,b,r+.7,base,r,crest,0xddd8c9);
    band(k,a,b,r+.55,crest,r-1,crest,ivory);
    if(!k.detail)continue;
    band(k,a,b,r-1,crest,r-1,y,ash);
    band(k,a,b,r+.55,crest,r+.55,crest-.6,ash);
    band(k,a,b,r+.55,crest-.6,r,crest-1.15,ivory);
    // Recessed high arches at the two mountain abutments.
    if(i && k.near)for(let m=0;m<5;m++){
      const q=arc(r,sign*(PI/2-(4.2+3.55*m)/r));
      k.opening(offset(q,.76),base+2,2.78,14.6,false);
      k.opening(offset(q,.81),base+3,2.26,12.9,m%3===1);
      k.block(offset(q,.8,1.62),base+9,.77,18,.52,ash);
      k.block(offset(q,.83),base+18,1,.56,3.8);
    }
    const count=Math.floor((b-a)*r/1.64);
    for(let j=0;j<count;j++){
      const angle=a+(b-a)*(j+.5)/count;
      if(Math.abs(angle)>PI/2-.032 || Math.abs(angle-gate)*r<4 || (i>0 && i<6 && Math.abs(angle)*r<prowWidth(r)))continue;
      const p=arc(r,angle);
      if(k.near){
        k.block(p,crest+.36,1,.78,.81);
        k.opening(offset(p,.17),crest-2.16,.79,1.26,false);
        const corbel=offset(p,.34,.71);
        k.add(new T.CylinderGeometry(.36,.09,1.12,4,1,true),"stone",ash,corbel.x,crest-1.26,corbel.z);
      }
      if(i>0 && i<6 && j%6===5 && Math.abs(angle-gate)*r>5){
        // Three exposed faces of a tapered pilaster, embedded in the curtain.
        const rib=new T.PlaneGeometry(1,1,3,1);
        for(let v=0;v<8;v++){
          const foot=v>=4,outer=v%4===1 || v%4===2;
          rib.attributes.position.setXYZ(v,(foot?.67:0)+(outer?(foot?.94:.56):-.16),
            foot?base:crest-1,(v%4<2?-1:1)*(foot?.53:.31));
        }
        rib.computeVertexNormals();
        k.add(rib,"stone",0xeee7d6,p.x,0,p.z,0,0,p.yaw);
      }
      if(j%6!==2)continue;
      const h=crest-base;
      k.block(offset(p,.82),base+h/2,1.46,h,1.5,ash,"stone",.041);
      if(k.detail)k.block(offset(p,.67),crest,2.15,.68,2.2);
      if(j%18===2){
        k.drum(p,base,h+2.3,2.03,1.63);
        k.drum(p,crest+1.7,.78,1.68,2,ash);
        if(k.near)for(let m=0;m<8;m++){
          const q=offset({...p,yaw:m*PI/4},1.67);
          k.block(q,crest+2.86,.63,.8,.73);
          k.opening(q,crest+.34,.6,1.32);
        }
        k.banner(offset(p,2.12),crest-2.5);
      }else if(k.near && i){
        k.block(offset(p,1.6),crest-5,1.55,3.7,2.8);
        for(let m=-1;m<=1;m++)k.opening(offset(p,2.4,.8*m),crest-5.6,.56,1.65);
        k.block(offset(p,1.65),crest-6.8,1.76,.37,3.12,ash);
      }
    }
  }
  if(i>0 && i<6 && k.detail){
    const p=gates[i-1];
    k.block(offset(p,1),y-10.75,3.5,28.5,6.8);
    k.opening(offset(p,2.78),y-24.99,4.4,7,false);
    for(const s of sides){
      k.drum(offset(p,2,s*3.6),y-25,30,1.57,1.25);
      k.drum(offset(p,2,s*3.6),y+5,2.2,1.41,.14,roof,"slate");
    }
    for(let j=-2;j<=2;j++)k.opening(offset(p,2.8,j*1.15),y,.77,2.4);
    // Stone approach stair below the recessed gate.
    for(const step of gateSteps)k.block(offset(p,step.out),p.y+step.h/2,.38,step.h,4.6,ash);
  }
}

function streets(k:City,id:string){
  for(const h of homes){
    if(h.id!==id || (!k.detail && h.seed%2))continue;
    const y=h.y+h.h;
    k.block(h,h.y+h.h/2,h.d,h.h,h.w,h.seed%3?0xe4ddca:ash);
    if(!k.detail){
      if(h.seed%4===0)k.add(new T.PlaneGeometry(2.3,1.7),"metal",shadow,
        h.x+cos(h.yaw)*(h.d/2+.12),y-1.5,h.z-sin(h.yaw)*(h.d/2+.12),0,0,h.yaw+PI/2);
      continue;
    }
    if(h.seed%6===0){
      k.drum(h,y,.64,1.88,1.8);
      k.add(new T.SphereGeometry(1.8,k.near?12:6,k.near?5:3,0,PI*2,0,PI/2),"slate",0x64736c,h.x,y+.6,h.z);
      if(k.near)k.drum(h,y+2.35,.91,.14,0,bronze,"wood");
    }else{
      const pitch=1.27+.56*(1+sin(h.seed*7.3));
      const hip=h.seed%5===2;
      const g=new T.BoxGeometry(h.d+.46,pitch,h.w+.49);
      const p=g.attributes.position;
      for(let j=0;j<p.count;j++)if(p.getY(j)>0){
        p.setZ(j,.025*Math.sign(p.getZ(j)));
        if(hip)p.setX(j,.38*p.getX(j));
      }
      g.computeVertexNormals();
      k.add(g,"slate",h.seed%4?roof:0x44494d,h.x,y+pitch/2-.08,h.z,0,0,h.yaw);
    }
    const face=offset(h,h.d/2+.034);
    for(let j=-1;j<=1;j++)k.opening(offset(face,0,j*.97),y-2.38,.67,1.78,h.seed%5!==1);
    if(!k.near)continue;
    k.block(h,y-.06,h.d+.34,.25,h.w+.36);
    k.opening(face,h.y,1.28,2.76,false);
    if(h.h>6){
      k.block(offset(face,.26),y-2.55,.78,.31,h.w,ash);
      for(const sign of sides){
        k.block(offset(face,.19,sign*1.74),h.y+h.h/2,.43,h.h,.37);
        k.opening(offset({...h,yaw:h.yaw+sign*PI/2},h.w/2+.04),y-2.55,.92,1.85);
      }
    }
    if(h.seed%3===0)k.block(offset(h,-1,.68),y+.86,.68,3.23,.75,ash);
  }
}

function gateway(k:City,citadel:boolean){
  const x=citadel?36:105,y=citadel?150:0,top=citadel?7:10;
  const path=new T.Shape();
  path.moveTo(-4,0);path.lineTo(-2.5,0);path.lineTo(-2.5,3);
  path.absarc(0,3,2.5,PI,0,true);
  path.lineTo(2.5,0);path.lineTo(4,0);path.lineTo(4,top);path.lineTo(-4,top);path.closePath();
  const arch=new T.ExtrudeGeometry(path,{depth:3,bevelEnabled:false,curveSegments:k.near?12:4});
  k.add(arch,"stone",ivory,x-1.5,y,0,0,0,PI/2);
  for(const sign of sides){
    const p=east(x,sign*5.6);
    k.drum(p,y,top+3,2.72,2.38);
    if(!k.detail)continue;
    k.drum(p,y+top+2,1.2,2.4,3,ash);
    k.drum(p,y+top+3.2,.4,3,3);
    k.banner(offset(p,2.72),y+top-2);
    k.brazier(east(x+3.4,sign*3.5),citadel?149.2:y);
    for(let j=0;j<12;j++){
      const q={...p,yaw:j*PI/6};
      k.block(offset(q,2.57),y+top+4,.69,1,.82);
      k.opening(offset(q,2.47),y+top+.21,.77,1.68);
    }
    if(!citadel){
      // Hinged fully inward along the reveals of the passage.
      const door=east(x-1.05,sign*2.38);
      k.block(door,2.24,2.55,4.48,.22,0x463427,"wood");
      for(let j=0;j<5;j++){
        k.block(offset(door,0,-sign*.13),.36+j*.94,2.62,.14,.09,bronze,"wood");
        k.block(offset(door,j*.49-.98,-sign*.12),2.24,.06,4.4,.055,bronze,"wood");
      }
    }
  }
  if(!k.detail)return;
  for(let j=-3;j<=3;j++)k.opening(east(x+1.53,j*.88),y+top-1.95,.62,1.48);
  k.block(east(x,0),y+top,3.55,.42,8.2,ash);
  for(let j=-4;j<=4;j++)k.block(east(x+1.28,j*.86),y+top+.56,.63,.82,.48);
  for(let j=0;j<19;j++){
    const a=(j+.5)*PI/19;
    k.box("stone",j%2?ivory:ash,x+1.57,y+3+2.78*sin(a),2.78*cos(a),.48,.44,.56,0,-a);
  }
  if(citadel)return;
  k.box("stone",0xd3c6ac,113,-.16,0,16,.32,8);
  for(const sign of sides){
    k.box("stone",ash,109,-.01,sign*3.75,24,.08,.32);
    for(let j=0;j<3;j++)k.brazier(east(110+j*5,sign*4.6),0);
  }
}

// Preserve the walkable strip at 148 m. Fold its margins down into two
// fractured flanks that share a wandering, blunt leading edge above the gate.
function keel(k:City){
  const n=k.near?32:k.detail?15:6,m=k.near?42:k.detail?16:8;
  const noise=(a:number,b:number)=>{
    const v=sin(a*127.1+b*311.7)*43758.5453;
    return 2*(v-Math.floor(v))-1;
  };
  const path=new T.PlaneGeometry(1,1,n,1);
  for(const sign of sides){
    const g=new T.PlaneGeometry(1,1,n+1,m+1),{position:p,uv}=g.attributes;
    for(let row=0;row<=m+1;row++){
      const v=1-Math.max(0,row-1)/m;
      const nose=93+5*v+sin(PI*v)*(1.33*sin(19*v)+.69*noise(row,1));
      for(let col=0;col<=n+1;col++){
        const i=row*(n+2)+col,u=Math.min(1,col/n);
        const edge=col===n+1,tip=col===n;
        const grain=noise(edge?0:sign*col,row);
        const xTop=34+64*u;
        const width=prowWidth(xTop);
        if(row===0 && col<=n){
          path.attributes.position.setXYZ(col+(sign>0?n+1:0),xTop,148,sign*width);
          path.attributes.uv.setXY(col+(sign>0?n+1:0),xTop/5,sign*width/5);
        }
        // Tilt and offset the bedding planes, keeping a few close pairs of
        // courses to form ledges between the longer vertical joints.
        const rise=148*v;
        const ledge=sin(.21*rise+.075*xTop+(edge?0:sign));
        let y=rise;
        if(row===1 && !edge && !tip)y+=1.25*grain+.96*sin(.32*xTop+sign)+.35;
        if(row>1 && row<=m)y+=(148/m)*(.25*grain+.19*ledge);
        const drift=tip || !col?0:64/n*(.16*grain+.17*sin(.15*y+col));
        const x=edge?nose:34+u*(nose-34-1.05*(1-v))+drift;
        const joint=x+.081*y+1.25*sin(.101*y+.16*x+sign);
        const rib=Math.abs(sin(.54*joint))+.62*cos(.29*joint+sign)+.46*grain;
        const shoulder=(1-u)*(.65+2.2*(1-v));
        const relief=shoulder+1.75*rib+.97*Math.tanh(5*ledge);
        // Keep the north shoulder below the line from the road to the spire.
        // Pull the ribs in beside houses where they cross each terrace.
        const street=Math.max(0,1-Math.abs(y%25-4)/8);
        const limit=(sign<0?2.64:4.2)*(1-.58*street);
        const half=Math.max(row===1?width+.55:.84,prowWidth(x)+limit*Math.tanh(relief/limit));
        const z=edge?sin(PI*v)*.76*sin(17*v):sign*(row===0 || tip && row===1?width:half);
        p.setXYZ(i,row===0?xTop:x,y,z);
        uv.setXY(i,(x+.57*sign*z)/8,(y+.32*x+z)/9);
      }
    }
    const cliff=g.toNonIndexed();
    cliff.computeVertexNormals();cliff.userData.coursed=true;
    k.add(cliff,"moss",0xc1bbae,0,0,0);
    // Cooler recesses and a sun-bleached crest, also in the far merged batch.
    const {position,color}=cliff.attributes;
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=Math.abs(position.getZ(i));
      const shade=.64+.27*y/148+.23*Math.tanh(z-prowWidth(x)-1.5)
        +.1*sin(.43*x+.05*y)+.12*cliff.attributes.normal.getY(i)*Math.sign(cliff.attributes.normal.getZ(i));
      color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*(.12+.91*shade));
    }
  }
  path.computeVertexNormals();path.userData.coursed=true;
  k.add(path,"moss",0xcac4b7,0,0,0);
}

function ecthelion(k:City){
  const p=east(tower.x,tower.z);
  let y=150;
  for(const [h,r] of [[17,3.8],[15,3.22],[13,2.64],[10,2.07],[6,1.45]]){
    k.drum(p,y,h,r,r*.95,ivory,"stone",8);
    if(!k.detail)k.add(new T.PlaneGeometry(1.2,h*.5),"metal",shadow,p.x+r,y+h*.54,p.z,0,0,PI/2);
    if(k.detail){
      k.drum(p,y+h-.66,.66,r,r+.22,ash);
      for(let j=0;j<8;j++){
        const q={...p,yaw:j*PI/4};
        k.block(offset(q,r),y+h/2,.44,h+.8,.47);
        const face=offset({...q,yaw:q.yaw+PI/8},r*.93);
        for(const sign of sides)k.lancet(offset(face,0,sign*r*.135),y+h*.28,r*.213,h*.58);
        if(k.near)k.drum(offset(q,r),y+h,.92,.28,.04);
      }
    }
    y+=h;
  }
  if(k.detail)for(let j=0;j<8;j++){
    const finial=offset({...p,yaw:j*PI/4},1.76);
    k.drum(finial,y-1,3,.24,.15,ivory,"stone",6);
    k.drum(finial,y+2,3.2,.21,0,roof,"slate",6);
  }
  k.drum(p,y,9.8,1.93,.085,0x354451,"slate",8);
  k.drum(p,y+9.8,1.2,.105,0,bronze,"wood",6);
}

function whiteTree(k:City){
  type V=[number,number,number];
  const limb=(path:V[],r:number)=>{
    const line=new T.CatmullRomCurve3(path.map(v=>new T.Vector3(...v)));
    const g=new T.TubeGeometry(line,k.near?7:4,r,k.near?5:3,false);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<p.count;i++){
      const u=uv.getX(i),a=new T.Vector3().fromBufferAttribute(p,i);
      a.lerp(line.getPointAt(u),.88*u);
      p.setXYZ(i,a.x,a.y,a.z);
    }
    g.computeVertexNormals();
    k.add(g,"stone",0xfff9e8,tree.x,150,tree.z);
  };
  for(let i=0;i<9;i++){
    const a=i*2.4,c=cos(a),s=sin(a),b=1.9+i*.36;
    const v=(r:number,y:number,t=0):V=>[r*c-t*s-.14*y,y,r*s+c*t];
    limb([v(.49,0),v(.16,1.25,.18),v(.43,2.1),v(.23,b),v(1.12,b+.47),v(1.7,b+1.38,.6),v(2.45,b+1.7,.3)],.31);
    limb([v(.24,.87),v(.69,.2),v(1.34,.04,.28)],.18);
    if(k.near)for(const d of sides){
      limb([v(1.12,b+.47),v(1.53,b+.88,.54*d),v(2.3,b+.91,1.1*d),v(2.88,b+1.39,1.34*d)],.105);
      limb([v(1.7,b+1.38,.6),v(1.72,b+1.88,.34*d),v(2,b+2.32,.4*d)],.067);
      limb([v(2.3,b+.91,1.1*d),v(2.48,b+1.38,1.06*d),v(2.41,b+1.65,1.26*d)],.045);
    }
  }
}
function citadel(k:City){
  gateway(k,true);
  ecthelion(k);
  k.block(east(9,0),158,14,16,12);
  for(const s of sides){
    k.box("slate",roof,9,168,s*3.2,15,.62,8,0,s*.61);
    if(!k.detail)continue;
    for(let j=0;j<5;j++){
      const x=2.6+j*3.2;
      k.block(east(x,s*7.5),156,1,12,1.5,ash);
      k.box("stone",ivory,x,162,s*6.84,1,5,.87,0,-s*.62);
      k.lancet({x:x+1.48,z:s*6.04,yaw:-s*PI/2},155,1.17,9);
      k.drum(east(x,s*7.5),162,3,.71,.08);
    }
    for(let j=0;j<3;j++)k.lancet(east(16.04,s*(3+j)),151,.76,6);
  }
  const gable=new T.Shape();
  gable.moveTo(-6,0);gable.lineTo(0,4.2);gable.lineTo(6,0);
  k.add(new T.ExtrudeGeometry(gable,{depth:14,bevelEnabled:false}),"stone",ivory,2,166,0,0,0,PI/2);
  if(!k.detail)return;
  k.block(east(17,0),160,3.7,.88,17);
  if(k.near){
    for(const sign of sides){
      for(let j=0;j<5;j++){
        const q=east(17.3,sign*(3.4+j*1.08));
        k.block(q,167,1.1,2.42,.96);
        k.opening(offset(q,.57),166.3,.42,1.46);
        k.drum(q,168.21,.97,.73,0,roof,"slate");
      }
      k.block(east(16.6,sign*5.64),165.77,2.9,.6,5.9);
      k.block(east(16.7,sign*7.56),162,1.5,7.4,1.45,ash);
      k.banner(east(17.55,sign*7.56),163);
      k.brazier(east(18.8,sign*4.65),150);
    }
  }
  for(let j=-6;j<=6;j++)k.lancet(east(16.06,j*.85),161,.6,4);
  k.opening(east(16.07,0),150,4.65,7.8,false);
  k.add(new T.TorusGeometry(2.54,.22,6,24,PI),"stone",ash,16.15,155.47,0,0,0,PI/2);
  for(const step of steps)k.block(east(step.x,0),(step.y+147.94)/2,.4,step.y-147.94,5);
  for(const r of [3.6,7.7,8.1]){
    k.add(new T.RingGeometry(r-.13,r,k.near?64:28),"stone",0x998e77,pool.x,150.025,0,0,-PI/2);
  }
  for(let j=0;j<4;j++){
    k.add(new T.RingGeometry(3.67,7.52,16,1,j*PI/2+.136,PI/2-.272),"stone",0xa0ab7b,pool.x,150.018,0,0,-PI/2);
  }
  k.drum(pool,150,.27,2.28,2.28,ash,"stone",40);
  k.drum(pool,150.27,.055,2.1,2.1,0x54828b,"cloth",40);
  k.add(new T.TorusGeometry(2.18,.17,7,40),"stone",ivory,pool.x,150.32,0,0,PI/2);
  k.drum(pool,150.3,1.25,.55,.2);
  k.drum(pool,151.55,.38,.2,.64);
  whiteTree(k);
}

// Cut the soffits between adjacent breakable piers along each curved loggia.
function loggias(k:City,id:string){
  const site=minasTirithSite(id)!,posts=minasTirithPosts(id);
  posts.forEach((p,i)=>{
    const q=posts[i+1],x=p.x+site.x,y=p.y+p.height/2;
    k.block(east(x,p.z),y,3.8,.68,5.2);
    if(!k.detail || !q || p.z*q.z<0)return;
    const dx=q.x-p.x,dz=q.z-p.z,b=Math.hypot(dx,dz)/2;
    const profile=new T.Shape();
    profile.moveTo(-b,0);profile.lineTo(-b+.22,0);
    profile.absarc(0,0,b-.22,PI,0,true);
    profile.lineTo(b,0);profile.lineTo(b,b+.2);profile.lineTo(-b,b+.2);profile.closePath();
    const arch=new T.ExtrudeGeometry(profile,{depth:.7,bevelEnabled:false,curveSegments:k.near?7:3});
    arch.translate(0,0,-.35);
    k.add(arch,"stone",ivory,x+dx/2,y-b,p.z+dz/2,0,0,Math.atan2(-dz,dx));
  });
}

const cache=new Map<string,T.Group>();
export function minasTirithModel(id:string){
  const root=new T.Group(),site=minasTirithSite(id)!,supports=minasTirithPosts(id);
  root.userData.rayRadius=site.radius;
  const shaft=new T.CylinderGeometry(.41,.5,1,8);
  const tint=new T.Color(ivory),rgb=new Float32Array(shaft.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
  shaft.setAttribute("color",new T.BufferAttribute(rgb,3));
  const posts=new T.InstancedMesh(shaft,stone,supports.length);
  posts.castShadow=posts.receiveShadow=true;
  root.add(posts);
  root.userData.syncPosts=(mask:number)=>{
    posts.count=0;
    supports.forEach(({x,y,z,width,height,depth},i)=>{
      if(!(mask & 1<<i))posts.setMatrixAt(posts.count++,new T.Matrix4().makeScale(width,height,depth).setPosition(x,y,z));
    });
    posts.instanceMatrix.needsUpdate=true;
    posts.boundingSphere=null;
  };
  root.userData.syncPosts(0);
  const levels:T.Group[]=[];
  let current=-2;
  function tick(_dt:number,_seconds:number,x:number,z:number){
    const distance=Math.hypot(x-root.position.x,z-root.position.z);
    const lod=stableRangeLod(distance,minasTirithRanges,current,16);
    if(lod===current)return;
    if(current>=0)root.remove(levels[current]);
    current=lod;
    root.visible=lod>=0;
    if(!root.visible)return;
    const key=id+":"+lod;
    if(!cache.has(key)){
      const k=new City(lod);
      for(const t of tiers)if(t.id===id)terrace(k,t);
      streets(k,id);
      if(id===tiers[6].id)citadel(k);
      else {
        if(id===tiers[0].id)gateway(k,false);
        else keel(k);
        loggias(k,id);
      }
      const group=k.finish();
      group.position.set(-site.x,0,-site.z);
      cache.set(key,group);
    }
    levels[lod]??=cache.get(key)!.clone();
    root.add(levels[lod]);
  }
  return {root,tick};
}

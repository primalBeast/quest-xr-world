// Offline, deterministic height and slope field. No noise generation on the headset.
// node scripts/bake-clouds.mjs (requires ImageMagick for RGB data packing).
import { execFileSync } from "node:child_process";
const n=512, height=new Float32Array(n*n), packed=Buffer.alloc(n*n*3);
const wrap=(i,size)=>((i%size)+size)%size;
function hash(x,y,k) {
  let h=Math.imul(x,1597334677)^Math.imul(y,3812015801)^Math.imul(k,21548693);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(u,v,k) {
  const x=Math.floor(u*k),y=Math.floor(v*k);
  const f=u*k-x,g=v*k-y,a=f*f*(3-2*f),b=g*g*(3-2*g);
  const at=(i,j)=>hash(wrap(x+i,k),wrap(y+j,k),k);
  return (1-b)*((1-a)*at(0,0)+a*at(1,0))+b*((1-a)*at(0,1)+a*at(1,1));
}
// Overlapping cell caps give the illuminated side its cauliflower outline.
function billow(u,v,k) {
  const a=u*k,b=v*k,x=Math.floor(a),y=Math.floor(b);
  let best=0;
  for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
    const xx=wrap(i,k),yy=wrap(j,k);
    const dx=a-i-hash(xx,yy,k+31),dy=b-j-hash(xx,yy,k+62);
    best=Math.max(best,1-1.8*(dx*dx+dy*dy));
  }
  return best;
}
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const u=x/n,v=y/n;
  const a=u+.056*(noise(u,v,8)-.5)+.012*(noise(u,v,32)-.5)+.004*noise(u,v,97);
  const b=v+.052*(noise(v,u,9)-.5)+.014*(noise(v,u,26)-.5)+.005*noise(v,u,116);
  const base=.48*noise(a,b,5)+.32*noise(a,b,11)+.2*noise(a,b,21);
  const detail=.14*billow(a,b,16)+.07*billow(a,b,34)+.036*billow(a,b,72)
    +.023*billow(a,b,145)+.022*noise(u,v,224);
  height[y*n+x]=Math.min(.998,Math.max(.002,1.11*base+detail-.226));
}
const at=(x,y)=>height[wrap(y,n)*n+wrap(x,n)];
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=(y*n+x)*3;
  packed[i]=Math.round(255*at(x,y));
  for(const axis of [0,1]){
    const dx=1-axis,dy=axis;
    const slope=(at(x-dx,y-dy)-at(x+dx,y+dy))*3.5+
      (at(x-3*dx,y-3*dy)-at(x+3*dx,y+3*dy))*1.55;
    packed[i+1+axis]=Math.round(127.5+127.5*slope/Math.sqrt(1+slope*slope));
  }
}
execFileSync("convert",["-depth","8","-size",n+"x"+n,"rgb:-","-sampling-factor","4:4:4","-quality","94","public/cloud-field.jpg"],{input:packed});

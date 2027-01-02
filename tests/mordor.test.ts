import { describe, expect, it, vi } from "vitest";
import { AdditiveBlending, Color, Mesh, Raycaster, ShaderMaterial, Vector3 } from "three";
import { MordorStorm } from "../src/client/mordorStorm.ts";
import { SpatialAudio } from "../src/client/audio.ts";
import { flashEnvelope, mordorCoverage, mordorRim, mordorRimDistance, mordorStrike, strikeAt } from "../src/shared/mordor.ts";

describe("Mordor weather",()=>{
  const cover=(x:number,z:number)=>mordorCoverage("middle-earth",x,z);
  it("covers the caldera, tower, Gorgoroth, Mordor, Nurn and Nurnen",()=>{
    for(const [x,z] of [[3823.9,2995.5],[4221.8,3001.1],[4195,3260],[5231,4004],[4654,4728],[6297.1,4700.3],[5380,1420],[5459,1305]])
      expect(cover(x,z)).toBe(1);
    expect(cover(4214.7,2568.1)).toBe(1);
    expect(cover(3216.1,4029.8)).toBeGreaterThan(.5);
  });

  it("keeps the volume proxy over the whole interior after rebasing",()=>{
    const storm=new MordorStorm();
    const origin={x:4096,z:3072};
    storm.update(75,0,{...origin,y:400},origin,1,new Color(),()=>0,()=>{});
    storm.group.updateMatrixWorld();
    const up=new Raycaster(new Vector3(),new Vector3(0,1,0));
    const down=new Raycaster(new Vector3(),new Vector3(0,-1,0));
    for(let x=2600;x<7800;x+=200)for(let z=1800;z<6300;z+=200){
      if(mordorRimDistance(x,z)<0)continue;
      up.ray.origin.set(x-origin.x,0,z-origin.z);
      down.ray.origin.set(x-origin.x,6000,z-origin.z);
      const volume=storm.group.children[0];
      expect(up.intersectObject(volume)[0]?.point.y).toBe(1700);
      expect(down.intersectObject(volume)[0]?.point.y).toBe(250);
    }
    up.ray.origin.set(5380-origin.x,0,1420-origin.z);
    expect(up.intersectObject(storm.group.children[0])[0]?.point.y).toBe(1700);
    expect((storm.group.children[0] as Mesh).material).toBeInstanceOf(ShaderMaterial);
    expect(((storm.group.children[0] as Mesh).material as ShaderMaterial).fragmentShader).toContain("mix(1180.,292.");
    expect(((storm.group.children[0] as Mesh).material as ShaderMaterial).fragmentShader).toContain("mix(324.,base,smoothstep(18.,58.,tower))");
    expect(((storm.group.children[0] as Mesh).material as ShaderMaterial).fragmentShader).toContain("smoothstep(2.,24.,d)");
  });

  it("bakes the mountain rim into the cloud mask, including the eastern plain",()=>{
    const storm=new MordorStorm();
    storm.update(75,0,{x:0,y:0,z:0},{x:0,z:0},1,new Color(),()=>0,()=>{});
    const bank=storm.group.children[0] as Mesh;
    const {rimMask,centre,halfSize}=(bank.material as ShaderMaterial).uniforms;
    const {data,width,height}=rimMask.value.image;
    const inland=(x:number,z:number)=>{
      const i=Math.floor(width*(1+(x-centre.value.x)/halfSize.value.x)/2);
      const j=Math.floor(height*(1+(z-centre.value.z)/halfSize.value.z)/2);
      return data[i+j*width]*5-180;
    };
    // A texel centre can be up to half a diagonal from the crest,
    // plus 2.5 m of R8 quantization. Check every arm and corner.
    const tolerance=Math.hypot(halfSize.value.x/width,halfSize.value.z/height)+2.5;
    for(const [i,[x,z]] of mordorRim.cloud.entries()){
      const [endX,endZ]=mordorRim.cloud[(i+1)%mordorRim.cloud.length];
      for(let j=0;j<16;j++){
        const d=inland(x+(endX-x)*j/16,z+(endZ-z)*j/16);
        expect(Math.abs(d)).toBeLessThanOrEqual(tolerance);
      }
    }
    for(const [x,z] of [[3824,2995],[6300,2370],[7400,2400],[3120,3870],[4330,2250],[6950,4750],[3600,5350],[5250,5990],[5380,1420],[5459,1305]])
      expect(inland(x,z)).toBeGreaterThan(120);
    for(const [x,z] of [[2680,1880],[2527.236,1710.836],[3050,2350],[3235,1786],[3300,6410],[7000,6100]])
      expect(inland(x,z)).toBe(-180);
  });

  it("draws the branching channel over the cloud base with terrain depth testing",()=>{
    const storm=new MordorStorm();
    const {x,z,time}=mordorStrike(75,0);
    storm.update(75,time+.274,{x:x-2500,y:400,z},{x,z},-1,new Color(),()=>600,()=>{});
    const [clouds,bolt]=storm.group.children as Mesh[];
    expect(storm.groundFlash.value.toArray().slice(0,2)).toEqual([x,z]);
    expect(storm.groundFlash.value.z).toBeCloseTo(.82);
    expect(bolt.visible).toBe(true);
    expect(clouds.renderOrder).toBeGreaterThan(0);
    expect(clouds.material).toMatchObject({depthWrite:false});
    // The channel starts in the deck and reaches well below its base.
    expect(bolt.position.y).toBe(1460);
    expect(bolt.renderOrder).toBeGreaterThan(clouds.renderOrder);
    expect(bolt.material).toMatchObject({
      depthTest:true,depthWrite:false,premultipliedAlpha:true,uniforms:{intensity:{value:expect.closeTo(Math.sqrt(.82))}},blending:AdditiveBlending,fog:false,toneMapped:false
    });
    const positions=bolt.geometry.getAttribute("position");
    expect(bolt.geometry.drawRange.count).toBeGreaterThan(48*12);
    const tip=positions.getY(64*2);
    expect(bolt.position.y+tip*bolt.scale.y).toBeCloseTo(600,2);
    expect(bolt.scale.x).toBe(1);
    // The shader expands coincident vertex pairs per eye.
    expect(positions.getX(7)).toBe(positions.getX(6));
    storm.update(75,time+.6,{x,y:400,z},{x,z},-1,new Color(),()=>600,()=>{});
    expect(storm.groundFlash.value.z).toBe(0);
    expect(bolt.visible).toBe(false);
  });

  it("catches a skipped return stroke once and ignores suspended intervals",()=>{
    const storm=new MordorStorm();
    const player={x:3050,y:410,z:2350};
    const tick=(t:number)=>storm.update(2204,t,player,{x:3072,z:2048},-1,new Color(),()=>950,()=>{});
    const strike=mordorStrike(2204,10);
    tick(strike.time-.04);
    tick(strike.time+.6);
    const [bank,bolt]=storm.group.children as Mesh[];
    expect(bolt.visible).toBe(true);
    expect(bolt.position).toMatchObject({x:strike.x,y:1460,z:strike.z});
    expect(storm.groundFlash.value.z).toBeCloseTo(.72);
    expect(bank.material).toMatchObject({uniforms:{flash:{value:storm.groundFlash.value.z}}});
    tick(strike.time+.62);
    expect(bolt.visible).toBe(false);
    tick(mordorStrike(2204,11).time+.6);
    expect(bolt.visible).toBe(false);
  });

  it("keeps the outer approaches, Gondor, Rohan, Shire and other worlds clear",()=>{
    for(const [x,z] of [[3036,2280.8],[2527.2,1710.8],[3235,1786],[2989,3452],[2138.8,3654.8],
      [2590,3494],[-330,1795],[-6249,-2241],[5200,6600],[7500,4800]])expect(cover(x,z)).toBe(0);
    for(const [x,z] of [[3036,2280.8],[2527,1711],[2139,3655],[2590,3494],[-750,1250],[-6249,-2241]])
      expect(mordorRimDistance(x,z)).toBeLessThan(0);
    expect(mordorCoverage("starter-island",4195,3260)).toBe(0);
  });

  it("blends monotonically across the west wall",()=>{
    const samples=Array.from({length:45},(_,i)=>cover(2950+i*10,3750));
    expect(samples[0]).toBe(0);
    expect(samples.at(-1)).toBe(1);
    expect(samples.filter(v=>v>0 && v<1).length).toBeGreaterThan(32);
    expect(samples).toEqual([...samples].sort((a,b)=>a-b));
  });

  it("seeks to the same seeded strike across skipped frames with 3–9 s gaps",()=>{
    expect(strikeAt(75,0)).toBeNull();
    for(let i=0;i<300;i++){
      const strike=mordorStrike(75,i);
      expect(strikeAt(75,strike.time+.01)).toEqual(strike);
      expect(strikeAt(75,strike.time-.01)).toEqual(i?mordorStrike(75,i-1):null);
      expect(strike.time).not.toBe(mordorStrike(76,i).time);
      expect(strike.x).not.toBe(mordorStrike(76,i).x);
      expect(cover(strike.x,strike.z)).toBe(1);
      expect(mordorRimDistance(strike.x,strike.z)).toBeGreaterThan(100);
      const gap=mordorStrike(75,i+1).time-strike.time;
      expect(gap).toBeGreaterThanOrEqual(3);
      expect(gap).toBeLessThanOrEqual(9);
    }
  });

  it("fires three distinct return strokes and fades within 400 ms",()=>{
    expect(flashEnvelope(-.1)).toBe(0);
    expect(flashEnvelope(0)).toBe(1);
    const samples=Array.from({length:401},(_,i)=>flashEnvelope(i/1000));
    const peaks=samples.filter((v,i)=>v>.65 && v>samples[i-1] && v>samples[i+1]);
    expect(peaks).toHaveLength(3);
    for(const ms of [60,140,240])expect(samples[ms]).toBeLessThan(.1);
    expect(samples[400]).toBe(0);
    expect(flashEnvelope(.52)).toBe(0);
  });

  it("delays thunder once, tolerates locked audio and clears on world change",()=>{
    const storm=new MordorStorm(), thunder=vi.fn();
    const {x,z,time}=mordorStrike(2204,0);
    const tick=(t:number,active=true)=>storm.update(active?2204:undefined,time+t,
      {x:x+343,y:(200+1460)/2,z},{x,z},1,new Color(),()=>200,thunder);
    tick(0);
    tick(.9);
    expect(thunder).not.toHaveBeenCalled();
    tick(1.01);
    tick(1.02);
    expect(thunder).toHaveBeenCalledExactlyOnceWith(343);
    expect(()=>new SpatialAudio().thunder(343)).not.toThrow();
    tick(1.1,false);
    expect(storm.group.visible).toBe(false);
  });
});

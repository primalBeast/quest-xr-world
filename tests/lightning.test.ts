import { expect, it } from "vitest";
import { Lightning } from "../src/client/lightning.ts";
import { mordorStrike, strikeRandom } from "../src/shared/mordor.ts";

it("replays seeded channels in the same buffers, including the occasional crawling web",()=>{
  const lightning=new Lightning();
  const {geometry,material}=lightning.bolt;
  const positions=geometry.attributes.position;
  const profile=geometry.attributes.profile;
  const vertices=positions.array, indices=geometry.index!.array;
  const strike=(index:number)=>{
    const {x,z,shape}=mordorStrike(75,index);
    lightning.strike({x,y:1460,z},true,strikeRandom(shape,index),860);
    expect(geometry.attributes.position.array).toBe(vertices);
    expect(geometry.index!.array).toBe(indices);
    expect(lightning.bolt.material).toBe(material);
    expect(vertices.every(Number.isFinite)).toBe(true);
    return geometry.drawRange.count/3;
  };
  expect(strike(2)).toBe(300);
  const web=vertices.slice();
  expect(Math.max(...indices)).toBe(positions.count-1);
  expect(profile.getW(positions.count-1)).toBeGreaterThan(.18);
  expect(strike(12)).toBe(248);
  expect(positions.getX(32)).not.toBe(web[32*13]);
  for(let i=2;i<=128;i+=2)expect(positions.getY(i)).toBeLessThan(positions.getY(i-2));
  const fork=130,tip=fork+16;
  expect(profile.getY(fork)).toBeLessThan(profile.getY(0));
  expect(profile.getY(tip)).toBeLessThan(profile.getY(fork));
  expect(profile.getZ(tip)).toBe(0);
  expect(strike(2)).toBe(300);
  expect(vertices).toEqual(web);
  lightning.illuminate(.16,.72);
  expect(material.uniforms.age.value).toBe(.16);
  expect(vertices).toEqual(web);
});

it("branches six times with three secondary forks and reveals spiders on about a third of strikes",()=>{
  const lightning=new Lightning();
  const {geometry}=lightning.bolt;
  const {profile,position}=geometry.attributes;
  let spiders=0;
  for(let i=0;i<300;i++){
    const {x,z,shape}=mordorStrike(75,i);
    lightning.strike({x,y:1460,z},true,strikeRandom(shape,i),860);
    if(geometry.drawRange.count===900)spiders++;
  }
  expect(spiders).toBeGreaterThan(75);
  expect(spiders).toBeLessThan(125);
  let root=130;
  for(const segments of [8,4,8,8,4,8,8,4,8]){
    const tip=root+2*segments;
    expect(profile.getZ(root)).toBeGreaterThan(.75);
    expect(profile.getZ(tip)).toBe(0);
    expect(profile.getY(tip)).toBeLessThan(profile.getY(root));
    expect(position.getY(tip)).toBeLessThan(position.getY(root));
    root=tip+2;
  }
});

import {expect,it} from "vitest";
import {groundCrossing,placementAt} from "../src/client/placement.ts";

it("keeps the exact terrain hit unless the player opts into snapping",()=>{
  const hit={x:-2.4567,y:8.345,z:155.728};
  expect(placementAt(hit,false,()=>0)).toEqual(hit);
  expect(placementAt(hit,true,(x,z)=>x+z)).toEqual({x:-2,z:156,y:154});
});

it("refines a shallow VR ray against a slope to sub-millimetre accuracy",()=>{
  const hit=groundCrossing(-5,2,0,.8,-.6,0,(x)=>.25*(x+5));
  expect(hit?.distance).toBeCloseTo(2.5,3);
  expect(hit?.x).toBeCloseTo(-3,3);
  expect(hit?.y).toBeCloseTo(.5,3);
});

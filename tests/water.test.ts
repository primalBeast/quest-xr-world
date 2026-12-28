import { expect, it, onTestFinished, vi } from "vitest";
import { createDome, skyRadiance } from "../src/client/skyDome.ts";
import { makeOceanMaterial } from "../src/client/waterMaterial.ts";

it("reflects the same sky, including changes made after ocean creation", () => {
  const {dome,uniforms:u}=createDome();
  const sea=makeOceanMaterial(dome.material);
  expect(sea.fragmentShader).toContain(skyRadiance);
  expect(sea.fragmentShader).toContain("reflect(-eye,normal)");
  for(const [key,value] of Object.entries(u)) expect(sea.uniforms[key]).toBe(value);
  u.cover.value=.94;
  expect(sea.uniforms.cover.value).toBe(.94);
});

// At 50 ms per step the specified 0.52–0.91 s duration permits 10–18 lit frames.
it.each([[0, 10], [.5, 14], [.999, 18]])("sends a finite meteor and stops at dawn (random %f)", (random, frames)=>{
  const draw = vi.spyOn(Math, "random").mockReturnValue(random);
  onTestFinished(() => { draw.mockRestore(); });
  const {meteor,uniforms:u}=createDome();
  u.sunDir.value.set(0,-1,0);
  let lit=0;
  for(let i=0;i<400;i++){
    meteor(.05);
    if(u.meteorPower.value>0){
      lit++;
      expect(u.meteorHead.value.length()).toBeCloseTo(1);
      expect(u.meteorHead.value.dot(u.meteorAxis.value)).toBeCloseTo(0);
    }
  }
  expect(lit).toBe(frames);
  u.sunDir.value.y=1;
  meteor(.05);
  expect(u.meteorPower.value).toBe(0);
});

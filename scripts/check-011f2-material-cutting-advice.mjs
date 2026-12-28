import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const load=(relative,requireFn=()=>{throw Error('Unexpected import')})=>{
  const source=fs.readFileSync(new URL(relative,import.meta.url),'utf8');
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  vm.runInNewContext(compiled,{exports,require:requireFn,Number,Math,Object,Array,String});
  return exports;
};
const feeds=load('../src/lib/feedsSpeeds.ts');
const materials=load('../src/lib/materialContext.ts',name=>{
  assert.equal(name,'svelte/store');
  return {writable:()=>({})};
});

for(const [material,profile] of Object.entries(materials.materialProfiles)){
  assert.ok(profile.cuttingSpeedMMin>0,`${material} has a positive cutting speed`);
  assert.ok(profile.chipLoadFactor>0&&profile.chipLoadFactor<=1,`${material} chip-load factor is bounded`);
  const tool={diameterMm:6,flutes:2,chipLoadMm:0.05};
  const result=feeds.calculateFeedsSpeeds({toolDiameterMm:tool.diameterMm,cuttingSpeedMMin:profile.cuttingSpeedMMin,flutes:tool.flutes,chipLoadMm:tool.chipLoadMm*profile.chipLoadFactor});
  const expectedRpm=profile.cuttingSpeedMMin*1000/(Math.PI*tool.diameterMm);
  assert.ok(Math.abs(result.spindleRpm-expectedRpm)<1e-10);
  assert.ok(Math.abs(result.feedMmMin-expectedRpm*tool.flutes*tool.chipLoadMm*profile.chipLoadFactor)<1e-10);
}

assert.equal(materials.materialProfiles['wood-mdf'].cuttingSpeedMMin,250);
assert.equal(materials.materialProfiles.aluminium.chipLoadFactor,0.65);
assert.throws(()=>feeds.calculateFeedsSpeeds({toolDiameterMm:0,cuttingSpeedMMin:120,flutes:2,chipLoadMm:0.05}),/Alle Eingaben müssen größer als 0 sein/);
assert.throws(()=>feeds.calculateFeedsSpeeds({toolDiameterMm:6,cuttingSpeedMMin:120,flutes:2,chipLoadMm:NaN}),/Alle Eingaben müssen größer als 0 sein/);

console.log('PASS 011-F2: shared material profiles, chip-load factor and deterministic feeds/speeds arithmetic');

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../src/lib/toolTypes.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const toolTypes={};
vm.runInNewContext(compiled,{exports:toolTypes});

const validKinds=['drill','end-mill','fiber-cutter','ball-nose','face-mill','v-bit'];
for(const kind of validKinds)assert.equal(toolTypes.isMillingTool(toolTypes.createMillingTool(kind,`tool-${kind}`)),true,`${kind} complete record validates`);

const endMill=toolTypes.createMillingTool('end-mill','end-mill');
const drill=toolTypes.createMillingTool('drill','drill');
const faceMill=toolTypes.createMillingTool('face-mill','face-mill');
const vBit=toolTypes.createMillingTool('v-bit','v-bit');
const invalid=[
  null,undefined,{}, {...endMill,id:4}, {...endMill,kind:'unknown'},
  {...endMill,diameterMm:0}, {...endMill,diameterMm:NaN}, {...endMill,flutes:0},
  {...endMill,chipLoadMm:Infinity}, {...endMill,stickoutMm:0},
  {...endMill,holderDiameterMm:endMill.diameterMm-0.1},
  {...endMill,cuttingLengthMm:endMill.stickoutMm+1}, {...endMill,shaftDiameterMm:0},
  {...drill,pointAngleDeg:180}, {...drill,shaftDiameterMm:drill.diameterMm-0.1},
  {...faceMill,maxDepthOfCutMm:0}, {...vBit,tipDiameterMm:vBit.maxDiameterMm+1}
];
for(const value of invalid)assert.equal(toolTypes.isMillingTool(value),false,'invalid or incomplete library records fail closed');

const migrated=toolTypes.migrateMillingTool({id:'older',name:'Older end mill',kind:'end-mill',diameterMm:4,flutes:2,chipLoadMm:0.04});
assert.ok(migrated);
assert.equal(toolTypes.isMillingTool(migrated),true,'supported legacy records migrate to a valid complete record');
assert.equal(toolTypes.migrateMillingTool({id:'broken',name:'Broken',kind:'end-mill',diameterMm:0,flutes:2,chipLoadMm:0.04}),null);

console.log('PASS 011-F1: production tool record validation, tool-specific geometry and legacy migration');

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const root=process.cwd();
const removedModules=[
  'StepAdvisorPanel.svelte','stepManufacturingFeatureInventory.ts','stepFeatureClassification.ts',
  'stepAdvisorGeometryPipeline.ts','stepAdvisorFeatureOverview.ts','advisorStepFeasibility.ts',
  'stepToolMatching.ts','stepCuttingAdvice.ts','stepOperationProposals.ts','stepProposalReview.ts',
  'stepAdvisorInspector.ts','stepAdvisorMessages.ts','stepAdvisorViewportSelection.ts','stepAdvisorDisclosure.ts'
];
const removedStems=removedModules.map(file=>file.replace(/\.svelte$|\.ts$/,''));
for(const file of removedModules)assert.equal(fs.existsSync(path.join(root,'src/lib',file)),false,`${file} is removed`);

function filesUnder(directory){
  if(!fs.existsSync(directory))return[];
  return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
    const full=path.join(directory,entry.name);
    if(entry.isDirectory())return filesUnder(full);
    return /\.(?:ts|svelte|mjs|json|yml|yaml)$/.test(entry.name)?[full]:[];
  });
}
const productionFiles=[...filesUnder(path.join(root,'src')), ...filesUnder(path.join(root,'src-tauri/src'))];
for(const file of productionFiles){
  const text=fs.readFileSync(file,'utf8');
  for(const stem of removedStems)assert.doesNotMatch(text,new RegExp(`(?:from\\s*['\"][^'\"]*${stem}|import\\s*\\(\\s*['\"][^'\"]*${stem}|\\b${stem}\\b)`),`${path.relative(root,file)} has no reference to removed ${stem}`);
}

const app=fs.readFileSync(path.join(root,'src/App.svelte'),'utf8');
const view=fs.readFileSync(path.join(root,'src/lib/GeometryView.svelte'),'utf8');
assert.doesNotMatch(app,/StepAdvisorPanel|screenStepFeasibility|buildStepAdvisorGeometryPipeline|buildStepAdvisorFeatureOverview|matchStepTools|adviseStepCuttingData|proposeStepOperations|reviewStepProposals|advisorViewportSelection|toggleAdvisorViewportFeature|advisorFaceIds|stepAdvisorViewportSelection/);
assert.doesNotMatch(view,/advisorFaceIds|advisorFaceSet|step-advisor-highlight|selectedAdvisorFaceIds/);

const requiredFiles=[
  'src/lib/stepManufacturingFeatures.ts','src/lib/stepHoleRecognition.ts','src/lib/stepContourTargets.ts',
  'src/lib/stepPocketOperation.ts','src/lib/stepSideFaceContour.ts','src/lib/stepDrillOperation.ts',
  'src/lib/threeDSurfaceTargetState.ts','src/lib/operationAdvisory.ts','src/lib/OperationAdvisor.svelte',
  'src/lib/cuttingEngagementRecommendation.ts','src/lib/assignedToolContext.ts',
  'src/lib/advisorToolLibrary.ts','src/lib/advisorToolLibraryInit.ts','src/lib/toolTypes.ts',
  'src/lib/materialContext.ts','src/lib/feedsSpeeds.ts','src/lib/chipThicknessAdvisory.ts',
  'src/lib/engagementTransfer.ts','src/lib/stepManufacturingFeatures.ts',
  'src/lib/stepContourOperation.ts','src/lib/contourDepth.ts',
  'src/lib/FeedsSpeedsCalculatorCore.svelte','src/lib/FeedsSpeedsCalculator.svelte',
  'src/lib/projectPersistence.ts','src/lib/jobPreflight.ts','src/lib/jobGcode.ts',
  'src-tauri/native/occt_bridge.cpp','src-tauri/src/occt.rs',
  'src-tauri/tests/fixtures/011g4d1-native-reference.step'
];
for(const file of requiredFiles)assert.equal(fs.existsSync(path.join(root,file)),true,`${file} remains present`);
assert.match(fs.readFileSync(path.join(root,'src/lib/GeometryView.svelte'),'utf8'),/buildOrientedStepManufacturingFeatureSource/);
assert.match(fs.readFileSync(path.join(root,'src/lib/stepContourTargets.ts'),'utf8'),/stepManufacturingFeatures/);
assert.match(fs.readFileSync(path.join(root,'src/lib/stepContourOperation.ts'),'utf8'),/stepContourTargets/);
assert.match(fs.readFileSync(path.join(root,'src/lib/stepPocketOperation.ts'),'utf8'),/stepManufacturingFeatures/);
assert.match(fs.readFileSync(path.join(root,'src/lib/stepDrillOperation.ts'),'utf8'),/stepManufacturingFeatures/);
assert.match(app,/<OperationAdvisor/);
assert.match(app,/<JobPreflightPanel/);
assert.match(fs.readFileSync(path.join(root,'src/lib/FeedsSpeedsCalculatorCore.svelte'),'utf8'),/resolveAssignedTool\(/);

const packageJson=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const requiredGates=['011r6','011r2','011r3','011r4','011r5b','011r5b-a2','011e5e','011e5f','011g4b','011g4c2','011g4c3','011g4d1','011g4d2','011f1','011f2'];
for(const gate of requiredGates)assert.ok(packageJson.scripts[`check:${gate}`],`package script check:${gate} exists`);
const ci=fs.readFileSync(path.join(root,'.github/workflows/ci.yml'),'utf8');
for(const gate of requiredGates)assert.match(ci,new RegExp(`pnpm check:${gate.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:\\s|$)`),`CI runs check:${gate}`);
for(const match of ci.matchAll(/\bpnpm (check:[\w:-]+)/g))assert.ok(packageJson.scripts[match[1]],`CI package script ${match[1]} exists`);
for(const match of ci.matchAll(/\bnode (scripts\/[^\s]+)/g))assert.equal(fs.existsSync(path.join(root,match[1])),true,`CI script ${match[1]} exists`);
for(const command of Object.values(packageJson.scripts)){
  for(const match of command.matchAll(/\bnode (scripts\/[^\s]+)/g))assert.equal(fs.existsSync(path.join(root,match[1])),true,`package script target ${match[1]} exists`);
}

for(const file of filesUnder(path.join(root,'scripts'))){
  if(path.basename(file)==='check-011r6-legacy-advisor-cleanup.mjs')continue;
  const source=fs.readFileSync(file,'utf8');
  for(const stem of removedStems)assert.doesNotMatch(source,new RegExp(`(?:from\\s*['\"][^'\"]*${stem}|import\\s*\\(\\s*['\"][^'\"]*${stem})`),`${path.relative(root,file)} does not import removed ${stem}`);
}

const vite=await createServer({configFile:false,plugins:[svelte()],logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
try{
  const {buildOrientedStepManufacturingFeatureSource}=await vite.ssrLoadModule('/src/lib/stepManufacturingFeatures.ts');
  const {recognizeStepHoles}=await vite.ssrLoadModule('/src/lib/stepHoleRecognition.ts');
  const {buildStepPocketCandidates}=await vite.ssrLoadModule('/src/lib/stepPocketOperation.ts');
  const circle=(edgeId,z,radiusMm)=>({edgeId,kind:'circle',orientation:'forward',start:[17,5,z],end:[17,5,z],closed:true,degenerated:false,center:[15,5,z],axisDirection:[0,0,1],radiusMm});
  const line=edgeId=>({edgeId,kind:'line',orientation:'forward',start:[0,0,0],end:[1,0,0],closed:false,degenerated:false,center:null,axisDirection:null,radiusMm:null});
  const summary={kind:'step',status:'ready',fileName:'r6-production-reference.step',brep:{nativeBrep:true,faces:2,edges:11,
    manufacturingFaces:[
      {faceId:0,kind:'cylinder',orientation:'forward',axisOrigin:[15,5,0],axisDirection:[0,0,1],radiusMm:2},
      {faceId:1,kind:'cylinder',orientation:'forward',axisOrigin:[22,5,0],axisDirection:[0,0,1],radiusMm:1.5}
    ],
    manufacturingEdges:[...Array.from({length:9},(_,id)=>line(id)),circle(9,0,2),circle(10,8,2)],
    manufacturingWires:[
      {wireId:0,faceId:0,orientation:'forward',closed:true,edgeIds:[9]},
      {wireId:1,faceId:0,orientation:'forward',closed:true,edgeIds:[10]},
      {wireId:2,faceId:1,orientation:'forward',closed:true,edgeIds:[8]}
    ]
  }};
  const before=JSON.stringify(summary);
  const produced=buildOrientedStepManufacturingFeatureSource(summary,{rotationXDeg:0,rotationYDeg:0,rotationZDeg:0});
  assert.equal(produced.ok,true,produced.errors?.join('; '));
  const recognized=recognizeStepHoles(produced.source);
  assert.deepEqual(recognized.holes.map(hole=>hole.featureId),['step-hole-face-0']);
  assert.deepEqual(recognized.holes[0].faceIds,[0]);
  assert.deepEqual(recognized.holes[0].boundaryEdgeIds,[9,10]);
  assert.equal(recognized.holes[0].diameterMm,4);
  assert.equal(recognized.holes[0].depthMm,8);
  assert.deepEqual(recognized.rejectedCylinderFaceIds,[1]);
  assert.equal(JSON.stringify(summary),before,'productive STEP feature source and hole recognition do not mutate native inputs');
  const malformed=structuredClone(summary);
  malformed.brep.manufacturingEdges[10].radiusMm=null;
  assert.equal(buildOrientedStepManufacturingFeatureSource(malformed,{rotationXDeg:0,rotationYDeg:0,rotationZDeg:0}).ok,false,'invalid native circle evidence fails closed');
  const gappedPocket={kind:'step',status:'ready',fileName:'r6-pocket-selection.step',brep:{nativeBrep:true,faces:1,edges:4,
    manufacturingFaces:[{faceId:0,kind:'plane',orientation:'forward',origin:[0,0,0],normal:[0,0,1]}],
    manufacturingEdges:[
      {edgeId:0,kind:'line',orientation:'forward',start:[0,0,0],end:[10,0,0],closed:false,degenerated:false},
      {edgeId:1,kind:'line',orientation:'forward',start:[10,0,0],end:[10,10,0],closed:false,degenerated:false},
      {edgeId:2,kind:'line',orientation:'forward',start:[10,10,0],end:[0,10,0],closed:false,degenerated:false},
      {edgeId:3,kind:'line',orientation:'forward',start:[0,10,0],end:[0,0.01,0],closed:false,degenerated:false}
    ],
    manufacturingWires:[{wireId:0,faceId:0,orientation:'forward',closed:true,edgeIds:[0,1,2,3],outer:true}]
  }};
  assert.ok(buildStepPocketCandidates(gappedPocket,{rotationXDeg:0,rotationYDeg:0,rotationZDeg:0}).some(candidate=>candidate.faceId===0),
    'production pocket candidate eligibility tolerates the same small endpoint gap as before');
  console.log('PASS 011-R6: production STEP source preserves face/edge identity and conservative hole recognition');
}finally{await vite.close();}

const contourSource=fs.readFileSync(path.join(root,'src/lib/stepContourOperation.ts'),'utf8');
const pocketSource=fs.readFileSync(path.join(root,'src/lib/stepPocketOperation.ts'),'utf8');
const drillSource=fs.readFileSync(path.join(root,'src/lib/stepDrillOperation.ts'),'utf8');
assert.match(contourSource,/operation\.stepWireId==null/);
assert.match(pocketSource,/operation\.stepFaceId==null/);
assert.match(drillSource,/stepHoleFeatureIds/);

console.log(`PASS 011-R6: ${removedModules.length} obsolete modules absent; production geometry, operation, advisor, Preflight, NC, native reference and CI contracts retained`);

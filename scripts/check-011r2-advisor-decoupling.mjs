import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const app = fs.readFileSync('src/App.svelte', 'utf8');
const viewSource = fs.readFileSync('src/lib/GeometryView.svelte', 'utf8');
const preflightSource = fs.readFileSync('src/lib/jobPreflight.ts', 'utf8');
const gcodeSource = fs.readFileSync('src/lib/jobGcode.ts', 'utf8');
const toolSource = fs.readFileSync('src/lib/FeedsSpeedsCalculatorCore.svelte', 'utf8');
const sharedStepSource = fs.readFileSync('src/lib/stepManufacturingFeatures.ts', 'utf8');
const materialsSource = fs.readFileSync('src/lib/materialContext.ts', 'utf8');
const feedsSource = fs.readFileSync('src/lib/feedsSpeeds.ts', 'utf8');
const engagementSource = fs.readFileSync('src/lib/cuttingEngagementRecommendation.ts', 'utf8');
const chipSource = fs.readFileSync('src/lib/chipThicknessAdvisory.ts', 'utf8');
const toolTypesSource = fs.readFileSync('src/lib/toolTypes.ts', 'utf8');

assert.doesNotMatch(app, /StepAdvisorPanel|screenStepFeasibility|buildStepAdvisorGeometryPipeline|buildStepAdvisorFeatureOverview|matchStepTools|adviseStepCuttingData|proposeStepOperations|reviewStepProposals/);
assert.doesNotMatch(app, /advisorViewportSelection|toggleAdvisorViewportFeature|advisorFaceIds|stepAdvisorViewportSelection/);
assert.match(app, /validateJob\(\{summary:importSummary[^\n]*operations:operationsProject\.operations/);
assert.match(app, /<JobPreflightPanel result=\{jobPreflight\}/);
assert.match(app, /activeStep==='Prüfen'\}\{#if importSummary\}/);
assert.match(app, /<JobPreflightPanel result=\{jobPreflight\} summary=\{importSummary\}/);
assert.doesNotMatch(viewSource, /advisorFaceIds|advisorFaceSet|step-advisor-highlight|selectedAdvisorFaceIds/);
assert.match(viewSource, /class:selected-face=\{stepFaceSelected\(triangle\.faceId\)\|\|selectedFaceIds\.includes\(triangle\.faceId\)\}/);
assert.match(viewSource, /class="toolpath-preview"/);
assert.match(viewSource, /buildOrientedStepManufacturingFeatureSource/);
assert.match(preflightSource, /const level:JobPreflightLevel=opErrors\.length\?'fail':opWarnings\.length\?'warn':'pass'/);
assert.match(gcodeSource, /if\(preflight\.level==='fail'\)return\{ok:false/);
assert.match(toolSource, /calculateFeedsSpeeds/);
assert.match(toolSource, /recommendCuttingEngagement/);
assert.match(toolSource, /machineRigidity/);
assert.match(materialsSource, /materialProfiles/);
assert.match(feedsSource, /export function calculateFeedsSpeeds/);
assert.match(engagementSource, /export function recommendCuttingEngagement/);
assert.match(chipSource, /export function assessChipThickness/);
assert.match(toolTypesSource, /export type MillingTool =/);
for (const legacy of [
  'src/lib/StepAdvisorPanel.svelte',
  'src/lib/stepManufacturingFeatureInventory.ts',
  'src/lib/stepFeatureClassification.ts',
  'src/lib/stepAdvisorGeometryPipeline.ts',
  'src/lib/stepAdvisorFeatureOverview.ts',
  'src/lib/advisorStepFeasibility.ts',
  'src/lib/stepToolMatching.ts',
  'src/lib/stepCuttingAdvice.ts',
  'src/lib/stepOperationProposals.ts',
  'src/lib/stepProposalReview.ts',
  'src/lib/stepAdvisorInspector.ts',
  'src/lib/stepAdvisorMessages.ts',
  'src/lib/stepAdvisorViewportSelection.ts',
  'src/lib/stepAdvisorDisclosure.ts'
]) {
  assert.equal(fs.existsSync(legacy), false, `${legacy} is not part of the active architecture`);
}

const vite = await createServer({
  configFile: false, plugins: [svelte()], logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }
});

try {
  const { render } = await vite.ssrLoadModule('svelte/server');
  const { default: JobPreflightPanel } = await vite.ssrLoadModule('/src/lib/JobPreflightPanel.svelte');
  const { default: GeometryView } = await vite.ssrLoadModule('/src/lib/GeometryView.svelte');
  const preflight = {
    level: 'warn', operations: [{ id: 'op-1', index: 1, kind: 'contour', label: 'Kontur', detail: '3 mm tief', canonical: '1 Werkzeugbahn', level: 'warn', errors: [], warnings: ['Manuell prüfen'], toolAssembly: null, fixtureCollision: null, machineEnvelope: null, spindleHead: null, toolpath: null }],
    enabledCount: 1, toolChanges: 0, errors: [], warnings: ['Manuell prüfen'], stockSimulation: null
  };
  const preflightHtml = render(JobPreflightPanel, { props: { result: preflight } }).body;
  assert.match(preflightHtml, /<strong[^>]*>WARN<\/strong>/);
  assert.match(preflightHtml, /Manuell prüfen/);
  assert.doesNotMatch(preflightHtml, /advisor-feature-card|Werkzeugkandidat|Bedingter Operationsvorschlag/);

  const summary = {
    kind: 'step', fileName: 'r2-check.step', backend: 'test', status: 'ready', entities: {},
    brep: { backend: 'test', nativeBrep: true, faces: 1, edges: 0, vertices: 3, solids: 1,
      surfaceTypes: [], cylinderRadiiMm: [], displayTriangles: 1,
      displayVertices: [0,0,0, 10,0,0, 0,10,0], displayFaceIds: [0], displayEdges: [[]],
      manufacturingFaces: [], manufacturingEdges: [], manufacturingWires: [], note: '' }
  };
  const viewHtml = render(GeometryView, { props: {
    summary, stock: { width: 20, height: 20, thickness: 5, offsetX: 0, offsetY: 0, offsetZ: 0 }, stockMode: 'manual',
    placement: { horizontal: 'center', vertical: 'center', offsetX: 0, offsetY: 0, offsetZ: 0 },
    orientation: { rotationXDeg: 0, rotationYDeg: 0, rotationZDeg: 0 }, wcs: { x: 'center', y: 'center', z: 'top' },
    selectedFaceIds: [0]
  } }).body;
  assert.match(viewHtml, /class="step-face[^\"]*selected-face/);
  assert.doesNotMatch(viewHtml, /step-advisor-highlight|data-native-face-id=/);
  console.log('PASS 011-R2: rendered Preflight and regular CAM face selection remain; active Advisor wiring/highlights are absent');
} finally {
  await vite.close();
}

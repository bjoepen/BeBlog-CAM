import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const vite = await createServer({
  configFile: false,
  plugins: [svelte()],
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }
});

try {
  const { render } = await vite.ssrLoadModule('svelte/server');
  const { default: OperationAdvisor } = await vite.ssrLoadModule('/src/lib/OperationAdvisor.svelte');
  const { defaultPocketOperation } = await vite.ssrLoadModule('/src/lib/types.ts');
  const { recommendCuttingEngagement } = await vite.ssrLoadModule('/src/lib/cuttingEngagementRecommendation.ts');
  const app = fs.readFileSync('src/App.svelte', 'utf8');
  const wrapper = fs.readFileSync('src/lib/FeedsSpeedsCalculator.svelte', 'utf8');
  const calculator = fs.readFileSync('src/lib/FeedsSpeedsCalculatorCore.svelte', 'utf8');
  const advisorSource = fs.readFileSync('src/lib/OperationAdvisor.svelte', 'utf8');

  const operation = {
    ...defaultPocketOperation,
    id: 'r4-pocket-step',
    tool: { ...defaultPocketOperation.tool, kind: 'end-mill', diameterMm: 3, cuttingLengthMm: 12 },
    entry: 'plunge'
  };
  const material = 'steel';
  const machineRigidity = 'medium';
  const recommendation = recommendCuttingEngagement({
    material,
    machineRigidity,
    operation: 'pocket',
    toolKind: operation.tool.kind,
    diameterMm: operation.tool.diameterMm,
    cuttingLengthMm: operation.tool.cuttingLengthMm
  });
  assert.equal(recommendation.status, 'advisory');
  assert.ok(recommendation.axial && recommendation.radial);

  const renderAdvisor = (nextOperation = operation, extraProps = {}) =>
    render(OperationAdvisor, { props: { operation: nextOperation, material, machineRigidity, ...extraProps } }).body;
  const fullAdvice = renderAdvisor({ ...operation, stepDownMm: 3, stepoverPercent: 40 });
  assert.match(fullAdvice, /<details class="operation-advisor(?:\s|\")/);
  assert.doesNotMatch(fullAdvice, /<details class="operation-advisor[^\"]*\sopen/);
  assert.match(fullAdvice, /2 Hinweise/);
  assert.match(fullAdvice, /data-advisory-id="pocket-axial-stepdown-outside-range"/);
  assert.match(fullAdvice, /data-advisory-id="pocket-radial-stepover-outside-range"/);
  assert.match(fullAdvice, /mm/);
  console.log('PASS 011-R4: rendered STEP pocket context shows closed Advisor with axial and radial hints');

  const withinRange = {
    ...operation,
    stepDownMm: recommendation.axial.preferredMm,
    stepoverPercent: recommendation.radial.preferredMm / operation.tool.diameterMm * 100
  };
  const noAdvice = html => assert.doesNotMatch(html, /operation-advisor|pocket-(?:axial|radial)-/,
    'no-hint result hides the complete component');
  noAdvice(renderAdvisor(withinRange));
  const axialOnly = renderAdvisor({ ...withinRange, stepDownMm: recommendation.axial.maxMm + 0.1 });
  assert.match(axialOnly, /pocket-axial-stepdown-outside-range/);
  assert.doesNotMatch(axialOnly, /pocket-radial-stepover-outside-range/);
  const radialOnly = renderAdvisor({ ...withinRange, stepoverPercent: 40 });
  assert.match(radialOnly, /pocket-radial-stepover-outside-range/);
  assert.doesNotMatch(radialOnly, /pocket-axial-stepdown-outside-range/);
  const rigiditySensitive = { ...withinRange, stepDownMm: 0.25, stepoverPercent: 12 };
  assert.match(renderAdvisor(rigiditySensitive, { machineRigidity: 'medium' }), /pocket-radial-stepover-outside-range/);
  noAdvice(renderAdvisor(rigiditySensitive, { machineRigidity: 'rigid' }));
  assert.match(renderAdvisor(rigiditySensitive, { material: 'steel' }), /pocket-radial-stepover-outside-range/);
  noAdvice(renderAdvisor(rigiditySensitive, { material: 'aluminium' }));
  noAdvice(renderAdvisor({ ...withinRange, tool: { ...withinRange.tool, cuttingLengthMm: null } }));
  console.log('PASS 011-R4: empty results are hidden; axial and radial hints update independently from operation values');

  const stepPocket = { ...withinRange, id: 'r4-step-pocket' };
  const dxfPocket = { ...withinRange, id: 'r4-dxf-pocket' };
  assert.equal(renderAdvisor(stepPocket), renderAdvisor(dxfPocket), 'format-equivalent operation context renders identically');
  noAdvice(renderAdvisor({ ...withinRange, entry: 'helix', stepDownMm: recommendation.axial.maxMm + 1 }));
  noAdvice(renderAdvisor({ ...withinRange, tool: { ...withinRange.tool, kind: undefined } }));
  noAdvice(renderAdvisor(withinRange, { material: null }));
  noAdvice(renderAdvisor(withinRange, { machineRigidity: null }));
  console.log('PASS 011-R4: STEP/DXF-equivalent inputs match; helix depth and missing context do not create advice');

  const before = JSON.stringify(operation);
  renderAdvisor({ ...operation, stepDownMm: 3, stepoverPercent: 40 });
  assert.equal(JSON.stringify(operation), before, 'rendering does not modify the active operation');
  assert.match(app, /<OperationAdvisor operation=\{operation\} material=\{\$stockMaterial\} \{machineRigidity\}\/\>/);
  assert.match(app, /\{#if operation\.kind==='pocket'\}\{#key operation\.id\}<OperationAdvisor/);
  assert.match(app, /<FeedsSpeedsCalculator bind:machineRigidity/);
  assert.match(wrapper, /export let machineRigidity:MachineRigidity='light'/);
  assert.match(wrapper, /bind:machineRigidity/);
  assert.match(calculator, /export let machineRigidity:'light'\|'medium'\|'rigid'='light'/);
  assert.match(calculator, /aria-label="Maschinensteifigkeit"/);
  assert.match(calculator, /bind:value=\{machineRigidity\}/);
  assert.doesNotMatch(advisorSource, /ImportSummary|sourceFormat|ImportKind/);
  assert.match(advisorSource, /<details class="operation-advisor">/);
  assert.doesNotMatch(advisorSource, /open\s*=/);
  console.log('PASS 011-R4: active operation, stock material and shared calculator rigidity feed the optional advisor without mutation');

  for (const [file, pattern] of [
    ['src/lib/jobPreflight.ts', /operationAdvisory|evaluateOperationAdvisory/],
    ['src/lib/jobGcode.ts', /operationAdvisory|evaluateOperationAdvisory/]
  ]) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), pattern, `${file} stays independent`);
  assert.doesNotMatch(app, /evaluateOperationAdvisory|buildActiveCanonicalToolpath\([^\n]*operationAdvisory/);
  console.log('PASS 011-R4: Preflight and G-code remain independent from advice');
} finally {
  await vite.close();
}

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
  const { evaluateOperationAdvisory } = await vite.ssrLoadModule('/src/lib/operationAdvisory.ts');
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
  const contextFor = (nextOperation, nextMaterial = material, nextRigidity = machineRigidity) => ({
    operationKind: nextOperation.kind,
    material: nextMaterial,
    machineRigidity: nextRigidity,
    tool: {
      kind: nextOperation.tool.kind ?? null,
      diameterMm: nextOperation.tool.diameterMm ?? null,
      cuttingLengthMm: nextOperation.tool.cuttingLengthMm ?? null
    },
    parameters: {
      stepDownMm: nextOperation.stepDownMm,
      stepoverPercent: nextOperation.stepoverPercent,
      spindleRpm: nextOperation.spindleRpm,
      feedMmMin: nextOperation.feedMmMin,
      plungeMmMin: nextOperation.plungeMmMin,
      entry: nextOperation.entry
    }
  });
  const hintsFor = (nextOperation, nextMaterial, nextRigidity) =>
    evaluateOperationAdvisory(contextFor(nextOperation, nextMaterial, nextRigidity));
  const renderHint = hint => render(OperationAdvisor, {
    props: { hint, toolDiameterMm: operation.tool.diameterMm }
  }).body;
  const renderHints = hints => hints.map(renderHint).join('');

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

  const outsideBoth = {
    ...operation,
    stepDownMm: recommendation.axial.maxMm + 0.1,
    stepoverPercent: 40
  };
  const fullAdvice = renderHints(hintsFor(outsideBoth));
  assert.match(fullAdvice, /data-advisory-id="pocket-axial-stepdown-outside-range"/);
  assert.match(fullAdvice, /Geringere Zustellung je Z-Pass empfohlen\./);
  assert.match(fullAdvice, /Richtbereich: [\d,.]+–[\d,.]+ mm/);
  assert.match(fullAdvice, /data-advisory-id="pocket-radial-stepover-outside-range"/);
  assert.match(fullAdvice, /Geringeren Bahnabstand prüfen\./);
  assert.match(fullAdvice, /Orientierungsbereich: [\d,.]+–[\d,.]+ %/);
  assert.match(fullAdvice, /Der tatsächliche radiale Eingriff \(ae\) kann abweichen\./);
  assert.doesNotMatch(fullAdvice, /<details|Advisor</);
  console.log('PASS 011-R4a: rendered hints use parameter-specific, directional German wording and matching units');

  const withinRange = {
    ...operation,
    stepDownMm: recommendation.axial.preferredMm,
    stepoverPercent: recommendation.radial.preferredMm / operation.tool.diameterMm * 100
  };
  assert.equal(renderHints(hintsFor(withinRange)), '', 'no advisory need renders no parameter note');
  const axialAbove = hintsFor({ ...withinRange, stepDownMm: recommendation.axial.maxMm + 0.1 });
  const axialBelow = hintsFor({ ...withinRange, stepDownMm: recommendation.axial.minMm / 2 });
  assert.match(renderHints(axialAbove), /Geringere Zustellung je Z-Pass empfohlen\./);
  assert.match(renderHints(axialBelow), /Zustellung je Z-Pass liegt unter dem Richtbereich\./);
  const radialAbove = hintsFor({ ...withinRange, stepoverPercent: 40 });
  const radialBelow = hintsFor({ ...withinRange, stepoverPercent: recommendation.radial.minMm / operation.tool.diameterMm * 50 });
  assert.match(renderHints(radialAbove), /Geringeren Bahnabstand prüfen\./);
  assert.match(renderHints(radialBelow), /Bahnabstand liegt unter dem Orientierungsbereich\./);
  console.log('PASS 011-R4a: above and below deviations come from the advisory evaluation for each parameter');

  const radialAtThree = renderHint(radialAbove.find(hint => hint.parameter === 'stepoverPercent'));
  assert.match(radialAtThree, /Orientierungsbereich: 4,7–9,8 %/);
  const radialAtSix = render(OperationAdvisor, {
    props: { hint: radialAbove.find(hint => hint.parameter === 'stepoverPercent'), toolDiameterMm: 6 }
  }).body;
  assert.match(radialAtSix, /Orientierungsbereich: 2,4–4,9 %/);
  assert.doesNotMatch(radialAtSix, /9,8 %/);
  console.log('PASS 011-R4a: radial mm ranges are display-converted using the active tool diameter');

  const axialOnly = hintsFor({ ...withinRange, stepDownMm: recommendation.axial.maxMm + 0.1 });
  const radialOnly = hintsFor({ ...withinRange, stepoverPercent: 40 });
  assert.deepEqual(axialOnly.map(hint => hint.parameter), ['stepDownMm']);
  assert.deepEqual(radialOnly.map(hint => hint.parameter), ['stepoverPercent']);
  assert.match(renderHints(axialOnly), /data-advisory-id="pocket-axial-stepdown-outside-range"/);
  assert.doesNotMatch(renderHints(axialOnly), /pocket-radial-stepover-outside-range/);
  assert.match(renderHints(radialOnly), /data-advisory-id="pocket-radial-stepover-outside-range"/);
  assert.doesNotMatch(renderHints(radialOnly), /pocket-axial-stepdown-outside-range/);
  const rigiditySensitive = { ...withinRange, stepDownMm: 0.25, stepoverPercent: 12 };
  assert.notDeepEqual(hintsFor(rigiditySensitive, material, 'medium'), hintsFor(rigiditySensitive, material, 'rigid'));
  assert.notDeepEqual(hintsFor(rigiditySensitive, 'steel', machineRigidity), hintsFor(rigiditySensitive, 'aluminium', machineRigidity));
  assert.deepEqual(hintsFor({ ...withinRange, tool: { ...withinRange.tool, cuttingLengthMm: null } }), []);
  console.log('PASS 011-R4a: independent hints react to context and missing required data suppresses advice');

  const stepPocket = { ...withinRange, id: 'r4-step-pocket' };
  const dxfPocket = { ...withinRange, id: 'r4-dxf-pocket' };
  assert.deepEqual(hintsFor(stepPocket), hintsFor(dxfPocket), 'format-equivalent STEP/DXF context evaluates identically');
  assert.deepEqual(hintsFor({ ...withinRange, entry: 'helix', stepDownMm: recommendation.axial.maxMm + 1 }), [],
    'helix depth is not evaluated as ordinary axial stepdown');
  assert.deepEqual(hintsFor({ ...withinRange, tool: { ...withinRange.tool, kind: undefined } }), []);
  assert.deepEqual(hintsFor(withinRange, null), []);
  assert.deepEqual(hintsFor(withinRange, material, null), []);
  console.log('PASS 011-R4a: STEP/DXF equivalence, helix semantics, and missing-context behavior remain intact');

  const before = JSON.stringify(operation);
  renderHints(hintsFor({ ...operation, stepDownMm: 3, stepoverPercent: 40 }));
  assert.equal(JSON.stringify(operation), before, 'evaluation and presentation do not modify the active operation');
  assert.equal((app.match(/evaluateOperationAdvisory\(/g) ?? []).length, 1, 'App evaluates once for the active context');
  assert.match(app, /axialOperationAdvisory = operationAdvisoryHints\.find\(hint=>hint\.parameter==='stepDownMm'\)/);
  assert.match(app, /radialOperationAdvisory = operationAdvisoryHints\.find\(hint=>hint\.parameter==='stepoverPercent'\)/);
  assert.match(app, /\{#if axialOperationAdvisory\}<OperationAdvisor hint=\{axialOperationAdvisory\}/);
  assert.match(app, /\{#if radialOperationAdvisory\}<OperationAdvisor hint=\{radialOperationAdvisory\}/);
  assert.doesNotMatch(app, /<OperationAdvisor operation=/);
  assert.match(app, /bind:machineRigidity/);
  assert.match(wrapper, /export let machineRigidity:MachineRigidity='light'/);
  assert.match(wrapper, /bind:machineRigidity/);
  assert.match(calculator, /export let machineRigidity:'light'\|'medium'\|'rigid'='light'/);
  assert.match(calculator, /aria-label="Maschinensteifigkeit"/);
  assert.match(calculator, /bind:value=\{machineRigidity\}/);
  assert.doesNotMatch(advisorSource, /evaluateOperationAdvisory|<details/);
  assert.match(app, /value=\{operation\.stepDownMm\}[\s\S]{0,300}\{#if axialOperationAdvisory\}<OperationAdvisor/);
  assert.match(app, /Bahnabstand[\s\S]{0,300}\{#if radialOperationAdvisory\}/);
  assert.doesNotMatch(app, /004W1|004P/);
  for (const [file, pattern] of [
    ['src/lib/jobPreflight.ts', /operationAdvisory|evaluateOperationAdvisory/],
    ['src/lib/jobGcode.ts', /operationAdvisory|evaluateOperationAdvisory/]
  ]) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), pattern, `${file} stays independent`);
  assert.doesNotMatch(app, /buildActiveCanonicalToolpath\([^\n]*operationAdvisory/);
  console.log('PASS 011-R4a: inline UI is parameter-bound; evaluation stays read-only and outside Preflight/G-code');
} finally {
  await vite.close();
}

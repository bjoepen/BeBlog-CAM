import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const load = (file, dependencies = {}) => {
  const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: name => {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency ${name} in ${file}`);
      return dependencies[name];
    },
    Math, Number, Object, Array, String, Set, Map, JSON
  }, { filename: file });
  return exports;
};

const technology = load('../src/lib/cuttingEngagementRecommendation.ts');
const assessment = load('../src/lib/chipThicknessAdvisory.ts');
const calls = { recommendation: 0, rangeAssessment: 0 };
const operationAdvisory = load('../src/lib/operationAdvisory.ts', {
  './cuttingEngagementRecommendation': {
    recommendCuttingEngagement(input) {
      calls.recommendation++;
      return technology.recommendCuttingEngagement(input);
    }
  },
  './chipThicknessAdvisory': {
    assessAdvisoryRange(value, range) {
      calls.rangeAssessment++;
      return assessment.assessAdvisoryRange(value, range);
    }
  }
});

const evaluate = operationAdvisory.evaluateOperationAdvisory;
const base = {
  operationKind: 'pocket', material: 'aluminium', machineRigidity: 'medium',
  tool: { kind: 'end-mill', diameterMm: 10, cuttingLengthMm: 20 },
  parameters: {
    stepDownMm: 2, stepoverPercent: 30, spindleRpm: 12000,
    feedMmMin: 600, plungeMmMin: 200, entry: 'plunge'
  }
};
const asJson = value => JSON.parse(JSON.stringify(value));
const hints = context => asJson(evaluate(context));
const recommendation = technology.recommendCuttingEngagement({
  material: base.material, machineRigidity: base.machineRigidity,
  operation: 'pocket', toolKind: base.tool.kind,
  diameterMm: base.tool.diameterMm, cuttingLengthMm: base.tool.cuttingLengthMm
});
assert.equal(recommendation.status, 'advisory');
assert.ok(recommendation.axial && recommendation.radial);

const outsideBoth = hints(base);
assert.deepEqual(outsideBoth.map(item => item.id), [
  'pocket-axial-stepdown-outside-range', 'pocket-radial-stepover-outside-range'
]);
assert.deepEqual(outsideBoth.map(item => item.parameter), ['stepDownMm', 'stepoverPercent']);
assert.deepEqual(outsideBoth.map(item => item.deviation), ['above', 'above']);
assert.deepEqual(outsideBoth[0].referenceRange, {
  minMm: recommendation.axial.minMm, maxMm: recommendation.axial.maxMm, unit: 'mm'
});
assert.deepEqual(outsideBoth[1].referenceRange, {
  minMm: recommendation.radial.minMm, maxMm: recommendation.radial.maxMm, unit: 'mm'
});
assert.ok(outsideBoth.every(item => /manuelle Prüfung empfohlen\./i.test(item.text)));
assert.match(outsideBoth[1].text, /Der tatsächliche radiale Eingriff \(ae\) kann abweichen/);
const belowBoth = hints({ ...base, parameters: {
  ...base.parameters,
  stepDownMm: recommendation.axial.minMm / 2,
  stepoverPercent: recommendation.radial.minMm / base.tool.diameterMm * 50
} });
assert.deepEqual(belowBoth.map(item => item.deviation), ['below', 'below']);
console.log('PASS 011-R3: pocket operation emits distinct axial and radial hints using existing heuristic ranges');

const withinBoth = {
  ...base,
  parameters: {
    ...base.parameters,
    stepDownMm: recommendation.axial.preferredMm,
    stepoverPercent: recommendation.radial.preferredMm / base.tool.diameterMm * 100
  }
};
assert.deepEqual(hints(withinBoth), []);
const axialOnly = { ...base, parameters: { ...base.parameters, stepoverPercent: recommendation.radial.preferredMm / base.tool.diameterMm * 100 } };
assert.deepEqual(hints(axialOnly).map(item => item.id), ['pocket-axial-stepdown-outside-range']);
const radialOnly = { ...base, parameters: { ...base.parameters, stepDownMm: recommendation.axial.preferredMm } };
assert.deepEqual(hints(radialOnly).map(item => item.id), ['pocket-radial-stepover-outside-range']);
console.log('PASS 011-R3: each parameter is compared independently; settings within both ranges produce no hint');

const boundaryBase = {
  ...base, material: 'steel', machineRigidity: 'medium',
  tool: { kind: 'end-mill', diameterMm: 3, cuttingLengthMm: 10 }
};
const boundaryRecommendation = technology.recommendCuttingEngagement({
  material: boundaryBase.material, machineRigidity: boundaryBase.machineRigidity,
  operation: 'pocket', toolKind: boundaryBase.tool.kind,
  diameterMm: boundaryBase.tool.diameterMm, cuttingLengthMm: boundaryBase.tool.cuttingLengthMm
});
assert.equal(boundaryRecommendation.radial?.minMm, 0.141);
assert.equal(boundaryRecommendation.radial?.maxMm, 0.294);
const atStepover = stepoverPercent => hints({
  ...boundaryBase,
  parameters: {
    ...boundaryBase.parameters,
    stepDownMm: boundaryRecommendation.axial.preferredMm,
    stepoverPercent
  }
}).map(item => item.parameter);
assert.deepEqual(atStepover(4.7), [], 'exact lower radial limit is in range');
assert.deepEqual(atStepover(9.8), [], 'exact upper radial limit is in range');
assert.deepEqual(atStepover(4.7001), [], 'just inside the lower radial limit is in range');
assert.deepEqual(atStepover(9.7999), [], 'just inside the upper radial limit is in range');
assert.deepEqual(atStepover(4.6999), ['stepoverPercent'], 'just outside the lower radial limit warns');
assert.deepEqual(atStepover(9.8001), ['stepoverPercent'], 'just outside the upper radial limit warns');
console.log('PASS 011-R3: exact and near radial boundaries compare without a domain tolerance');

assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepDownMm: null } }).map(item => item.parameter), ['stepoverPercent']);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepoverPercent: null } }).map(item => item.parameter), ['stepDownMm']);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, entry: null } }).map(item => item.parameter), ['stepoverPercent']);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, entry: 'helix', stepDownMm: 3 } }).map(item => item.parameter), ['stepoverPercent']);
console.log('PASS 011-R3: missing parameters suppress only their hint; helix mm/revolution is not treated as axial pass depth');

assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepDownMm: NaN } }).map(item => item.parameter), ['stepoverPercent']);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepDownMm: -0.5 } }).map(item => item.parameter), ['stepoverPercent']);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepDownMm: 0, stepoverPercent: 101 } }), []);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepoverPercent: -1 } }).map(item => item.parameter), ['stepDownMm']);
assert.deepEqual(hints({ ...base, parameters: { ...base.parameters, stepoverPercent: Infinity } }).map(item => item.parameter), ['stepDownMm']);
for (const missing of [
  { material: null }, { machineRigidity: null }, { tool: null },
  { tool: { ...base.tool, kind: null } }, { tool: { ...base.tool, diameterMm: 0 } },
  { tool: { ...base.tool, diameterMm: NaN } }, { tool: { ...base.tool, cuttingLengthMm: null } },
  { tool: { ...base.tool, kind: 'ball-nose' } }
]) assert.deepEqual(hints({ ...base, ...missing }), [], `missing/unsupported inputs stay unavailable: ${JSON.stringify(missing)}`);
assert.deepEqual(hints({ ...base, operationKind: 'drill' }), []);
assert.deepEqual(hints({ ...base, operationKind: 'surface-finishing' }), []);
console.log('PASS 011-R3: invalid and unsupported contexts produce no unsupported hints');

const before = JSON.stringify(base);
const first = hints(base);
const second = hints(base);
assert.deepEqual(second, first);
assert.equal(JSON.stringify(base), before);
const stepContext = { ...structuredClone(base), sourceFormat: 'step' };
const dxfContext = { ...structuredClone(base), sourceFormat: 'dxf' };
assert.deepEqual(hints(stepContext), hints(dxfContext), 'the contract has no import-format input');
assert.ok(calls.recommendation > 0 && calls.rangeAssessment > 0, 'existing recommendation and range-assessment functions are used');
console.log('PASS 011-R3: deterministic, immutable, format-independent evaluation reuses existing technology functions');

const app = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
const geometry = fs.readFileSync(new URL('../src/lib/GeometryView.svelte', import.meta.url), 'utf8');
const preflight = fs.readFileSync(new URL('../src/lib/jobPreflight.ts', import.meta.url), 'utf8');
const gcode = fs.readFileSync(new URL('../src/lib/jobGcode.ts', import.meta.url), 'utf8');
const advisorUi = fs.readFileSync(new URL('../src/lib/OperationAdvisor.svelte', import.meta.url), 'utf8');
assert.match(app, /evaluateOperationAdvisory\(/);
assert.match(app, /axialOperationAdvisory = operationAdvisoryHints\.find/);
assert.match(app, /radialOperationAdvisory = operationAdvisoryHints\.find/);
assert.match(app, /<OperationAdvisor hint=\{axialOperationAdvisory\}/);
assert.match(app, /<OperationAdvisor hint=\{radialOperationAdvisory\}/);
assert.doesNotMatch(advisorUi, /evaluateOperationAdvisory/);
assert.match(advisorUi, /hint\.deviation/);
assert.doesNotMatch(geometry, /operationAdvisory|evaluateOperationAdvisory/);
assert.doesNotMatch(preflight, /operationAdvisory|evaluateOperationAdvisory/);
assert.doesNotMatch(gcode, /operationAdvisory|evaluateOperationAdvisory/);
console.log('PASS 011-R3: UI delegates advice to the contract; Viewport, Job Preflight and G-code remain independent');
